//! One stereo effect per channel. The native player and WebAssembly use the
//! same stable names and codes. Only construction allocates delay lines.

#[cfg(test)]
mod checks;
mod dynamics;
mod motion;
mod tone;

use crate::eq::{Biquad, Kind, Smooth};
use dynamics::Dynamics;
use motion::Motion;
use std::f32::consts::PI;
use tone::Tone;

// Append only: the worklet sends indices, the network sends names.
macro_rules! effects {
    ($($kind:ident => $id:literal),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq)]
        pub enum FxKind { $($kind),+ }

        impl FxKind {
            pub const ALL: &'static [Self] = &[$(Self::$kind),+];
            pub fn parse(s: &str) -> Option<Self> {
                match s { $($id => Some(Self::$kind),)+ _ => None }
            }
            pub fn name(self) -> &'static str {
                match self { $(Self::$kind => $id,)+ }
            }
        }
    }
}

effects! {
    Echo => "echo",
    Reverb => "reverb",
    Flanger => "flanger",
    Phaser => "phaser",
    Filter => "filter",
    Crush => "crush",
    AutoPan => "autopan",
    Tremolo => "tremolo",
    Balance => "balance",
    Gain => "gain",
    Distortion => "distortion",
    Compressor => "compressor",
    AutoGain => "autogain",
    WhiteNoise => "noise",
    Moog => "moog",
    Glitch => "glitch",
    PitchShift => "pitch",
    Metronome => "metronome",
    KeyComparison => "key",
    Bessel4 => "bessel4",
    Bessel8 => "bessel8",
    LinkwitzRiley8 => "lr8",
    Biquad => "biquad",
    FullKill => "fullkill",
    Graphic => "graphic",
    Parametric => "parametric",
    Loudness => "loudness",
}

struct DelayLine {
    buf: Vec<f32>,
    pos: usize,
}

impl DelayLine {
    fn new(len: usize) -> Self {
        DelayLine {
            buf: vec![0.0; len.max(2)],
            pos: 0,
        }
    }

    /// Sample `delay` frames back, linearly interpolated.
    #[inline]
    fn read(&self, delay: f32) -> f32 {
        let len = self.buf.len();
        let d = delay.clamp(1.0, len as f32 - 2.0);
        // rem_euclid of a tiny negative rounds up to exactly `len` in f32.
        let mut p = (self.pos as f32 - d).rem_euclid(len as f32);
        if p >= len as f32 {
            p -= len as f32;
        }
        let i = (p.floor() as usize).min(len - 1);
        let f = p - i as f32;
        let a = self.buf[i];
        let b = self.buf[(i + 1) % len];
        a + (b - a) * f
    }

    #[inline]
    fn write(&mut self, v: f32) {
        self.buf[self.pos] = v;
        self.pos = (self.pos + 1) % self.buf.len();
    }
}

struct Comb {
    line: DelayLine,
    feedback: f32,
    damp: f32,
    store: f32,
}

impl Comb {
    #[inline]
    fn tick(&mut self, x: f32) -> f32 {
        let out = self.line.read(self.line.buf.len() as f32 - 1.0);
        self.store = out * (1.0 - self.damp) + self.store * self.damp;
        self.line.write(x + self.store * self.feedback);
        out
    }
}

struct Allpass {
    line: DelayLine,
}

impl Allpass {
    #[inline]
    fn tick(&mut self, x: f32) -> f32 {
        let d = self.line.read(self.line.buf.len() as f32 - 1.0);
        self.line.write(x + d * 0.5);
        d - x
    }
}

// Orthogonal lattice keeps stored energy bounded while sweeping the pole.
#[derive(Clone, Copy, Default)]
struct PhaseStage {
    k: f32,
    c: f32,
    state: [f32; 2],
}
impl PhaseStage {
    fn tune(&mut self, rate: f32, hz: f32) {
        let g = (PI * hz.max(40.).min(0.45 * rate) / rate).tan();
        self.k = (g - 1.) / (g + 1.);
        self.c = (1. - self.k * self.k).sqrt();
    }
    fn tick(&mut self, ch: usize, x: f32) -> f32 {
        let z = self.state[ch];
        self.state[ch] = self.c * x - self.k * z;
        self.k * x + self.c * z
    }
}

enum Dsp {
    Dynamics(Dynamics),
    Motion(Motion),
    Tone(Box<Tone>),
    Echo {
        lines: [DelayLine; 2],
        tone: Biquad,
        time: Smooth,
    },
    Reverb {
        combs: [Vec<Comb>; 2],
        allpasses: [Vec<Allpass>; 2],
    },
    Flanger {
        lines: [DelayLine; 2],
        phase: f32,
        rate: Smooth,
        last: [f32; 2],
    },
    Phaser {
        stages: [PhaseStage; 4],
        countdown: u8,
        phase: f32,
        rate: Smooth,
        last: [f32; 2],
    },
    Filter {
        filter: Biquad,
        cutoff: Smooth,
        q: Smooth,
        highpass: bool,
    },
    Crush {
        steps: f32,
        hold: usize,
        left: usize,
        held: [f32; 2],
    },
}

pub struct Effect {
    pub kind: FxKind,
    rate: f32,
    dsp: Dsp,
    wet: Smooth,
    amount: f32,
    param: f32,
    control: Smooth,
    playing: bool,
    feedback: f32,
    spread: f32,
}

const REVERB_COMBS: [usize; 8] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const REVERB_ALLPASSES: [usize; 4] = [556, 441, 341, 225];
const PHASER_CENTRES: [f32; 4] = [400.0, 700.0, 1100.0, 1600.0];

impl Effect {
    pub fn new(kind: FxKind, rate: f32) -> Self {
        let scale = rate / 44100.0;
        let dsp = match kind {
            FxKind::Echo => Dsp::Echo {
                lines: [
                    DelayLine::new((rate * 2.0) as usize),
                    DelayLine::new((rate * 2.0) as usize),
                ],
                tone: Biquad::new(
                    Kind::Lowpass,
                    rate,
                    4000.0,
                    std::f32::consts::FRAC_1_SQRT_2,
                    0.0,
                ),
                time: Smooth::new(0.375 * rate),
            },
            FxKind::Reverb => {
                let bank = |offset: usize| {
                    REVERB_COMBS
                        .iter()
                        .map(|&n| Comb {
                            line: DelayLine::new((n as f32 * scale) as usize + offset),
                            feedback: 0.84,
                            damp: 0.2,
                            store: 0.0,
                        })
                        .collect::<Vec<_>>()
                };
                let passes = |offset: usize| {
                    REVERB_ALLPASSES
                        .iter()
                        .map(|&n| Allpass {
                            line: DelayLine::new((n as f32 * scale) as usize + offset),
                        })
                        .collect::<Vec<_>>()
                };
                Dsp::Reverb {
                    combs: [bank(0), bank(23)],
                    allpasses: [passes(0), passes(23)],
                }
            }
            FxKind::Flanger => Dsp::Flanger {
                lines: [
                    DelayLine::new((rate * 0.05) as usize),
                    DelayLine::new((rate * 0.05) as usize),
                ],
                phase: 0.0,
                rate: Smooth::new(0.4),
                last: [0.0; 2],
            },
            FxKind::Phaser => Dsp::Phaser {
                stages: [PhaseStage::default(); 4],
                countdown: 0,
                phase: 0.0,
                rate: Smooth::new(0.5),
                last: [0.0; 2],
            },
            FxKind::Filter => Dsp::Filter {
                filter: Biquad::new(Kind::Lowpass, rate, 20000.0, 1.0, 0.0),
                cutoff: Smooth::new(20000.0),
                q: Smooth::new(1.0),
                highpass: false,
            },
            FxKind::Crush => Dsp::Crush {
                steps: 256.0,
                hold: 1,
                left: 0,
                held: [0.; 2],
            },
            FxKind::Balance
            | FxKind::Gain
            | FxKind::Distortion
            | FxKind::Compressor
            | FxKind::AutoGain
            | FxKind::WhiteNoise
            | FxKind::Moog => Dsp::Dynamics(Dynamics::new(kind, rate)),
            FxKind::AutoPan
            | FxKind::Tremolo
            | FxKind::Glitch
            | FxKind::PitchShift
            | FxKind::Metronome
            | FxKind::KeyComparison => Dsp::Motion(Motion::new(kind, rate)),
            FxKind::Bessel4
            | FxKind::Bessel8
            | FxKind::LinkwitzRiley8
            | FxKind::Biquad
            | FxKind::FullKill
            | FxKind::Graphic
            | FxKind::Parametric
            | FxKind::Loudness => Dsp::Tone(Box::new(Tone::new(kind, rate))),
        };
        let mut fx = Effect {
            kind,
            rate,
            dsp,
            wet: Smooth::new(0.0),
            amount: 0.5,
            param: 0.4,
            control: Smooth::new(0.4),
            playing: true,
            feedback: 0.0,
            spread: 0.0,
        };
        fx.set(0.5, 0.4);
        fx.set_controls(&[]);
        fx
    }

    pub fn set(&mut self, amount: f32, param: f32) {
        if !amount.is_finite() || !param.is_finite() {
            return;
        }
        self.amount = amount.clamp(0.0, 1.0);
        self.param = param.clamp(0.0, 1.0);
        self.wet.target = self.amount;
        self.control.target = self.param;
        let rate = self.rate;
        match &mut self.dsp {
            Dsp::Echo { time, .. } => time.target = (0.05 + self.param * 0.95) * rate,
            Dsp::Reverb { combs, .. } => {
                // Decay 0.4..5.4 s: the feedback that leaves -60 dB after that long.
                let seconds = 0.4 + self.param * 5.0;
                for bank in combs.iter_mut() {
                    for c in bank.iter_mut() {
                        let len = c.line.buf.len() as f32 / rate;
                        c.feedback = 10f32.powf(-3.0 * len / seconds).min(0.98);
                    }
                }
            }
            Dsp::Flanger { rate: lfo, .. } => lfo.target = 0.1 + self.param * 2.9,
            Dsp::Phaser { rate: lfo, .. } => lfo.target = 0.1 + self.param * 4.0,
            Dsp::Filter {
                cutoff,
                q,
                highpass,
                ..
            } => {
                let x = self.param * 2.0 - 1.0;
                *highpass = x >= 0.0;
                cutoff.target = if x < 0.0 {
                    20000.0 * 2f32.powf(x * 7.2)
                } else {
                    10.0 * 2f32.powf(x * 9.3)
                };
                q.target = 0.7 + self.amount * 14.0;
            }
            Dsp::Crush { steps, .. } => {
                *steps = 2f32.powi((16.0 - self.param * 13.0).round() as i32);
            }
            Dsp::Dynamics(_) | Dsp::Motion(_) | Dsp::Tone(_) => {}
        }
    }

    /// Extra controls in physical units, in console order. Missing values
    /// restore the defaults used by older hosts. Never trust network floats.
    pub fn set_controls(&mut self, values: &[f32]) {
        let value = |i: usize, default: f32| {
            values
                .get(i)
                .copied()
                .filter(|x| x.is_finite())
                .unwrap_or(default)
        };
        match &mut self.dsp {
            Dsp::Echo { tone, .. } => {
                self.feedback = value(0, 0.45).clamp(0., 0.95);
                self.spread = value(1, 0.).clamp(0., 1.);
                tone.design(
                    Kind::Lowpass,
                    self.rate,
                    value(2, 4000.).clamp(200., 18000.),
                    std::f32::consts::FRAC_1_SQRT_2,
                    0.,
                );
            }
            Dsp::Reverb { combs, .. } => {
                for comb in combs.iter_mut().flatten() {
                    comb.damp = value(0, 0.2).clamp(0., 0.98);
                }
            }
            Dsp::Flanger { .. } => {
                self.feedback = value(0, 0.5).clamp(-0.95, 0.95);
                self.spread = value(1, 2.5).clamp(0., 3.9) * 0.001;
            }
            Dsp::Phaser { .. } => {
                self.feedback = value(0, 0.3).clamp(-0.85, 0.85);
                self.spread = value(1, 600.).clamp(0., 1200.);
            }
            Dsp::Crush { hold, left, .. } => {
                *hold = value(0, 1.).round().clamp(1., 64.) as usize;
                *left = (*left).min(*hold - 1);
            }
            Dsp::Tone(t) => t.controls(value),
            Dsp::Dynamics(d) => d.controls(value),
            Dsp::Motion(m) => m.controls(value),
            Dsp::Filter { .. } => {}
        }
    }

    /// Set the start-of-block beat grid. With no grid the clock free-runs.
    pub fn transport(&mut self, playing: bool, beat: Option<(f64, f32)>) {
        self.playing = playing;
        if let Dsp::Motion(m) = &mut self.dsp {
            m.transport(beat);
        }
    }

    /// Mixer band order: high, mid, low. Only the mixing EQs replace the
    /// normal channel EQ. Other effects stay downstream of that EQ.
    pub(crate) fn mixer_eq(&mut self, knobs: [f32; 3], kills: [bool; 3]) -> bool {
        if let Dsp::Tone(t) = &mut self.dsp {
            return t.mixer_eq(knobs, kills);
        }
        false
    }

    /// Once per block: glides the controls.
    pub fn settle(&mut self, coeff: f32) {
        self.wet.step(coeff);
        let control = self.control.step(coeff);
        let rate = self.rate;
        match &mut self.dsp {
            Dsp::Dynamics(d) => d.settle(control, self.wet.value),
            Dsp::Motion(m) => m.settle(self.param),
            Dsp::Tone(t) => t.settle(control, self.wet.value, coeff),
            Dsp::Echo { time, .. } => {
                time.step(coeff);
            }
            Dsp::Flanger { rate: lfo, .. } | Dsp::Phaser { rate: lfo, .. } => {
                lfo.step(coeff);
            }
            Dsp::Filter {
                filter,
                cutoff,
                q,
                highpass,
            } => {
                let before = (cutoff.value, q.value);
                cutoff.step(coeff);
                q.step(coeff);
                if (before.0 - cutoff.value).abs() > 1.0 || (before.1 - q.value).abs() > 0.01 {
                    let kind = if *highpass {
                        Kind::Highpass
                    } else {
                        Kind::Lowpass
                    };
                    filter.design(kind, rate, cutoff.value, q.value, 0.0);
                }
            }
            _ => {}
        }
    }

    #[inline]
    pub fn process(&mut self, frame: &mut [f32; 2]) {
        let wet = self.wet.value;
        let rate = self.rate;
        match &mut self.dsp {
            Dsp::Dynamics(d) => d.process(frame, wet, self.playing),
            Dsp::Motion(m) => m.process(frame, wet, self.playing),
            Dsp::Tone(t) => t.process(frame, wet),
            Dsp::Echo { lines, tone, time } => {
                let taps = [
                    tone.tick(0, lines[0].read(time.value)),
                    tone.tick(1, lines[1].read(time.value)),
                ];
                for ch in 0..2 {
                    let fed = taps[ch] + self.spread * (taps[1 - ch] - taps[ch]);
                    lines[ch].write(frame[ch] + fed * self.feedback);
                    frame[ch] = frame[ch] * (1.0 - wet) + taps[ch] * wet;
                }
            }
            Dsp::Reverb { combs, allpasses } => {
                for ch in 0..2 {
                    let x = frame[ch] * 0.015;
                    let mut sum = 0f32;
                    for c in combs[ch].iter_mut() {
                        sum += c.tick(x);
                    }
                    for a in allpasses[ch].iter_mut() {
                        sum = a.tick(sum);
                    }
                    frame[ch] = frame[ch] * (1.0 - wet) + sum * wet;
                }
            }
            Dsp::Flanger {
                lines,
                phase,
                rate: lfo,
                last,
            } => {
                *phase = (*phase + lfo.value / rate) % 1.0;
                let delay = (0.004 + self.spread * (2.0 * PI * *phase).sin()) * rate;
                for ch in 0..2 {
                    let tap = lines[ch].read(delay);
                    lines[ch].write(frame[ch] + last[ch] * self.feedback);
                    last[ch] = tap;
                    frame[ch] = frame[ch] * (1.0 - wet) + tap * wet;
                }
            }
            Dsp::Phaser {
                stages,
                countdown,
                phase,
                rate: lfo,
                last,
            } => {
                *phase = (*phase + lfo.value / rate) % 1.0;
                if *countdown == 0 {
                    let sweep = self.spread * (2.0 * PI * *phase).sin();
                    for (s, f) in stages.iter_mut().zip(PHASER_CENTRES) {
                        s.tune(rate, f + sweep);
                    }
                    *countdown = 32;
                }
                *countdown -= 1;
                for ch in 0..2 {
                    let mut x = frame[ch] + last[ch] * self.feedback;
                    for s in stages.iter_mut() {
                        x = s.tick(ch, x);
                    }
                    last[ch] = x;
                    frame[ch] = frame[ch] * (1.0 - wet) + x * wet;
                }
            }
            Dsp::Filter { filter, .. } => {
                for ch in 0..2 {
                    frame[ch] = filter.tick(ch, frame[ch]);
                }
            }
            Dsp::Crush {
                steps,
                hold,
                left,
                held,
            } => {
                if *left == 0 {
                    *held = frame.map(|x| (x * *steps).round() / *steps);
                    *left = *hold;
                }
                *left -= 1;
                for ch in 0..2 {
                    frame[ch] += (held[ch] - frame[ch]) * wet;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(fx: &mut Effect, frames: usize, input: impl Fn(usize) -> f32) -> Vec<f32> {
        let mut out = Vec::with_capacity(frames);
        for n in 0..frames {
            if n % 128 == 0 {
                fx.settle(0.5);
            }
            let v = input(n);
            let mut f = [v, v];
            fx.process(&mut f);
            out.push(f[0]);
        }
        out
    }

    #[test]
    fn echo_repeats_an_impulse_after_the_set_time() {
        let mut fx = Effect::new(FxKind::Echo, 44100.0);
        fx.set(1.0, 0.0);
        let out = run(&mut fx, 6000, |n| if n == 0 { 1.0 } else { 0.0 });
        let tap = (0.05 * 44100.0) as usize;
        let around: f32 = out[tap - 5..tap + 40].iter().map(|v| v.abs()).sum();
        assert!(around > 0.3, "{around}");
    }

    #[test]
    fn reverb_rings_out_and_decays() {
        let mut fx = Effect::new(FxKind::Reverb, 44100.0);
        fx.set(1.0, 0.0);
        let out = run(&mut fx, 44100, |n| if n < 100 { 0.5 } else { 0.0 });
        let early: f32 = out[2000..6000].iter().map(|v| v.abs()).sum();
        let late: f32 = out[40000..44000].iter().map(|v| v.abs()).sum();
        assert!(early > 0.5, "{early}");
        assert!(late < early * 0.2, "{late} vs {early}");
    }

    #[test]
    fn crusher_quantises() {
        let mut fx = Effect::new(FxKind::Crush, 44100.0);
        fx.set(1.0, 1.0);
        let out = run(&mut fx, 2000, |n| (n as f32 * 0.01).sin() * 0.9);
        let distinct: std::collections::BTreeSet<i32> = out[1000..]
            .iter()
            .map(|v| (v * 1000.0).round() as i32)
            .collect();
        assert!(distinct.len() <= 20, "{}", distinct.len());
    }

    #[test]
    fn filter_closes_down_on_a_high_tone() {
        let mut fx = Effect::new(FxKind::Filter, 44100.0);
        fx.set(0.0, 0.1);
        let out = run(&mut fx, 20000, |n| {
            (2.0 * PI * 8000.0 * n as f32 / 44100.0).sin()
        });
        let peak = out[10000..].iter().fold(0f32, |m, v| m.max(v.abs()));
        assert!(peak < 0.1, "{peak}");
    }

    #[test]
    fn delay_reads_never_leave_the_buffer() {
        let mut line = DelayLine::new(1000);
        for n in 0..100_000 {
            let delay = 1.0 + (n % 997) as f32 * 1.0007;
            let _ = line.read(delay);
            let _ = line.read(999.9999);
            let _ = line.read(0.0);
            line.write(n as f32 * 1e-5);
        }
    }

    #[test]
    fn dry_when_wet_is_zero() {
        for kind in [FxKind::Echo, FxKind::Flanger, FxKind::Phaser, FxKind::Crush] {
            let mut fx = Effect::new(kind, 44100.0);
            fx.set(0.0, 0.5);
            let out = run(&mut fx, 4000, |n| (n as f32 * 0.05).sin());
            for (n, v) in out.iter().enumerate().skip(2000) {
                assert!(
                    (v - (n as f32 * 0.05).sin()).abs() < 1e-3,
                    "{kind:?} at {n}"
                );
            }
        }
    }
}
