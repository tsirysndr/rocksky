//! The DJ engine: two decks through per-channel EQ, filter, trim and fader,
//! a constant-power crossfader, master gain and a limiter, rendered by a
//! cpal output stream on its own thread. Commands arrive over a channel and
//! are applied at block boundaries (a few milliseconds); telemetry leaves
//! through atomics so the service can frame it without touching the audio
//! thread; the logical state lives behind a mutex the audio thread only
//! takes when a command changes it.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender, TryRecvError};
use std::sync::{Arc, Mutex};

use anyhow::{anyhow, Result};
#[cfg(not(sndio))]
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
#[cfg(sndio)]
use rockbox_playback::sndio::Sndio;

use super::broadcast::Broadcast;
use super::prefs::MixerPrefs;
use super::protocol::{Command, DeckState, FxState, LoopState, State, TrackRef};
use rockbox_playback::tap::PcmTap;
use rocksky_dj_dsp::mixer::{crossfader_gains, glide_coeff, trim_gain, MasterBus, Strip};
pub use rocksky_dj_dsp::mixer::{sync_pitch, PITCH_RANGE};
use rocksky_dj_dsp::{Deck, FxKind, Loop, Pcm};

const LOOP_SIZES: [f32; 9] = [0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0];
const JUMP_SIZES: [u8; 6] = [1, 2, 4, 8, 16, 32];
const HOT_CUES: usize = 8;

pub enum EngineMsg {
    Command(Command),
    LoadStarted {
        deck: usize,
        track: TrackRef,
    },
    Loaded {
        deck: usize,
        pcm: Arc<Pcm>,
        bpm: Option<f32>,
        beat_offset: f32,
    },
    LoadFailed {
        deck: usize,
        error: String,
    },
    /// Where the cue bus goes: a ring the headphone stream drains, or nowhere.
    CueRing(Option<Arc<CueRing>>),
    Shutdown,
}

/// Interleaved stereo frames at the engine rate, written by the mixer and
/// read by the headphone stream. Bounded so a stalled reader never grows it.
pub struct CueRing {
    frames: Mutex<VecDeque<f32>>,
    capacity: usize,
}

impl CueRing {
    fn new(rate: u32) -> Self {
        CueRing {
            frames: Mutex::new(VecDeque::new()),
            capacity: (rate as usize / 4) * 2,
        }
    }

    fn push(&self, frame: [f32; 2]) {
        let mut q = self.frames.lock().unwrap();
        if q.len() + 2 > self.capacity {
            return;
        }
        q.push_back(frame[0]);
        q.push_back(frame[1]);
    }

    fn pop(&self) -> Option<[f32; 2]> {
        let mut q = self.frames.lock().unwrap();
        if q.len() < 2 {
            return None;
        }
        Some([q.pop_front().unwrap(), q.pop_front().unwrap()])
    }
}

/// Telemetry the audio thread publishes every block.
pub struct Telemetry {
    /// Frames rendered since start, at the output rate.
    pub clock: AtomicU64,
    pub pos: [AtomicU64; 2],
    pub rate: [AtomicU32; 2],
    pub playing: [AtomicBool; 2],
    pub levels: [AtomicU32; 5],
    /// Bumped whenever the logical state changed.
    pub version: AtomicU64,
}

impl Telemetry {
    fn new() -> Self {
        Telemetry {
            clock: AtomicU64::new(0),
            pos: [AtomicU64::new(0), AtomicU64::new(0)],
            rate: [AtomicU32::new(0), AtomicU32::new(0)],
            playing: [AtomicBool::new(false), AtomicBool::new(false)],
            levels: Default::default(),
            version: AtomicU64::new(0),
        }
    }
    pub fn position(&self, deck: usize) -> f64 {
        f64::from_bits(self.pos[deck].load(Ordering::Relaxed))
    }
    pub fn rate(&self, deck: usize) -> f32 {
        f32::from_bits(self.rate[deck].load(Ordering::Relaxed))
    }
    pub fn level(&self, i: usize) -> f32 {
        f32::from_bits(self.levels[i].load(Ordering::Relaxed))
    }
}

pub struct Engine {
    tx: Sender<EngineMsg>,
    pub state: Arc<Mutex<State>>,
    pub telemetry: Arc<Telemetry>,
    pub sample_rate: u32,
    cue_stop: Mutex<Option<Arc<AtomicBool>>>,
}

/// Names of every output the host offers, for the headphone picker.
#[cfg(not(sndio))]
pub fn output_device_names() -> Vec<String> {
    let host = cpal::default_host();
    host.output_devices()
        .map(|devices| devices.filter_map(|d| d.name().ok()).collect())
        .unwrap_or_default()
}

/// sndio cannot enumerate devices; the first few `snd/N` names cover a
/// machine with a second card or a USB headset.
#[cfg(sndio)]
pub fn output_device_names() -> Vec<String> {
    (0..4).map(|i| format!("snd/{i}")).collect()
}

impl Engine {
    /// Opens the default output and starts rendering silence until a deck plays.
    /// The mix takes the air bus (`tap` at `rate`) over whenever a deck plays.
    /// Saved mixer settings are in place before the first callback.
    pub fn start(air: (Arc<PcmTap>, u32), prefs: Option<MixerPrefs>) -> Result<Self> {
        let output = MasterOutput::open()?;
        let sample_rate = output.sample_rate();
        let channels = output.channels();
        let state = Arc::new(Mutex::new(State::default()));
        let telemetry = Arc::new(Telemetry::new());
        let (tx, rx) = mpsc::channel();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();
        let mut mixer = Mixer::new(sample_rate, state.clone(), telemetry.clone(), rx);
        mixer.broadcast = Some(Broadcast::new(air.0, air.1, sample_rate));
        if let Some(prefs) = prefs {
            for cmd in prefs.commands() {
                mixer.command(cmd);
            }
        }
        state.lock().unwrap().mixer.headphone_devices = output_device_names();
        std::thread::Builder::new()
            .name("dj-audio".into())
            .spawn(move || output.run(channels, mixer, ready_tx))?;
        ready_rx
            .recv()
            .map_err(|_| anyhow!("audio thread died"))?
            .map_err(|e| anyhow!(e))?;
        Ok(Engine {
            tx,
            state,
            telemetry,
            sample_rate,
            cue_stop: Mutex::new(None),
        })
    }

    /// Routes the cue bus to the named output, or closes it. Blocking: opens
    /// a stream, so call it off the async runtime.
    pub fn set_headphone_device(&self, name: Option<String>) -> Result<()> {
        if let Some(stop) = self.cue_stop.lock().unwrap().take() {
            stop.store(true, Ordering::Relaxed);
        }
        let _ = self.tx.send(EngineMsg::CueRing(None));
        let devices = output_device_names();
        let result = match &name {
            None => Ok(()),
            Some(name) => {
                let cue = CueOutput::open(name, self.sample_rate)?;
                let ring = Arc::new(CueRing::new(self.sample_rate));
                let stop = Arc::new(AtomicBool::new(false));
                let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();
                let thread_ring = ring.clone();
                let thread_stop = stop.clone();
                std::thread::Builder::new()
                    .name("dj-cue".into())
                    .spawn(move || cue.run(thread_ring, thread_stop, ready_tx))?;
                ready_rx
                    .recv()
                    .map_err(|_| anyhow!("cue thread died"))?
                    .map_err(|e| anyhow!(e))?;
                *self.cue_stop.lock().unwrap() = Some(stop);
                let _ = self.tx.send(EngineMsg::CueRing(Some(ring)));
                Ok(())
            }
        };
        let mut s = self.state.lock().unwrap();
        s.mixer.headphone_devices = devices;
        s.mixer.headphone_device = if result.is_ok() { name } else { None };
        drop(s);
        self.telemetry.version.fetch_add(1, Ordering::Relaxed);
        result
    }

    pub fn send(&self, msg: EngineMsg) {
        let _ = self.tx.send(msg);
    }

    pub fn snapshot(&self) -> State {
        self.state.lock().unwrap().clone()
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        if let Some(stop) = self.cue_stop.lock().unwrap().take() {
            stop.store(true, Ordering::Relaxed);
        }
        let _ = self.tx.send(EngineMsg::Shutdown);
    }
}

/// The master output: the default device, rendered in the audio callback.
#[cfg(not(sndio))]
struct MasterOutput {
    device: cpal::Device,
    default: cpal::SupportedStreamConfig,
}

#[cfg(not(sndio))]
impl MasterOutput {
    fn open() -> Result<Self> {
        let host = cpal::default_host();
        let device = host
            .default_output_device()
            .ok_or_else(|| anyhow!("no audio output device"))?;
        let default = device.default_output_config()?;
        Ok(MasterOutput { device, default })
    }

    fn sample_rate(&self) -> u32 {
        self.default.sample_rate().0
    }

    fn channels(&self) -> usize {
        self.default.channels() as usize
    }

    fn run(self, channels: usize, mixer: Mixer, ready: Sender<Result<(), String>>) {
        run_audio_thread(self.device, self.default, channels, mixer, ready)
    }
}

/// The headphone output: a second device picked by name.
#[cfg(not(sndio))]
struct CueOutput {
    device: cpal::Device,
    engine_rate: u32,
}

#[cfg(not(sndio))]
impl CueOutput {
    fn open(name: &str, engine_rate: u32) -> Result<Self> {
        let host = cpal::default_host();
        let device = host
            .output_devices()?
            .find(|d| d.name().ok().as_deref() == Some(name))
            .ok_or_else(|| anyhow!("no output named {name}"))?;
        Ok(CueOutput {
            device,
            engine_rate,
        })
    }

    fn run(self, ring: Arc<CueRing>, stop: Arc<AtomicBool>, ready: Sender<Result<(), String>>) {
        run_cue_thread(self.device, self.engine_rate, ring, stop, ready)
    }
}

/// sndiod mixes at this rate by default, so the server resamples nothing.
#[cfg(sndio)]
const SNDIO_RATE: u32 = 48000;
#[cfg(sndio)]
const SNDIO_BLOCK_FRAMES: usize = 512;

/// The master output on OpenBSD: the default sndio device, written block by
/// block from a thread the device clock paces.
#[cfg(sndio)]
struct MasterOutput {
    out: Sndio,
}

#[cfg(sndio)]
impl MasterOutput {
    fn open() -> Result<Self> {
        Ok(MasterOutput {
            out: Sndio::open(None, SNDIO_RATE, 2)?,
        })
    }

    fn sample_rate(&self) -> u32 {
        self.out.rate()
    }

    fn channels(&self) -> usize {
        self.out.channels() as usize
    }

    fn run(mut self, channels: usize, mut mixer: Mixer, ready: Sender<Result<(), String>>) {
        let _ = ready.send(Ok(()));
        let mut frames = vec![0f32; SNDIO_BLOCK_FRAMES * channels];
        let mut bytes = vec![0u8; SNDIO_BLOCK_FRAMES * channels * 2];
        while !mixer.stopped {
            mixer.render(&mut frames, channels);
            pack_s16le(&frames, &mut bytes);
            if let Err(e) = self.out.write_frames(&bytes) {
                tracing::warn!(error = %e, "dj output stopped");
                break;
            }
        }
    }
}

/// The headphone output on OpenBSD: another sndio device at the engine rate.
#[cfg(sndio)]
struct CueOutput {
    out: Sndio,
}

#[cfg(sndio)]
impl CueOutput {
    fn open(name: &str, engine_rate: u32) -> Result<Self> {
        Ok(CueOutput {
            out: Sndio::open(Some(name), engine_rate, 2)?,
        })
    }

    fn run(mut self, ring: Arc<CueRing>, stop: Arc<AtomicBool>, ready: Sender<Result<(), String>>) {
        let _ = ready.send(Ok(()));
        let mut frames = vec![0f32; SNDIO_BLOCK_FRAMES * 2];
        let mut bytes = vec![0u8; SNDIO_BLOCK_FRAMES * 4];
        while !stop.load(Ordering::Relaxed) {
            for frame in frames.chunks_exact_mut(2) {
                let [l, r] = ring.pop().unwrap_or([0.0, 0.0]);
                frame[0] = l;
                frame[1] = r;
            }
            pack_s16le(&frames, &mut bytes);
            if let Err(e) = self.out.write_frames(&bytes) {
                tracing::warn!(error = %e, "dj cue output stopped");
                break;
            }
        }
    }
}

#[cfg(sndio)]
fn pack_s16le(frames: &[f32], bytes: &mut [u8]) {
    for (sample, out) in frames.iter().zip(bytes.chunks_exact_mut(2)) {
        let v = (sample.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        out.copy_from_slice(&v.to_le_bytes());
    }
}

/// Drains the cue ring into a second output, resampling linearly when that
/// device runs at another rate. Underruns play silence rather than block.
#[cfg(not(sndio))]
fn run_cue_thread(
    device: cpal::Device,
    engine_rate: u32,
    ring: Arc<CueRing>,
    stop: Arc<AtomicBool>,
    ready: Sender<Result<(), String>>,
) {
    let default = match device.default_output_config() {
        Ok(c) => c,
        Err(e) => {
            let _ = ready.send(Err(format!("cue output config: {e}")));
            return;
        }
    };
    let out_rate = default.sample_rate().0;
    let channels = default.channels() as usize;
    let config: cpal::StreamConfig = default.into();
    let step = engine_rate as f64 / out_rate as f64;
    let mut last = [0f32; 2];
    let mut next = [0f32; 2];
    let mut frac = 1.0f64;
    let stream = device.build_output_stream(
        &config,
        move |data: &mut [f32], _| {
            for frame in data.chunks_mut(channels.max(1)) {
                frac += step;
                while frac >= 1.0 {
                    last = next;
                    next = ring.pop().unwrap_or([0.0, 0.0]);
                    frac -= 1.0;
                }
                let f = frac as f32;
                let l = last[0] + (next[0] - last[0]) * f;
                let r = last[1] + (next[1] - last[1]) * f;
                for (c, slot) in frame.iter_mut().enumerate() {
                    *slot = if c == 0 { l } else { r };
                }
            }
        },
        |e| tracing::warn!(error = %e, "dj cue stream error"),
        None,
    );
    let stream = match stream {
        Ok(s) => s,
        Err(e) => {
            let _ = ready.send(Err(format!("cannot open cue output: {e}")));
            return;
        }
    };
    if let Err(e) = stream.play() {
        let _ = ready.send(Err(format!("cannot start cue output: {e}")));
        return;
    }
    let _ = ready.send(Ok(()));
    while !stop.load(Ordering::Relaxed) {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    drop(stream);
}

#[cfg(not(sndio))]
fn run_audio_thread(
    device: cpal::Device,
    default: cpal::SupportedStreamConfig,
    channels: usize,
    mixer: Mixer,
    ready: Sender<Result<(), String>>,
) {
    let mut config: cpal::StreamConfig = default.clone().into();
    config.buffer_size = cpal::BufferSize::Fixed(256);
    let mixer = Arc::new(Mutex::new(mixer));
    let build = |cfg: &cpal::StreamConfig| {
        let m = mixer.clone();
        device.build_output_stream(
            cfg,
            move |data: &mut [f32], _| {
                let mut m = m.lock().unwrap();
                m.render(data, channels);
            },
            |e| tracing::warn!(error = %e, "dj output stream error"),
            None,
        )
    };
    let stream = match build(&config) {
        Ok(s) => s,
        Err(_) => {
            config.buffer_size = cpal::BufferSize::Default;
            match build(&config) {
                Ok(s) => s,
                Err(e) => {
                    let _ = ready.send(Err(format!("cannot open output: {e}")));
                    return;
                }
            }
        }
    };
    if let Err(e) = stream.play() {
        let _ = ready.send(Err(format!("cannot start output: {e}")));
        return;
    }
    let _ = ready.send(Ok(()));
    // The stream must outlive this scope; the mixer tells us when to stop.
    loop {
        std::thread::sleep(std::time::Duration::from_millis(200));
        if mixer.lock().unwrap().stopped {
            break;
        }
    }
    drop(stream);
}

struct Channel {
    deck: Deck,
    strip: Strip,
    bpm: f32,
    beat_offset: f64,
    bend: f64,
    cue_preview: bool,
}

struct Mixer {
    rate: u32,
    channels: [Channel; 2],
    master: MasterBus,
    state: Arc<Mutex<State>>,
    telemetry: Arc<Telemetry>,
    rx: Receiver<EngineMsg>,
    clock: u64,
    stopped: bool,
    cue: Option<Arc<CueRing>>,
    /// The air bus: the mix goes out to listeners while a deck plays.
    broadcast: Option<Broadcast>,
}

fn deck_index(id: &str) -> Option<usize> {
    match id {
        "a" => Some(0),
        "b" => Some(1),
        _ => None,
    }
}

impl Mixer {
    fn new(
        rate: u32,
        state: Arc<Mutex<State>>,
        telemetry: Arc<Telemetry>,
        rx: Receiver<EngineMsg>,
    ) -> Self {
        let channel = || Channel {
            deck: Deck::new(),
            strip: Strip::new(rate as f32),
            bpm: 0.0,
            beat_offset: 0.0,
            bend: 1.0,
            cue_preview: false,
        };
        Mixer {
            rate,
            channels: [channel(), channel()],
            master: MasterBus::new(rate as f32),
            state,
            telemetry,
            rx,
            clock: 0,
            stopped: false,
            cue: None,
            broadcast: None,
        }
    }

    fn bump(&self) {
        self.telemetry.version.fetch_add(1, Ordering::Relaxed);
    }

    fn deck_state<'a>(state: &'a mut State, i: usize) -> &'a mut DeckState {
        if i == 0 {
            &mut state.a
        } else {
            &mut state.b
        }
    }

    fn render(&mut self, out: &mut [f32], out_channels: usize) {
        loop {
            match self.rx.try_recv() {
                Ok(msg) => self.handle(msg),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => {
                    self.stopped = true;
                    break;
                }
            }
        }
        let frames = out.len() / out_channels.max(1);
        let coeff = glide_coeff(frames, self.rate as f32);
        for ch in &mut self.channels {
            ch.strip.sync_effect(&ch.deck, ch.bpm, ch.beat_offset);
            ch.strip.settle(coeff);
        }
        self.master.settle(coeff);
        let mut ended = [false; 2];
        let active = self
            .channels
            .iter()
            .any(|ch| ch.deck.pcm.is_some() && (ch.deck.playing || ch.deck.scrub.is_some()));
        for f in 0..frames {
            let mut mix = [0f32; 2];
            let mut cue = [0f32; 2];
            for (i, ch) in self.channels.iter_mut().enumerate() {
                let mut frame = ch.deck.render();
                if ch.deck.take_ended() {
                    ended[i] = true;
                }
                let send = ch.strip.process(&mut frame);
                cue[0] += send[0];
                cue[1] += send[1];
                mix[0] += frame[0];
                mix[1] += frame[1];
            }
            self.master.process(&mut mix);
            if let Some(ring) = &self.cue {
                ring.push(cue);
            }
            if let Some(b) = self.broadcast.as_mut() {
                b.push(mix, active);
            }
            let base = f * out_channels;
            for c in 0..out_channels {
                out[base + c] = mix[c.min(1)];
            }
        }
        self.clock += frames as u64;
        self.publish();
        for (i, done) in ended.iter().enumerate() {
            if *done {
                let mut s = self.state.lock().unwrap();
                Self::deck_state(&mut s, i).playing = false;
                self.bump();
            }
        }
    }

    fn publish(&self) {
        let t = &self.telemetry;
        t.clock.store(self.clock, Ordering::Relaxed);
        for (i, ch) in self.channels.iter().enumerate() {
            let secs = ch.deck.pos / ch.deck.track_rate();
            t.pos[i].store(secs.to_bits(), Ordering::Relaxed);
            let rate = if ch.deck.playing && ch.deck.scrub.is_none() {
                (ch.deck.rate) as f32
            } else {
                0.0
            };
            t.rate[i].store(rate.to_bits(), Ordering::Relaxed);
            t.playing[i].store(ch.deck.playing, Ordering::Relaxed);
            t.levels[i * 2].store(ch.strip.peak[0].to_bits(), Ordering::Relaxed);
            t.levels[i * 2 + 1].store(ch.strip.peak[1].to_bits(), Ordering::Relaxed);
        }
        t.levels[4].store(self.master.peak.to_bits(), Ordering::Relaxed);
    }

    // ── Commands ──────────────────────────────────────────────────────────

    fn handle(&mut self, msg: EngineMsg) {
        match msg {
            EngineMsg::Shutdown => self.stopped = true,
            EngineMsg::CueRing(ring) => self.cue = ring,
            EngineMsg::LoadStarted { deck, track } => {
                let mut s = self.state.lock().unwrap();
                let d = Self::deck_state(&mut s, deck);
                let keep = (
                    d.gain,
                    d.eq,
                    d.kills,
                    d.filter,
                    d.fader,
                    d.loop_beats,
                    d.jump_beats,
                );
                *d = DeckState::default();
                d.gain = keep.0;
                d.eq = keep.1;
                d.kills = keep.2;
                d.filter = keep.3;
                d.fader = keep.4;
                d.loop_beats = keep.5;
                d.jump_beats = keep.6;
                d.key = track.key.clone();
                d.track = Some(track);
                d.loading = true;
                drop(s);
                let ch = &mut self.channels[deck];
                ch.deck.unload();
                ch.cue_preview = false;
                ch.strip.replay = 1.0;
                self.bump();
            }
            EngineMsg::Loaded {
                deck,
                pcm,
                bpm,
                beat_offset,
            } => {
                let duration = pcm.duration_secs();
                let replay_gain = pcm.replay_gain;
                self.channels[deck].strip.replay = replay_gain.map(|rg| rg.factor()).unwrap_or(1.0);
                self.channels[deck].deck.load(pcm, self.rate);
                self.channels[deck].bpm = bpm.unwrap_or_default();
                self.channels[deck].beat_offset = beat_offset as f64;
                let mut s = self.state.lock().unwrap();
                let d = Self::deck_state(&mut s, deck);
                d.loading = false;
                d.duration = duration;
                d.replay_gain = replay_gain.map(|rg| rg.gain_db);
                d.bpm = bpm;
                d.beat_offset = beat_offset;
                let pitch = d.pitch as f64;
                drop(s);
                self.channels[deck].deck.rate = 1.0 + pitch / 100.0;
                self.recompute_master();
                self.bump();
            }
            EngineMsg::LoadFailed { deck, error } => {
                let mut s = self.state.lock().unwrap();
                let d = Self::deck_state(&mut s, deck);
                d.loading = false;
                d.error = Some(error);
                drop(s);
                self.bump();
            }
            EngineMsg::Command(cmd) => self.command(cmd),
        }
    }

    fn ready(&self, i: usize) -> bool {
        let s = self.state.lock().unwrap();
        let d = if i == 0 { &s.a } else { &s.b };
        d.track.is_some() && !d.loading && d.error.is_none() && self.channels[i].deck.pcm.is_some()
    }

    fn beat_frames(&self, i: usize) -> Option<f64> {
        let s = self.state.lock().unwrap();
        let d = if i == 0 { &s.a } else { &s.b };
        d.bpm
            .filter(|b| *b > 0.0)
            .map(|b| 60.0 / b as f64 * self.channels[i].deck.track_rate())
    }

    fn quantize(&self, i: usize, frames: f64) -> f64 {
        let s = self.state.lock().unwrap();
        let d = if i == 0 { &s.a } else { &s.b };
        let Some(bpm) = d.bpm.filter(|b| *b > 0.0) else {
            return frames;
        };
        let rate = self.channels[i].deck.track_rate();
        let beat = 60.0 / bpm as f64 * rate;
        let offset = d.beat_offset as f64 * rate;
        (offset + ((frames - offset) / beat).round() * beat).max(0.0)
    }

    fn apply_rate(&mut self, i: usize) {
        let pitch = {
            let s = self.state.lock().unwrap();
            if i == 0 {
                s.a.pitch
            } else {
                s.b.pitch
            }
        };
        let ch = &mut self.channels[i];
        ch.deck.rate = (1.0 + pitch as f64 / 100.0) * ch.bend;
    }

    fn effective_bpm(&self, s: &State, i: usize) -> Option<f32> {
        let d = if i == 0 { &s.a } else { &s.b };
        d.bpm.map(|b| b * (1.0 + d.pitch / 100.0))
    }

    /// Master tempo: the playing deck the crossfader favours, else any loaded deck.
    fn recompute_master(&mut self) {
        let mut s = self.state.lock().unwrap();
        if s.mixer.master_mode == "manual" {
            s.mixer.master_bpm = Some(s.mixer.master_manual_bpm);
            return;
        }
        let weight = |i: usize| {
            let x = s.mixer.crossfader;
            let c = if i == 0 {
                (x * std::f32::consts::FRAC_PI_2).cos()
            } else {
                (x * std::f32::consts::FRAC_PI_2).sin()
            };
            let d = if i == 0 { &s.a } else { &s.b };
            c * d.fader
        };
        let playing: Vec<usize> = (0..2)
            .filter(|&i| {
                let d = if i == 0 { &s.a } else { &s.b };
                d.playing && d.track.is_some()
            })
            .collect();
        let lead = if playing.is_empty() {
            (0..2).find(|&i| (if i == 0 { &s.a } else { &s.b }).bpm.is_some())
        } else if playing.len() == 1 {
            Some(playing[0])
        } else if weight(0) >= weight(1) {
            Some(0)
        } else {
            Some(1)
        };
        let bpm = lead
            .and_then(|i| self.effective_bpm(&s, i))
            .map(|b| (b * 100.0).round() / 100.0);
        s.mixer.master_bpm = bpm;
    }

    fn set_playing(&mut self, i: usize, playing: bool) {
        self.channels[i].deck.set_playing(playing);
        let mut s = self.state.lock().unwrap();
        Self::deck_state(&mut s, i).playing = playing;
        drop(s);
        self.recompute_master();
        self.bump();
    }

    fn command(&mut self, cmd: Command) {
        use Command::*;
        match cmd {
            Hello { .. } | Ping { .. } => {}
            Load { .. } | Unload { .. } => {}
            Broadcast { .. } | BroadcastProfiles { .. } => {}
            Play { deck } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let d = &mut self.channels[i].deck;
                    if d.pos >= d.frames() - 1.0 {
                        d.seek_frames(0.0);
                    }
                    self.set_playing(i, true);
                }
            }
            Pause { deck } => {
                if let Some(i) = deck_index(&deck) {
                    self.set_playing(i, false);
                }
            }
            Toggle { deck } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let playing = self.channels[i].deck.playing;
                    if playing {
                        self.set_playing(i, false);
                    } else {
                        let d = &mut self.channels[i].deck;
                        if d.pos >= d.frames() - 1.0 {
                            d.seek_frames(0.0);
                        }
                        self.set_playing(i, true);
                    }
                }
            }
            CuePress { deck } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let cue_frames = {
                        let s = self.state.lock().unwrap();
                        (if i == 0 { s.a.cue } else { s.b.cue })
                            * self.channels[i].deck.track_rate()
                    };
                    if self.channels[i].deck.playing {
                        self.set_playing(i, false);
                        self.channels[i].deck.seek_frames(cue_frames);
                    } else if (self.channels[i].deck.pos - cue_frames).abs()
                        < 0.05 * self.channels[i].deck.track_rate()
                    {
                        self.channels[i].cue_preview = true;
                        self.channels[i].deck.playing = true;
                    } else {
                        let at = self.quantize(i, self.channels[i].deck.pos);
                        self.channels[i].deck.seek_frames(at);
                        let secs = at / self.channels[i].deck.track_rate();
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).cue = secs;
                        drop(s);
                        self.bump();
                    }
                }
            }
            CueRelease { deck } => {
                if let Some(i) = deck_index(&deck) {
                    if self.channels[i].cue_preview {
                        self.channels[i].cue_preview = false;
                        self.channels[i].deck.playing = false;
                        let cue_frames = {
                            let s = self.state.lock().unwrap();
                            (if i == 0 { s.a.cue } else { s.b.cue })
                                * self.channels[i].deck.track_rate()
                        };
                        self.channels[i].deck.seek_frames(cue_frames);
                    }
                }
            }
            Seek { deck, seconds } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let frames = seconds * self.channels[i].deck.track_rate();
                    self.channels[i].deck.seek_frames(frames);
                }
            }
            Pitch { deck, percent } => {
                if let Some(i) = deck_index(&deck) {
                    let pitch = percent.clamp(-PITCH_RANGE, PITCH_RANGE);
                    {
                        let mut s = self.state.lock().unwrap();
                        let d = Self::deck_state(&mut s, i);
                        d.pitch = pitch;
                        d.sync = false;
                    }
                    self.apply_rate(i);
                    self.recompute_master();
                    self.bump();
                    self.resync_follower(i);
                }
            }
            Bend { deck, direction } => {
                if let Some(i) = deck_index(&deck) {
                    self.channels[i].bend = match direction.signum() {
                        1 => 1.06,
                        -1 => 0.94,
                        _ => 1.0,
                    };
                    self.apply_rate(i);
                }
            }
            Scrub { deck, rate } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    self.channels[i]
                        .deck
                        .set_scrub(rate.map(|r| r.clamp(-8.0, 8.0) as f64));
                }
            }
            Backspin { deck } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    if !self.channels[i].deck.playing {
                        self.set_playing(i, true);
                    }
                    self.channels[i].deck.backspin(self.rate);
                }
            }
            Hotcue { deck, index } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let index = index as usize;
                    if index >= HOT_CUES {
                        return;
                    }
                    let existing = {
                        let s = self.state.lock().unwrap();
                        (if i == 0 { &s.a } else { &s.b }).hotcues[index]
                    };
                    match existing {
                        None => {
                            let at = self.quantize(i, self.channels[i].deck.pos);
                            let secs = at / self.channels[i].deck.track_rate();
                            let mut s = self.state.lock().unwrap();
                            Self::deck_state(&mut s, i).hotcues[index] = Some(secs);
                            drop(s);
                            self.bump();
                        }
                        Some(secs) => {
                            let frames = secs * self.channels[i].deck.track_rate();
                            self.channels[i].deck.seek_frames(frames);
                            if !self.channels[i].deck.playing {
                                self.set_playing(i, true);
                            }
                        }
                    }
                }
            }
            HotcueClear { deck, index } => {
                if let Some(i) = deck_index(&deck) {
                    if (index as usize) < HOT_CUES {
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).hotcues[index as usize] = None;
                        drop(s);
                        self.bump();
                    }
                }
            }
            LoopToggle { deck } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let active = self.channels[i].deck.looping.is_some();
                    if active {
                        self.channels[i].deck.looping = None;
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).looping = None;
                    } else {
                        let beats = {
                            let s = self.state.lock().unwrap();
                            (if i == 0 { &s.a } else { &s.b }).loop_beats
                        };
                        let start = self.quantize(i, self.channels[i].deck.pos);
                        let length = self
                            .beat_frames(i)
                            .map(|b| b * beats as f64)
                            .unwrap_or(0.5 * beats as f64 * self.channels[i].deck.track_rate());
                        let end = (start + length).min(self.channels[i].deck.frames());
                        self.channels[i].deck.looping = Some(Loop { start, end });
                        let rate = self.channels[i].deck.track_rate();
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).looping = Some(LoopState {
                            start: start / rate,
                            end: end / rate,
                            beats,
                        });
                    }
                    self.bump();
                }
            }
            LoopResize { deck, double } => {
                if let Some(i) = deck_index(&deck) {
                    let (beats, active) = {
                        let s = self.state.lock().unwrap();
                        let d = if i == 0 { &s.a } else { &s.b };
                        (d.loop_beats, d.looping.clone())
                    };
                    let index = LOOP_SIZES.iter().position(|&b| b == beats).unwrap_or(3);
                    let next = LOOP_SIZES[if double {
                        (index + 1).min(LOOP_SIZES.len() - 1)
                    } else {
                        index.saturating_sub(1)
                    }];
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).loop_beats = next;
                    drop(s);
                    if let Some(l) = active {
                        let rate = self.channels[i].deck.track_rate();
                        let start = l.start * rate;
                        let length = self
                            .beat_frames(i)
                            .map(|b| b * next as f64)
                            .unwrap_or(0.5 * next as f64 * rate);
                        let end = (start + length).min(self.channels[i].deck.frames());
                        self.channels[i].deck.looping = Some(Loop { start, end });
                        if self.channels[i].deck.pos >= end {
                            let span = end - start;
                            let back = start + (self.channels[i].deck.pos - start) % span;
                            self.channels[i].deck.seek_frames(back);
                        }
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).looping = Some(LoopState {
                            start: start / rate,
                            end: end / rate,
                            beats: next,
                        });
                    }
                    self.bump();
                }
            }
            JumpCycle { deck } => {
                if let Some(i) = deck_index(&deck) {
                    let mut s = self.state.lock().unwrap();
                    let d = Self::deck_state(&mut s, i);
                    let index = JUMP_SIZES
                        .iter()
                        .position(|&b| b == d.jump_beats)
                        .unwrap_or(2);
                    d.jump_beats = JUMP_SIZES[(index + 1) % JUMP_SIZES.len()];
                    drop(s);
                    self.bump();
                }
            }
            BeatJump { deck, direction } => {
                if let Some(i) = deck_index(&deck).filter(|&i| self.ready(i)) {
                    let beats = {
                        let s = self.state.lock().unwrap();
                        (if i == 0 { &s.a } else { &s.b }).jump_beats
                    } as f64;
                    let step = self
                        .beat_frames(i)
                        .map(|b| b * beats)
                        .unwrap_or(0.5 * beats * self.channels[i].deck.track_rate());
                    let pos = self.channels[i].deck.pos + direction.signum() as f64 * step;
                    self.channels[i].deck.seek_frames(pos);
                }
            }
            DownbeatHere { deck } => {
                if let Some(i) = deck_index(&deck) {
                    let Some(beat) = self.beat_frames(i) else {
                        return;
                    };
                    let offset =
                        (self.channels[i].deck.pos % beat) / self.channels[i].deck.track_rate();
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).beat_offset = offset as f32;
                    self.channels[i].beat_offset = offset;
                    drop(s);
                    self.bump();
                }
            }
            Sync { deck, on } => {
                if let Some(i) = deck_index(&deck) {
                    self.sync(i, on);
                }
            }
            Keylock { deck, on } => {
                if let Some(i) = deck_index(&deck) {
                    self.channels[i].deck.set_keylock(on);
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).keylock = on;
                    drop(s);
                    self.bump();
                }
            }
            Fx {
                deck,
                kind,
                on,
                amount,
                param,
                mut controls,
            } => {
                let Some(i) = deck_index(&deck) else { return };
                let Some(parsed) = FxKind::parse(&kind) else {
                    return;
                };
                self.channels[i]
                    .strip
                    .set_effect(on.then_some(parsed), amount, param);
                controls.truncate(8);
                if let Some(fx) = self.channels[i].strip.effect.as_mut() {
                    fx.set_controls(&controls);
                }
                let mut s = self.state.lock().unwrap();
                Self::deck_state(&mut s, i).fx = FxState {
                    kind: parsed.name().into(),
                    on,
                    amount: amount.clamp(0.0, 1.0),
                    param: param.clamp(0.0, 1.0),
                    controls,
                };
                drop(s);
                self.bump();
            }
            Headphones { deck, on } => {
                if let Some(i) = deck_index(&deck) {
                    self.channels[i].strip.cue_send.target = if on { 1.0 } else { 0.0 };
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).headphones = on;
                    drop(s);
                    self.bump();
                }
            }
            HeadphoneDevice { .. } => {}
            MasterMode { mode, bpm } => {
                let manual = mode == "manual";
                {
                    let mut s = self.state.lock().unwrap();
                    s.mixer.master_mode = if manual {
                        "manual".into()
                    } else {
                        "auto".into()
                    };
                    if bpm > 0.0 {
                        s.mixer.master_manual_bpm =
                            ((bpm.clamp(40.0, 240.0)) * 100.0).round() / 100.0;
                    }
                }
                self.recompute_master();
                for i in 0..2 {
                    let synced = {
                        let s = self.state.lock().unwrap();
                        (if i == 0 { &s.a } else { &s.b }).sync
                    };
                    if synced {
                        self.sync(i, true);
                    }
                }
                self.bump();
            }
            Eq { deck, band, value } => {
                if let Some(i) = deck_index(&deck) {
                    if (band as usize) < 3 {
                        let v = value.clamp(-1.0, 1.0);
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).eq[band as usize] = v;
                        let kills = Self::deck_state(&mut s, i).kills;
                        let eq = Self::deck_state(&mut s, i).eq;
                        drop(s);
                        let ch = &mut self.channels[i].strip;
                        ch.eq.knobs = eq;
                        ch.eq.kills = kills;
                        ch.eq.apply();
                        self.bump();
                    }
                }
            }
            Kill { deck, band, on } => {
                if let Some(i) = deck_index(&deck) {
                    if (band as usize) < 3 {
                        let mut s = self.state.lock().unwrap();
                        Self::deck_state(&mut s, i).kills[band as usize] = on;
                        let kills = Self::deck_state(&mut s, i).kills;
                        let eq = Self::deck_state(&mut s, i).eq;
                        drop(s);
                        let ch = &mut self.channels[i].strip;
                        ch.eq.knobs = eq;
                        ch.eq.kills = kills;
                        ch.eq.apply();
                        self.bump();
                    }
                }
            }
            Gain { deck, value } => {
                if let Some(i) = deck_index(&deck) {
                    let v = value.clamp(-1.0, 1.0);
                    self.channels[i].strip.trim.target = trim_gain(v);
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).gain = v;
                    drop(s);
                    self.bump();
                }
            }
            Filter { deck, value } => {
                if let Some(i) = deck_index(&deck) {
                    let v = value.clamp(-1.0, 1.0);
                    self.channels[i].strip.filter.set(v);
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).filter = v;
                    drop(s);
                    self.bump();
                }
            }
            Fader { deck, value } => {
                if let Some(i) = deck_index(&deck) {
                    let v = value.clamp(0.0, 1.0);
                    self.channels[i].strip.fader.target = v;
                    let mut s = self.state.lock().unwrap();
                    Self::deck_state(&mut s, i).fader = v;
                    drop(s);
                    self.recompute_master();
                    self.bump();
                }
            }
            Crossfader { value } => {
                let x = value.clamp(0.0, 1.0);
                let gains = crossfader_gains(x);
                self.channels[0].strip.cross.target = gains[0];
                self.channels[1].strip.cross.target = gains[1];
                let mut s = self.state.lock().unwrap();
                s.mixer.crossfader = x;
                drop(s);
                self.recompute_master();
                self.bump();
            }
            Master { value } => {
                let v = value.clamp(0.0, 1.0);
                self.master.gain.target = v;
                let mut s = self.state.lock().unwrap();
                s.mixer.master = v;
                drop(s);
                self.bump();
            }
        }
    }

    /// Tempo-matches deck `i` to the other deck and lines the beats up when
    /// both are running.
    fn sync(&mut self, i: usize, on: bool) {
        {
            let mut s = self.state.lock().unwrap();
            Self::deck_state(&mut s, i).sync = on;
        }
        if !on {
            self.bump();
            return;
        }
        let other = 1 - i;
        let (target, mine, other_bpm, other_offset, my_offset, both_playing) = {
            let s = self.state.lock().unwrap();
            let od = if other == 0 { &s.a } else { &s.b };
            let md = if i == 0 { &s.a } else { &s.b };
            (
                if s.mixer.master_mode == "manual" {
                    Some(s.mixer.master_manual_bpm)
                } else {
                    self.effective_bpm(&s, other)
                },
                md.bpm,
                od.bpm,
                od.beat_offset as f64,
                md.beat_offset as f64,
                md.playing && od.playing,
            )
        };
        let (Some(target), Some(mine)) = (target, mine) else {
            self.bump();
            return;
        };
        let pitch = sync_pitch(target, mine).clamp(-PITCH_RANGE, PITCH_RANGE);
        {
            let mut s = self.state.lock().unwrap();
            Self::deck_state(&mut s, i).pitch = pitch;
        }
        self.apply_rate(i);
        self.recompute_master();
        if both_playing {
            if let Some(ob) = other_bpm {
                let beat_o = 60.0 / ob as f64;
                let beat_m = 60.0 / mine as f64;
                let theirs = ((self.channels[other].deck.pos
                    / self.channels[other].deck.track_rate()
                    - other_offset)
                    / beat_o)
                    .rem_euclid(1.0);
                let ours = ((self.channels[i].deck.pos / self.channels[i].deck.track_rate()
                    - my_offset)
                    / beat_m)
                    .rem_euclid(1.0);
                let mut delta = theirs - ours;
                if delta > 0.5 {
                    delta -= 1.0;
                }
                if delta < -0.5 {
                    delta += 1.0;
                }
                let frames =
                    self.channels[i].deck.pos + delta * beat_m * self.channels[i].deck.track_rate();
                self.channels[i].deck.seek_frames(frames);
            }
        }
        self.bump();
    }

    /// After deck `changed` moved its tempo, a synced other deck follows.
    fn resync_follower(&mut self, changed: usize) {
        let other = 1 - changed;
        let follows = {
            let s = self.state.lock().unwrap();
            let od = if other == 0 { &s.a } else { &s.b };
            let cd = if changed == 0 { &s.a } else { &s.b };
            od.sync && !cd.sync
        };
        if follows {
            self.sync(other, true);
        }
    }
}

#[cfg(test)]
mod prefs_tests {
    use super::super::prefs::DeckPrefs;
    use super::*;

    #[test]
    fn restored_settings_reach_the_channels_and_the_state() {
        let state = Arc::new(Mutex::new(State::default()));
        let (_tx, rx) = mpsc::channel();
        let mut mixer = Mixer::new(48000, state.clone(), Arc::new(Telemetry::new()), rx);
        let prefs = MixerPrefs {
            a: DeckPrefs {
                gain: 0.5,
                eq: [0.0, -0.5, 1.0],
                kills: [false, true, false],
                filter: 0.3,
                fader: 0.7,
            },
            crossfader: 0.25,
            master: 0.8,
            ..Default::default()
        };
        for cmd in prefs.commands() {
            mixer.command(cmd);
        }
        assert_eq!(MixerPrefs::from_state(&state.lock().unwrap()), prefs);
        let ch = &mixer.channels[0].strip;
        assert_eq!(ch.eq.knobs, [0.0, -0.5, 1.0]);
        assert_eq!(ch.eq.kills, [false, true, false]);
        assert!((ch.trim.target - trim_gain(0.5)).abs() < 1e-6);
        assert!((ch.fader.target - 0.7).abs() < 1e-6);
        assert!((mixer.master.gain.target - 0.8).abs() < 1e-6);
        assert!(mixer.channels[0].strip.cross.target > mixer.channels[1].strip.cross.target);
    }
}
