//! Per-deck effects, one at a time, with the same kinds, ranges and feel as
//! the browser console: echo, reverb, flanger, phaser, a resonant filter and
//! a bitcrusher. `amount` is the wet share (the resonance for the filter)
//! and `param` the effect's own control, both 0..1.

use std::f32::consts::PI;

use super::eq::{Biquad, Kind, Smooth};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FxKind {
    Echo,
    Reverb,
    Flanger,
    Phaser,
    Filter,
    Crush,
}

impl FxKind {
    pub fn parse(s: &str) -> Option<Self> {
        Some(match s {
            "echo" => FxKind::Echo,
            "reverb" => FxKind::Reverb,
            "flanger" => FxKind::Flanger,
            "phaser" => FxKind::Phaser,
            "filter" => FxKind::Filter,
            "crush" => FxKind::Crush,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        match self {
            FxKind::Echo => "echo",
            FxKind::Reverb => "reverb",
            FxKind::Flanger => "flanger",
            FxKind::Phaser => "phaser",
            FxKind::Filter => "filter",
            FxKind::Crush => "crush",
        }
    }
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

enum Dsp {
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
        stages: [Biquad; 4],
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
    },
}

pub struct Effect {
    pub kind: FxKind,
    rate: f32,
    dsp: Dsp,
    wet: Smooth,
    amount: f32,
    param: f32,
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
                stages: PHASER_CENTRES.map(|f| Biquad::new(Kind::Allpass, rate, f, 0.8, 0.0)),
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
            FxKind::Crush => Dsp::Crush { steps: 256.0 },
        };
        let mut fx = Effect {
            kind,
            rate,
            dsp,
            wet: Smooth::new(0.0),
            amount: 0.5,
            param: 0.4,
        };
        fx.set(0.5, 0.4);
        fx
    }

    pub fn set(&mut self, amount: f32, param: f32) {
        self.amount = amount.clamp(0.0, 1.0);
        self.param = param.clamp(0.0, 1.0);
        self.wet.target = self.amount;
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
            Dsp::Crush { steps } => {
                *steps = 2f32.powi((16.0 - self.param * 13.0).round() as i32);
            }
        }
    }

    /// Once per block: glides the controls.
    pub fn settle(&mut self, coeff: f32) {
        self.wet.step(coeff);
        let rate = self.rate;
        match &mut self.dsp {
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
            Dsp::Echo { lines, tone, time } => {
                for ch in 0..2 {
                    let tap = lines[ch].read(time.value);
                    let fed = tone.tick(ch, tap);
                    lines[ch].write(frame[ch] + fed * 0.45);
                    frame[ch] = frame[ch] * (1.0 - wet) + fed * wet;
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
                let delay = (0.004 + 0.0025 * (2.0 * PI * *phase).sin()) * rate;
                for ch in 0..2 {
                    let tap = lines[ch].read(delay);
                    lines[ch].write(frame[ch] + last[ch] * 0.5);
                    last[ch] = tap;
                    frame[ch] = frame[ch] * (1.0 - wet) + tap * wet;
                }
            }
            Dsp::Phaser {
                stages,
                phase,
                rate: lfo,
                last,
            } => {
                *phase = (*phase + lfo.value / rate) % 1.0;
                let sweep = 600.0 * (2.0 * PI * *phase).sin();
                // Retune every 32 frames; the sweep is slow and the redesign is not free.
                if (*phase * rate / lfo.value.max(0.01)) as u32 % 32 == 0 {
                    for (s, f) in stages.iter_mut().zip(PHASER_CENTRES) {
                        s.design(Kind::Allpass, rate, f + sweep, 0.8, 0.0);
                    }
                }
                for ch in 0..2 {
                    let mut x = frame[ch] + last[ch] * 0.3;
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
            Dsp::Crush { steps } => {
                for ch in 0..2 {
                    let crushed = (frame[ch] * *steps).round() / *steps;
                    frame[ch] = frame[ch] * (1.0 - wet) + crushed * wet;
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
