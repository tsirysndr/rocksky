//! The mixing side of the console: a per-deck strip (trim, isolator EQ,
//! sweep filter, one effect, cue send, fader and crossfader share) and the
//! master bus (gain and peak limiter), plus the control laws every host
//! agrees on.

use std::f32::consts::FRAC_PI_2;

use crate::eq::{ChannelEq, Smooth, SweepFilter};
use crate::fx::{Effect, FxKind};

pub const PITCH_RANGE: f32 = 16.0;
const TRIM_RANGE_DB: f32 = 12.0;
const GLIDE_SECONDS: f32 = 0.015;
const LIMITER_CEILING: f32 = 0.95;
const LIMITER_RELEASE_SECONDS: f32 = 0.1;

/// The pitch, in percent, that puts a `mine` BPM track on `target` BPM or on
/// its half or double, whichever needs the smaller stretch. Mirrors
/// `syncPitch` in the shared DJ library (purescript/dj).
pub fn sync_pitch(target: f32, mine: f32) -> f32 {
    if target <= 0.0 || mine <= 0.0 {
        return 0.0;
    }
    [0.5f32, 1.0, 2.0]
        .iter()
        .map(|m| (target * m / mine - 1.0) * 100.0)
        .fold(
            f32::INFINITY,
            |best, p| if p.abs() < best.abs() { p } else { best },
        )
}

pub fn db(v: f32) -> f32 {
    10f32.powf(v / 20.0)
}

/// Trim knob position (-1..1) to a linear gain: ±12 dB.
pub fn trim_gain(value: f32) -> f32 {
    db(value.clamp(-1.0, 1.0) * TRIM_RANGE_DB)
}

/// Constant-power crossfader: the [a, b] gains for a position from 0 (all A)
/// to 1 (all B).
pub fn crossfader_gains(position: f32) -> [f32; 2] {
    let x = position.clamp(0.0, 1.0) * FRAC_PI_2;
    [x.cos(), x.sin()]
}

/// Per-block smoothing coefficient: a ~15 ms glide for every control,
/// whatever the block size.
pub fn glide_coeff(frames: usize, rate: f32) -> f32 {
    1.0 - (-(frames as f32) / (GLIDE_SECONDS * rate)).exp()
}

/// One deck's channel strip. `process` takes the deck's frame and leaves the
/// strip's contribution to the main mix in its place.
pub struct Strip {
    rate: f32,
    pub eq: ChannelEq,
    pub filter: SweepFilter,
    pub effect: Option<Effect>,
    effect_eq: bool,
    /// Linear trim gain, see [`trim_gain`].
    pub trim: Smooth,
    /// ReplayGain factor for the loaded track, folded into the trim.
    pub replay: f32,
    /// Pre-fader send into the headphone bus, 0 or 1.
    pub cue_send: Smooth,
    /// Fader position 0..1; the gain law is its square.
    pub fader: Smooth,
    /// This side's constant-power crossfader gain, see [`crossfader_gains`].
    pub cross: Smooth,
    /// Post-fader peak per channel since the last `settle`.
    pub peak: [f32; 2],
}

impl Strip {
    pub fn new(rate: f32) -> Self {
        Strip {
            rate,
            eq: ChannelEq::new(rate),
            filter: SweepFilter::new(rate),
            effect: None,
            effect_eq: false,
            trim: Smooth::new(1.0),
            replay: 1.0,
            cue_send: Smooth::new(0.0),
            fader: Smooth::new(1.0),
            cross: Smooth::new(crossfader_gains(0.5)[0]),
            peak: [0.0; 2],
        }
    }

    /// Selects the effect (`None` bypasses) and sets its controls. Switching
    /// kinds starts the new effect from silence; re-setting the same kind
    /// keeps its tails.
    pub fn set_effect(&mut self, kind: Option<FxKind>, amount: f32, param: f32) {
        match kind {
            None => self.effect = None,
            Some(kind) => {
                if self.effect.as_ref().map(|e| e.kind) != Some(kind) {
                    self.effect = Some(Effect::new(kind, self.rate));
                }
                if let Some(fx) = self.effect.as_mut() {
                    fx.set(amount, param);
                }
            }
        }
    }

    /// Once per block: glides every control and starts a new peak window.
    pub fn settle(&mut self, coeff: f32) {
        self.eq.settle(coeff);
        self.filter.settle(coeff);
        self.effect_eq = false;
        if let Some(fx) = self.effect.as_mut() {
            self.effect_eq = fx.mixer_eq(self.eq.knobs, self.eq.kills);
            fx.settle(coeff);
        }
        self.cue_send.step(coeff);
        self.trim.step(coeff);
        self.fader.step(coeff);
        self.cross.step(coeff);
        self.peak = [0.0; 2];
    }

    /// Capture the playhead before rendering this block, including jumps and loops.
    pub fn sync_effect(&mut self, deck: &crate::Deck, bpm: f32, offset_seconds: f64) {
        if let Some(fx) = self.effect.as_mut() {
            let beat = (deck.pos / deck.track_rate() - offset_seconds) * bpm as f64 / 60.0;
            let grid = (bpm > 0.0).then_some((beat, bpm * deck.rate.abs() as f32));
            fx.transport(deck.playing && deck.pcm.is_some(), grid);
        }
    }

    /// One frame through the strip. Returns the pre-fader cue frame; `frame`
    /// comes back faded and weighted for the crossfader, ready to sum.
    #[inline]
    pub fn process(&mut self, frame: &mut [f32; 2]) -> [f32; 2] {
        let t = self.trim.value * self.replay;
        frame[0] *= t;
        frame[1] *= t;
        if self.effect_eq {
            if let Some(fx) = self.effect.as_mut() {
                fx.process(frame);
            }
        } else {
            self.eq.process(frame);
        }
        self.filter.process(frame);
        if let Some(fx) = self.effect.as_mut().filter(|_| !self.effect_eq) {
            fx.process(frame);
        }
        let send = self.cue_send.value;
        let cue = [frame[0] * send, frame[1] * send];
        let g = self.fader.value * self.fader.value;
        frame[0] *= g;
        frame[1] *= g;
        self.peak[0] = self.peak[0].max(frame[0].abs());
        self.peak[1] = self.peak[1].max(frame[1].abs());
        let c = self.cross.value;
        frame[0] *= c;
        frame[1] *= c;
        cue
    }
}

/// Master gain into a peak limiter: instant attack, 100 ms release, ceiling
/// just under 0 dBFS.
pub struct MasterBus {
    pub gain: Smooth,
    /// Output peak since the last `settle`.
    pub peak: f32,
    envelope: f32,
    release: f32,
}

impl MasterBus {
    pub fn new(rate: f32) -> Self {
        MasterBus {
            gain: Smooth::new(1.0),
            peak: 0.0,
            envelope: 0.0,
            release: (-1.0 / (LIMITER_RELEASE_SECONDS * rate)).exp(),
        }
    }

    pub fn settle(&mut self, coeff: f32) {
        self.gain.step(coeff);
        self.peak = 0.0;
    }

    #[inline]
    pub fn process(&mut self, mix: &mut [f32; 2]) {
        let m = self.gain.value;
        mix[0] *= m;
        mix[1] *= m;
        let peak = mix[0].abs().max(mix[1].abs());
        self.envelope = peak.max(self.envelope * self.release);
        if self.envelope > LIMITER_CEILING {
            let gain = LIMITER_CEILING / self.envelope;
            mix[0] *= gain;
            mix[1] *= gain;
        }
        self.peak = self.peak.max(mix[0].abs().max(mix[1].abs()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    #[test]
    fn sync_lands_on_the_nearest_tempo_multiple() {
        assert!(sync_pitch(128.0, 128.0).abs() < 1e-4);
        assert!(sync_pitch(140.0, 70.0).abs() < 1e-4);
        assert!(sync_pitch(64.0, 128.0).abs() < 1e-4);
        assert!((sync_pitch(128.0, 60.0) - 6.6667).abs() < 1e-3);
        assert!((sync_pitch(126.0, 128.0) + 1.5625).abs() < 1e-3);
        assert_eq!(sync_pitch(0.0, 128.0), 0.0);
    }

    #[test]
    fn control_laws() {
        assert!((trim_gain(0.0) - 1.0).abs() < 1e-6);
        assert!((trim_gain(1.0) - db(12.0)).abs() < 1e-5);
        assert!((trim_gain(-2.0) - db(-12.0)).abs() < 1e-5);
        for x in [0.0, 0.25, 0.5, 0.9, 1.0] {
            let [a, b] = crossfader_gains(x);
            assert!((a * a + b * b - 1.0).abs() < 1e-5, "{x}");
        }
        assert_eq!(crossfader_gains(0.0), [1.0, 0.0]);
        assert!(crossfader_gains(1.0)[0].abs() < 1e-6);
        let c = glide_coeff(256, 48000.0);
        assert!((c - (1.0 - (-256.0f32 / 720.0).exp())).abs() < 1e-6);
        assert!(glide_coeff(128, 48000.0) < c);
    }

    fn settled_strip(rate: f32, set: impl Fn(&mut Strip)) -> Strip {
        let mut strip = Strip::new(rate);
        set(&mut strip);
        for _ in 0..400 {
            strip.settle(1.0);
        }
        strip
    }

    fn render(strip: &mut Strip, frames: usize) -> (Vec<[f32; 2]>, Vec<[f32; 2]>) {
        let mut main = Vec::with_capacity(frames);
        let mut cue = Vec::with_capacity(frames);
        for n in 0..frames {
            if n % 128 == 0 {
                strip.settle(1.0);
            }
            let v = (2.0 * PI * 1000.0 * n as f32 / 48000.0).sin() * 0.5;
            let mut frame = [v, -v];
            cue.push(strip.process(&mut frame));
            main.push(frame);
        }
        (main, cue)
    }

    fn amplitude(frames: &[[f32; 2]]) -> f32 {
        frames[frames.len() / 2..]
            .iter()
            .fold(0f32, |m, f| m.max(f[0].abs()))
    }

    #[test]
    fn a_flat_strip_passes_the_signal_through() {
        let mut strip = settled_strip(48000.0, |s| s.cross.target = 1.0);
        let (main, cue) = render(&mut strip, 9600);
        assert!((amplitude(&main) - 0.5).abs() < 0.02);
        assert!(cue.iter().all(|f| f == &[0.0, 0.0]));
        assert!((strip.peak[0] - 0.5).abs() < 0.02);
    }

    #[test]
    fn fader_is_squared_and_the_cue_send_is_pre_fader() {
        let mut strip = settled_strip(48000.0, |s| {
            s.cross.target = 1.0;
            s.fader.target = 0.5;
            s.cue_send.target = 1.0;
        });
        let (main, cue) = render(&mut strip, 9600);
        assert!((amplitude(&main) - 0.125).abs() < 0.01);
        assert!((amplitude(&cue) - 0.5).abs() < 0.02);
    }

    #[test]
    fn trim_replay_and_crossfader_scale_the_output() {
        let mut strip = settled_strip(48000.0, |s| {
            s.trim.target = trim_gain(0.5);
            s.replay = 0.5;
            s.cross.target = crossfader_gains(0.5)[0];
        });
        let (main, _) = render(&mut strip, 9600);
        let expected = 0.5 * db(6.0) * 0.5 * crossfader_gains(0.5)[0];
        assert!(
            (amplitude(&main) - expected).abs() < 0.02,
            "{}",
            amplitude(&main)
        );
    }

    #[test]
    fn switching_effect_kinds_starts_fresh_and_bypass_drops_it() {
        let mut strip = Strip::new(48000.0);
        strip.set_effect(Some(FxKind::Echo), 0.8, 0.3);
        assert_eq!(strip.effect.as_ref().map(|e| e.kind), Some(FxKind::Echo));
        strip.set_effect(Some(FxKind::Reverb), 0.8, 0.3);
        assert_eq!(strip.effect.as_ref().map(|e| e.kind), Some(FxKind::Reverb));
        strip.set_effect(None, 0.0, 0.0);
        assert!(strip.effect.is_none());
    }

    #[test]
    fn the_limiter_holds_the_ceiling_and_lets_go_slowly() {
        let mut master = MasterBus::new(48000.0);
        master.settle(1.0);
        let mut hot = [2.0, -2.0];
        master.process(&mut hot);
        assert!((hot[0] - LIMITER_CEILING).abs() < 1e-5);
        assert!((master.peak - LIMITER_CEILING).abs() < 1e-5);
        let mut quiet = [0.5, 0.5];
        master.process(&mut quiet);
        assert!(quiet[0] < 0.3, "{}", quiet[0]);
        for _ in 0..48000 {
            quiet = [0.5, 0.5];
            master.process(&mut quiet);
        }
        assert!((quiet[0] - 0.5).abs() < 1e-3, "{}", quiet[0]);
    }

    #[test]
    fn master_gain_applies_before_the_limiter() {
        let mut master = MasterBus::new(48000.0);
        master.gain.target = 0.25;
        master.settle(1.0);
        let mut mix = [2.0, 2.0];
        master.process(&mut mix);
        assert!((mix[0] - 0.5).abs() < 1e-6);
    }
}
