//! Mixing EQs replace the strip EQ, retaining its three knobs and kill switches.
//! Shaping EQs are applied after it, like the other deck effects.
use super::{Biquad, FxKind, Kind, Smooth};
use crate::eq::{biquad_db, pot_value, ChannelEq, EQ_HIGH_CORNER as HI, EQ_LOW_CORNER as LO};
use std::f32::consts::FRAC_1_SQRT_2;

// (natural frequency / -3 dB frequency, Q), from the conjugate poles of
// the reverse Bessel polynomials of degree 4 and 8.
const B4: &[(f32, f32)] = &[(1.430172, 0.521935), (1.603358, 0.805538)];
const B8: &[(f32, f32)] = &[
    (1.778466, 0.505991),
    (1.832093, 0.559609),
    (1.953196, 0.710852),
    (2.188726, 1.225669),
];
// Squaring a fourth-order Butterworth response gives LR8.
const BW4: &[(f32, f32)] = &[(1.0, 0.5411961), (1.0, 1.306563)];
const CENTRES: [f32; 8] = [45., 100., 220., 500., 1100., 2500., 5500., 12000.];

type Cascade = Vec<Biquad>;
fn section(rate: f32, kind: Kind, corner: f32, poles: &[(f32, f32)]) -> Cascade {
    poles
        .iter()
        .map(|&(f, q)| {
            let scale = if kind == Kind::Highpass { f.recip() } else { f };
            Biquad::new(kind, rate, corner * scale, q, 0.0)
        })
        .collect()
}
fn lr(rate: f32, kind: Kind, corner: f32) -> Cascade {
    let mut chain = section(rate, kind, corner, BW4);
    chain.extend_from_within(..);
    chain
}
#[inline]
fn filter(chain: &mut [Biquad], ch: usize, x: f32) -> f32 {
    chain.iter_mut().fold(x, |v, b| b.tick(ch, v))
}

// Align each lowpass to the same integer-frame latency using its DC group delay.
struct Delay {
    frames: Vec<[f32; 2]>,
    pos: usize,
}
impl Delay {
    fn new(n: usize) -> Self {
        Self {
            frames: vec![[0.; 2]; n.max(1)],
            pos: 0,
        }
    }
    fn tick(&mut self, ch: usize, x: f32) -> f32 {
        let y = std::mem::replace(&mut self.frames[self.pos][ch], x);
        if ch == 1 {
            self.pos = (self.pos + 1) % self.frames.len();
        }
        y
    }
}

enum Circuit {
    Bessel {
        low: Cascade,
        upper: Cascade,
        dry: Delay,
        align: Delay,
    },
    Linkwitz {
        low: Cascade,
        upper: Cascade,
        mid: Cascade,
        high: Cascade,
        align: Cascade,
    },
    FullKill(Box<ChannelEq>),
    Bank(Cascade),
}

pub(super) struct Tone {
    kind: FxKind,
    rate: f32,
    circuit: Circuit,
    knobs: [f32; 3],
    kills: [bool; 3],
    gain: [Smooth; 3],
    last: Option<[f32; 3]>,
    compensation: f32,
    settings: [f32; 8],
}

impl Tone {
    pub fn new(kind: FxKind, rate: f32) -> Self {
        let circuit = match kind {
            FxKind::Bessel4 | FxKind::Bessel8 => {
                let poles = if kind == FxKind::Bessel4 { B4 } else { B8 };
                let latency = |hz: f32| {
                    poles
                        .iter()
                        .map(|&(scale, q)| {
                            0.5 / (q * (std::f32::consts::PI * hz * scale / rate).tan())
                        })
                        .sum::<f32>()
                        .round() as usize
                };
                let total = latency(LO);
                Circuit::Bessel {
                    low: section(rate, Kind::Lowpass, LO, poles),
                    upper: section(rate, Kind::Lowpass, HI, poles),
                    dry: Delay::new(total),
                    align: Delay::new(total.saturating_sub(latency(HI))),
                }
            }
            FxKind::LinkwitzRiley8 => Circuit::Linkwitz {
                low: lr(rate, Kind::Lowpass, LO),
                upper: lr(rate, Kind::Highpass, LO),
                mid: lr(rate, Kind::Lowpass, HI),
                high: lr(rate, Kind::Highpass, HI),
                align: section(rate, Kind::Allpass, HI, BW4),
            },
            FxKind::FullKill => Circuit::FullKill(Box::new(ChannelEq::new(rate))),
            _ => {
                let n = match kind {
                    FxKind::Biquad => 3,
                    FxKind::Graphic => 8,
                    _ => 2,
                };
                Circuit::Bank(vec![Biquad::new(Kind::Peaking, rate, 1000., 1., 0.); n])
            }
        };
        Self {
            kind,
            rate,
            circuit,
            knobs: [0.; 3],
            kills: [false; 3],
            gain: [Smooth::new(1.); 3],
            last: None,
            compensation: 1.0,
            settings: [0.; 8],
        }
    }

    pub fn controls(&mut self, value: impl Fn(usize, f32) -> f32) {
        let next = match self.kind {
            FxKind::Graphic => std::array::from_fn(|i| value(i, 0.).clamp(-12., 12.)),
            FxKind::Parametric => [
                value(0, 9.).clamp(-18., 18.),
                value(1, 2.).clamp(0.2, 10.),
                value(2, 500.).clamp(30., 18000.),
                value(3, -5.).clamp(-18., 18.),
                value(4, 0.85).clamp(0.2, 10.),
                0.,
                0.,
                0.,
            ],
            _ => return,
        };
        if self.settings != next {
            self.settings = next;
            self.last = None;
        }
    }

    fn mixing(&self) -> bool {
        matches!(
            self.kind,
            FxKind::Bessel4
                | FxKind::Bessel8
                | FxKind::LinkwitzRiley8
                | FxKind::FullKill
                | FxKind::Biquad
        )
    }

    pub fn mixer_eq(&mut self, knobs: [f32; 3], kills: [bool; 3]) -> bool {
        self.knobs = knobs;
        self.kills = kills;
        self.mixing()
    }

    pub fn settle(&mut self, p: f32, wet: f32, coeff: f32) {
        let tilt = (2.0 * p - 1.0) * wet;
        let knobs = [
            (self.knobs[0] + tilt).clamp(-1., 1.),
            self.knobs[1],
            (self.knobs[2] - tilt).clamp(-1., 1.),
        ];
        for (i, g) in self.gain.iter_mut().enumerate() {
            g.target = if self.kills[i] {
                0.
            } else {
                pot_value(knobs[i])
            };
            g.step(coeff);
        }
        match &mut self.circuit {
            Circuit::FullKill(eq) => {
                eq.knobs = knobs;
                eq.kills = self.kills;
                eq.apply();
                eq.settle(coeff);
            }
            Circuit::Bank(bank) => {
                let values = if self.kind == FxKind::Biquad {
                    self.gain.map(|g| g.value)
                } else {
                    [p, 0., 0.]
                };
                if self.last == Some(values) {
                    return;
                }
                self.last = Some(values);
                let rate = self.rate;
                match self.kind {
                    FxKind::Biquad => {
                        for (i, (k, f)) in [
                            (Kind::Highshelf, HI),
                            (Kind::Peaking, (LO * HI).sqrt()),
                            (Kind::Lowshelf, LO),
                        ]
                        .into_iter()
                        .enumerate()
                        {
                            bank[i].design(k, rate, f, 0.8, biquad_db(values[i]));
                        }
                    }
                    FxKind::Graphic => {
                        // Morph between a smile and a mid-forward curve.
                        for (i, b) in bank.iter_mut().enumerate() {
                            let k = match i {
                                0 => Kind::Lowshelf,
                                7 => Kind::Highshelf,
                                _ => Kind::Peaking,
                            };
                            let db = [8., 6., 2., -3., -4., -1., 4., 7.][i] * (p * 2. - 1.);
                            b.design(
                                k,
                                rate,
                                CENTRES[i],
                                1.225,
                                (db + self.settings[i]).clamp(-18., 18.),
                            );
                        }
                    }
                    FxKind::Parametric => {
                        // The main knob sweeps the first centre frequency.
                        let hz = 100. * 100f32.powf(p);
                        let s = &self.settings;
                        bank[0].design(Kind::Peaking, rate, hz, s[1], s[0]);
                        bank[1].design(Kind::Peaking, rate, s[2], s[4], s[3]);
                    }
                    FxKind::Loudness => {
                        self.compensation = 10f32.powf(-0.6 * p);
                        bank[0].design(Kind::Lowshelf, rate, 160., FRAC_1_SQRT_2, 12. * p);
                        bank[1].design(Kind::Highshelf, rate, 5000., FRAC_1_SQRT_2, 6. * p);
                    }
                    _ => unreachable!(),
                }
            }
            _ => {}
        }
    }

    pub fn process(&mut self, frame: &mut [f32; 2], wet: f32) {
        if let Circuit::FullKill(eq) = &mut self.circuit {
            eq.process(frame);
            return;
        }
        let [h, m, l] = self.gain.map(|g| g.value);
        for (ch, x) in frame.iter_mut().enumerate() {
            *x = match &mut self.circuit {
                Circuit::Bessel {
                    low,
                    upper,
                    dry,
                    align,
                } => {
                    let bass = filter(low, ch, *x);
                    let lower_pair = align.tick(ch, filter(upper, ch, *x));
                    h * dry.tick(ch, *x) + (m - h) * lower_pair + (l - m) * bass
                }
                Circuit::Linkwitz {
                    low,
                    upper,
                    mid,
                    high,
                    align,
                } => {
                    let bass = filter(low, ch, *x);
                    let rest = filter(upper, ch, *x);
                    // The low path must carry the phase of the upper split too.
                    l * filter(align, ch, bass)
                        + m * filter(mid, ch, rest)
                        + h * filter(high, ch, rest)
                }
                Circuit::Bank(bank) => {
                    let y = filter(bank, ch, *x);
                    match self.kind {
                        FxKind::Biquad => y,
                        FxKind::Loudness => *x + wet * (y * self.compensation - *x),
                        _ => *x + wet * (y - *x),
                    }
                }
                Circuit::FullKill(_) => unreachable!(),
            };
        }
    }
}
