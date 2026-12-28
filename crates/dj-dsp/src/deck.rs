//! One deck: a decoded track read at a signed, fractional rate with
//! sample-accurate loops and cues. Mirrors the browser worklet so a set
//! behaves the same wherever it renders.
//!
//! Keylock is granular overlap-add: fixed output grains of 2·HOP frames
//! under a Hann window, each read from the nominal position at speed 1, so
//! the pitch stays put while the grain starts move at the playback rate.

use std::sync::Arc;

use crate::pcm::Pcm;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Loop {
    /// Frames into the track.
    pub start: f64,
    pub end: f64,
}

const HOP: usize = 1024;

pub struct Deck {
    pub pcm: Option<Arc<Pcm>>,
    pub keylock: bool,
    grain_a: f64,
    grain_b: f64,
    grain_phase: usize,
    window: Arc<[f32]>,
    /// Position in track frames.
    pub pos: f64,
    /// Base rate (1 = normal) including pitch; negative plays backwards.
    pub rate: f64,
    /// Jog wheel override while held: a velocity in multiples of 1×.
    pub scrub: Option<f64>,
    pub playing: bool,
    pub looping: Option<Loop>,
    /// Timed rate glide (backspin), as (from, to, frames left, total, pause after).
    ramp: Option<(f64, f64, u32, u32, bool)>,
    /// Output frames per track frame at rate 1 = track rate / output rate.
    step: f64,
    ended: bool,
}

impl Deck {
    pub fn new() -> Self {
        let window: Vec<f32> = (0..2 * HOP)
            .map(|k| 0.5 - 0.5 * ((std::f32::consts::PI * k as f32) / HOP as f32).cos())
            .collect();
        Deck {
            pcm: None,
            keylock: false,
            grain_a: 0.0,
            grain_b: -(HOP as f64),
            grain_phase: 0,
            window: window.into(),
            pos: 0.0,
            rate: 1.0,
            scrub: None,
            playing: false,
            looping: None,
            ramp: None,
            step: 1.0,
            ended: false,
        }
    }

    pub fn load(&mut self, pcm: Arc<Pcm>, output_rate: u32) {
        self.step = pcm.sample_rate as f64 / output_rate as f64;
        self.pcm = Some(pcm);
        self.pos = 0.0;
        self.playing = false;
        self.scrub = None;
        self.looping = None;
        self.ramp = None;
        self.ended = false;
        self.reset_grains();
    }

    pub fn unload(&mut self) {
        self.pcm = None;
        self.pos = 0.0;
        self.playing = false;
        self.scrub = None;
        self.looping = None;
        self.ramp = None;
    }

    pub fn frames(&self) -> f64 {
        self.pcm.as_ref().map(|p| p.frames() as f64).unwrap_or(0.0)
    }

    pub fn track_rate(&self) -> f64 {
        self.pcm
            .as_ref()
            .map(|p| p.sample_rate as f64)
            .unwrap_or(44100.0)
    }

    pub fn seek_frames(&mut self, frames: f64) {
        self.pos = frames.clamp(0.0, self.frames());
        self.reset_grains();
    }

    fn reset_grains(&mut self) {
        self.grain_a = self.pos;
        self.grain_b = self.pos - HOP as f64;
        self.grain_phase = 0;
    }

    pub fn backspin(&mut self, output_rate: u32) {
        let frames = (output_rate as f64 * 0.9) as u32;
        self.ramp(-3.0, 0.0, frames, true);
    }

    /// Glides the rate from `from` to `to` over `frames`, then pauses if asked.
    pub fn ramp(&mut self, from: f64, to: f64, frames: u32, then_pause: bool) {
        let frames = frames.max(1);
        self.ramp = Some((from, to, frames, frames, then_pause));
    }

    /// Transport: starting or stopping cancels any rate glide in progress.
    pub fn set_playing(&mut self, on: bool) {
        self.playing = on;
        self.ramp = None;
    }

    /// Jog override; letting go re-anchors the keylock grains on the playhead.
    pub fn set_scrub(&mut self, rate: Option<f64>) {
        self.scrub = rate;
        if rate.is_none() {
            self.reset_grains();
        }
    }

    pub fn set_keylock(&mut self, on: bool) {
        self.keylock = on;
        self.reset_grains();
    }

    /// Takes the "track ended" flag set by the audio thread.
    pub fn take_ended(&mut self) -> bool {
        std::mem::take(&mut self.ended)
    }

    #[inline]
    fn read(&self, pcm: &Pcm, ch: usize, p: f64) -> f32 {
        let i0 = p.floor();
        if i0 < 0.0 {
            return 0.0;
        }
        let i0 = i0 as usize;
        if i0 + 1 >= pcm.frames() {
            return 0.0;
        }
        let f = (p - i0 as f64) as f32;
        let a = pcm.samples[i0 * 2 + ch];
        let b = pcm.samples[(i0 + 1) * 2 + ch];
        a + (b - a) * f
    }

    fn current_rate(&mut self) -> f64 {
        if let Some(s) = self.scrub {
            return s;
        }
        if !self.playing {
            return 0.0;
        }
        if let Some((from, to, left, total, _)) = self.ramp {
            let t = 1.0 - left as f64 / total as f64;
            return from + (to - from) * t;
        }
        self.rate
    }

    /// Renders one output frame; returns zeros when nothing plays.
    #[inline]
    pub fn render(&mut self) -> [f32; 2] {
        let Some(pcm) = self.pcm.clone() else {
            return [0.0, 0.0];
        };
        let r = self.current_rate();
        if r == 0.0 {
            return [0.0, 0.0];
        }
        let stretch = self.keylock
            && self.scrub.is_none()
            && self.ramp.is_none()
            && r > 0.0
            && (r - 1.0).abs() > 0.001;
        let out = if stretch {
            if self.grain_phase >= HOP {
                self.grain_phase = 0;
                self.grain_b = self.grain_a;
                self.grain_a = self.pos;
            }
            let k = self.grain_phase;
            let wa = self.window[k];
            let wb = self.window[k + HOP];
            let a = self.grain_a + k as f64;
            let b = self.grain_b + (HOP + k) as f64;
            self.grain_phase += 1;
            [
                self.read(&pcm, 0, a) * wa + self.read(&pcm, 0, b) * wb,
                self.read(&pcm, 1, a) * wa + self.read(&pcm, 1, b) * wb,
            ]
        } else {
            [self.read(&pcm, 0, self.pos), self.read(&pcm, 1, self.pos)]
        };
        if let Some((from, to, left, total, pause)) = self.ramp {
            if left <= 1 {
                self.ramp = None;
                if pause {
                    self.playing = false;
                }
            } else {
                self.ramp = Some((from, to, left - 1, total, pause));
            }
        }
        self.advance(r * self.step, pcm.frames() as f64);
        out
    }

    fn advance(&mut self, delta: f64, len: f64) {
        self.pos += delta;
        if let (Some(l), None) = (self.looping, self.scrub) {
            let span = l.end - l.start;
            if span > 0.0 {
                if delta > 0.0 && self.pos >= l.end {
                    self.pos -= span;
                } else if delta < 0.0 && self.pos < l.start {
                    self.pos += span;
                }
            }
        }
        if self.pos >= len {
            self.pos = len;
            if self.playing {
                self.playing = false;
                self.ended = true;
            }
        } else if self.pos < 0.0 {
            self.pos = 0.0;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pcm(frames: usize) -> Arc<Pcm> {
        let mut samples = Vec::with_capacity(frames * 2);
        for i in 0..frames {
            let v = i as f32 / frames as f32;
            samples.push(v);
            samples.push(-v);
        }
        Arc::new(Pcm {
            samples,
            sample_rate: 48000,
            replay_gain: None,
        })
    }

    #[test]
    fn plays_at_rate_and_stops_at_the_end() {
        let mut d = Deck::new();
        d.load(pcm(1000), 48000);
        d.playing = true;
        d.rate = 2.0;
        for _ in 0..600 {
            d.render();
        }
        assert!(!d.playing);
        assert!(d.take_ended());
        assert_eq!(d.pos, 1000.0);
    }

    #[test]
    fn loops_wrap_sample_accurately() {
        let mut d = Deck::new();
        d.load(pcm(1000), 48000);
        d.playing = true;
        d.looping = Some(Loop {
            start: 100.0,
            end: 200.0,
        });
        d.seek_frames(150.0);
        for _ in 0..75 {
            d.render();
        }
        assert!((d.pos - 125.0).abs() < 1e-9);
    }

    #[test]
    fn a_different_track_rate_folds_into_the_step() {
        let mut d = Deck::new();
        d.load(
            Arc::new(Pcm {
                samples: vec![0.0; 2 * 2000],
                sample_rate: 96000,
                replay_gain: None,
            }),
            48000,
        );
        d.playing = true;
        for _ in 0..100 {
            d.render();
        }
        assert!((d.pos - 200.0).abs() < 1e-9);
    }

    #[test]
    fn keylock_keeps_the_period_while_the_playhead_moves_faster() {
        let rate = 48000u32;
        let frames = 48000usize;
        let mut samples = Vec::with_capacity(frames * 2);
        for i in 0..frames {
            let v = (2.0 * std::f32::consts::PI * 100.0 * i as f32 / rate as f32).sin();
            samples.push(v);
            samples.push(v);
        }
        let pcm = Arc::new(Pcm {
            samples,
            sample_rate: rate,
            replay_gain: None,
        });
        let zero_crossings = |keylock: bool| {
            let mut d = Deck::new();
            d.load(pcm.clone(), rate);
            d.keylock = keylock;
            d.rate = 1.25;
            d.playing = true;
            let mut out = Vec::new();
            for _ in 0..24000 {
                out.push(d.render()[0]);
            }
            out.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count()
        };
        let plain = zero_crossings(false);
        let locked = zero_crossings(true);
        assert!((plain as i32 - 62).abs() <= 2, "{plain}");
        assert!((locked as i32 - 50).abs() <= 3, "{locked}");
    }

    #[test]
    fn transport_cancels_a_ramp_and_release_reanchors_the_grains() {
        let mut d = Deck::new();
        d.load(pcm(10_000), 48000);
        d.set_playing(true);
        d.ramp(2.0, 0.0, 1000, true);
        d.set_playing(false);
        for _ in 0..10 {
            d.render();
        }
        assert_eq!(d.pos, 0.0);
        d.set_playing(true);
        d.set_scrub(Some(2.0));
        for _ in 0..10 {
            d.render();
        }
        assert!((d.pos - 20.0).abs() < 1e-9);
        d.set_keylock(true);
        d.set_scrub(None);
        assert_eq!(d.grain_a, d.pos);
        assert_eq!(d.grain_phase, 0);
    }

    #[test]
    fn scrub_overrides_transport_and_backspin_glides_to_a_stop() {
        let mut d = Deck::new();
        d.load(pcm(10_000), 48000);
        d.scrub = Some(-1.0);
        d.seek_frames(500.0);
        for _ in 0..100 {
            d.render();
        }
        assert!((d.pos - 400.0).abs() < 1e-9);
        d.scrub = None;
        d.playing = true;
        d.backspin(100);
        for _ in 0..200 {
            d.render();
        }
        assert!(!d.playing);
        assert!(d.pos < 400.0);
    }
}
