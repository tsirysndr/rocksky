//! Stereo-linked level processing and a four-pole nonlinear ladder.
use super::FxKind;
use std::f32::consts::PI;

pub(super) struct Dynamics {
    kind: FxKind,
    rate: f32,
    gain: [f32; 2],
    attack: f32,
    release: f32,
    envelope: f32,
    makeup: f32,
    random: u32,
    poles: [[f32; 4]; 2],
    feedback: f32,
    high: bool,
    ladder_mix: f32,
    clip: bool,
    ratio: f32,
    floor: f32,
    output: f32,
    width: f32,
}

fn db(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

impl Dynamics {
    pub fn new(kind: FxKind, rate: f32) -> Self {
        let time = |ms: f32| 1.0 - (-1000.0 / (ms * rate)).exp();
        Self {
            kind,
            rate,
            gain: [1.0; 2],
            attack: time(4.0),
            release: time(180.0),
            envelope: 0.0,
            makeup: 1.0,
            random: 0xbead_1234,
            poles: [[0.0; 4]; 2],
            feedback: 0.0,
            high: false,
            ladder_mix: 0.,
            clip: false,
            ratio: 4.,
            floor: 0.001,
            output: 1.,
            width: 1.,
        }
    }

    pub fn controls(&mut self, value: impl Fn(usize, f32) -> f32) {
        match self.kind {
            FxKind::Distortion | FxKind::Gain => self.clip = value(0, 0.) >= 0.5,
            FxKind::Balance => self.width = value(0, 1.).clamp(0., 2.),
            FxKind::Compressor | FxKind::AutoGain => {
                if self.kind == FxKind::Compressor {
                    self.ratio = value(0, 4.).clamp(1., 20.);
                } else {
                    self.floor = db(value(0, -60.).clamp(-90., -20.));
                }
                let time = |ms: f32| 1.0 - (-1000.0 / (self.rate * ms)).exp();
                self.attack = time(value(1, 4.).clamp(0.1, 200.));
                self.release = time(value(2, 180.).clamp(5., 2000.));
                self.output = db(value(3, 0.).clamp(-12., 12.));
            }
            _ => {}
        }
    }

    pub fn settle(&mut self, p: f32, amount: f32) {
        let v = p * 2.0 - 1.0;
        self.gain = match self.kind {
            FxKind::Balance => [1.0 - v.max(0.0), 1.0 + v.min(0.0)],
            FxKind::Gain => [db(24.0 * v); 2],
            FxKind::Distortion => {
                let drive = db(p * 30.0);
                [drive, 1.0 / drive.tanh()]
            }
            FxKind::WhiteNoise => [db(-48.0 + 36.0 * p); 2],
            FxKind::Compressor => [db(-42.0 + 42.0 * p); 2],
            FxKind::AutoGain => [db(-30.0 + 24.0 * p); 2],
            FxKind::Moog => {
                // Fade to a neutral center as the filter changes direction.
                self.ladder_mix = ((v.abs() - 0.001) * 10.).clamp(0., 1.);
                if self.high != (v > 0.0) {
                    self.high = v > 0.0;
                    self.poles = [[0.; 4]; 2];
                }
                // Two integration steps per sample. Each pole uses a trapezoidal
                // integrator; solve the linear part of the feedback loop first.
                let hz = if self.high {
                    15.0 * 512f32.powf(v)
                } else {
                    20000.0 * 512f32.powf(v)
                };
                let g = (PI * hz.min(0.45 * self.rate) / (2.0 * self.rate)).tan();
                self.feedback = amount * 3.85;
                [g / (1.0 + g); 2]
            }
            _ => unreachable!(),
        };
    }

    fn level(&mut self, peak: f32) -> f32 {
        let coeff = if peak > self.envelope {
            self.attack
        } else {
            self.release
        };
        self.envelope += coeff * (peak - self.envelope);
        let target = self.gain[0];
        if self.kind == FxKind::Compressor {
            // Linked so the stereo image stays put.
            if self.envelope <= target {
                return 1.0;
            }
            let ratio = target / self.envelope;
            return if self.ratio == 4. {
                (ratio * ratio.sqrt()).sqrt()
            } else {
                ratio.powf(1.0 - 1.0 / self.ratio)
            };
        }
        // Do not chase silence. Limit automatic boost to 12 dB and slew it
        // more slowly than attenuation to avoid pumping on drum transients.
        let wanted = if self.envelope < self.floor {
            1.0
        } else {
            (target / self.envelope).clamp(0.063, 4.0)
        };
        self.makeup += (wanted - self.makeup)
            * if wanted < self.makeup {
                self.attack
            } else {
                self.release
            };
        self.makeup
    }

    fn ladder(&mut self, ch: usize, x: f32) -> f32 {
        let g = self.gain[0];
        let k = self.feedback;
        let z = &mut self.poles[ch];
        let mut out = 0.0;
        for _ in 0..2 {
            let memory = (1.0 - g) * (((z[0] * g + z[1]) * g + z[2]) * g + z[3]);
            let mut y = ((x - k * memory) / (1.0 + k * g.powi(4))).tanh();
            // (1 - LP)^4 gives the complementary high-pass response.
            let mut hp = y;
            for (s, scale) in z.iter_mut().zip([-4.0, 6.0, -4.0, 1.0]) {
                let delta = (y - *s) * g;
                y = *s + delta;
                *s = y + delta;
                hp += scale * y;
            }
            out = if self.high { hp } else { y };
        }
        out
    }

    pub fn process(&mut self, frame: &mut [f32; 2], wet: f32, playing: bool) {
        let gain = match self.kind {
            FxKind::Compressor | FxKind::AutoGain => self.level(frame[0].abs().max(frame[1].abs())),
            _ => 1.0,
        };
        let mid = (frame[0] + frame[1]) * 0.5;
        for (ch, sample) in frame.iter_mut().enumerate() {
            let x = *sample;
            let y = match self.kind {
                FxKind::Balance => (mid + (x - mid) * self.width) * self.gain[ch],
                FxKind::Gain | FxKind::Distortion if self.clip => (x * self.gain[0]).clamp(-1., 1.),
                FxKind::Gain => x * self.gain[0],
                FxKind::Distortion => (x * self.gain[0]).tanh() * self.gain[1],
                FxKind::Compressor | FxKind::AutoGain => x * gain * self.output,
                FxKind::WhiteNoise => {
                    if !playing {
                        return;
                    }
                    let mut r = self.random;
                    r ^= r << 13;
                    r ^= r >> 17;
                    r ^= r << 5;
                    self.random = r;
                    (r as i32 as f32 / 2147483648.0) * self.gain[ch]
                }
                FxKind::Moog => {
                    *sample = x + self.ladder_mix * (self.ladder(ch, x) - x);
                    continue;
                }
                _ => unreachable!(),
            };
            *sample = x + wet * (y - x);
        }
    }
}
