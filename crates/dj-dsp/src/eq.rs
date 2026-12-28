//! Per-channel DSP for the DJ mixer: RBJ biquads, the two-stage full-kill
//! EQ (a gentle biquad stage into a Linkwitz-Riley isolator) and the
//! sweepable filter. The boost stage is a wide bell for the mid and high
//! bands and a shelf for the low band, so turning the low knob up lifts the
//! whole bass range evenly instead of peaking around 50 Hz.

use std::f32::consts::PI;

#[derive(Clone, Copy, Debug)]
pub struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: [f32; 2],
    z2: [f32; 2],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Lowpass,
    Highpass,
    Peaking,
    Lowshelf,
    Highshelf,
    Allpass,
}

impl Biquad {
    pub fn new(kind: Kind, rate: f32, freq: f32, q: f32, gain_db: f32) -> Self {
        let mut b = Biquad {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1: [0.0; 2],
            z2: [0.0; 2],
        };
        b.design(kind, rate, freq, q, gain_db);
        b
    }

    /// RBJ cookbook coefficients; `q` is the linear Q for every kind.
    pub fn design(&mut self, kind: Kind, rate: f32, freq: f32, q: f32, gain_db: f32) {
        let f = freq.clamp(10.0, rate * 0.49);
        let w0 = 2.0 * PI * f / rate;
        let (sin, cos) = w0.sin_cos();
        let a = 10f32.powf(gain_db / 40.0);
        let alpha = sin / (2.0 * q.max(0.05));
        let (b0, b1, b2, a0, a1, a2) = match kind {
            Kind::Lowpass => {
                let b1 = 1.0 - cos;
                (b1 / 2.0, b1, b1 / 2.0, 1.0 + alpha, -2.0 * cos, 1.0 - alpha)
            }
            Kind::Highpass => {
                let b1 = -(1.0 + cos);
                (
                    -b1 / 2.0,
                    b1,
                    -b1 / 2.0,
                    1.0 + alpha,
                    -2.0 * cos,
                    1.0 - alpha,
                )
            }
            Kind::Allpass => (
                1.0 - alpha,
                -2.0 * cos,
                1.0 + alpha,
                1.0 + alpha,
                -2.0 * cos,
                1.0 - alpha,
            ),
            Kind::Peaking => (
                1.0 + alpha * a,
                -2.0 * cos,
                1.0 - alpha * a,
                1.0 + alpha / a,
                -2.0 * cos,
                1.0 - alpha / a,
            ),
            Kind::Lowshelf => {
                let s = 2.0 * a.sqrt() * alpha;
                (
                    a * ((a + 1.0) - (a - 1.0) * cos + s),
                    2.0 * a * ((a - 1.0) - (a + 1.0) * cos),
                    a * ((a + 1.0) - (a - 1.0) * cos - s),
                    (a + 1.0) + (a - 1.0) * cos + s,
                    -2.0 * ((a - 1.0) + (a + 1.0) * cos),
                    (a + 1.0) + (a - 1.0) * cos - s,
                )
            }
            Kind::Highshelf => {
                let s = 2.0 * a.sqrt() * alpha;
                (
                    a * ((a + 1.0) + (a - 1.0) * cos + s),
                    -2.0 * a * ((a - 1.0) + (a + 1.0) * cos),
                    a * ((a + 1.0) + (a - 1.0) * cos - s),
                    (a + 1.0) - (a - 1.0) * cos + s,
                    2.0 * ((a - 1.0) - (a + 1.0) * cos),
                    (a + 1.0) - (a - 1.0) * cos - s,
                )
            }
        };
        self.b0 = b0 / a0;
        self.b1 = b1 / a0;
        self.b2 = b2 / a0;
        self.a1 = a1 / a0;
        self.a2 = a2 / a0;
    }

    #[inline]
    pub fn tick(&mut self, ch: usize, x: f32) -> f32 {
        let y = self.b0 * x + self.z1[ch];
        self.z1[ch] = self.b1 * x - self.a1 * y + self.z2[ch];
        self.z2[ch] = self.b2 * x - self.a2 * y;
        y
    }
}

/// Smoothed parameter: moves a fixed fraction of the way per block, which is
/// what `setTargetAtTime` does in Web Audio.
#[derive(Clone, Copy, Debug)]
pub struct Smooth {
    pub value: f32,
    pub target: f32,
}

impl Smooth {
    pub fn new(v: f32) -> Self {
        Smooth {
            value: v,
            target: v,
        }
    }
    #[inline]
    pub fn step(&mut self, coeff: f32) -> f32 {
        self.value += (self.target - self.value) * coeff;
        self.value
    }
}

pub const EQ_LOW_CORNER: f32 = 250.0;
pub const EQ_HIGH_CORNER: f32 = 2500.0;
const EQ_MIN_FREQUENCY: f32 = 10.0;
const EQ_MAX_FREQUENCY: f32 = 22050.0;
const EQ_BOOST_Q: f32 = 0.3;
const EQ_LOW_BOOST_Q: f32 = std::f32::consts::FRAC_1_SQRT_2;
const EQ_MID_CUT_Q: f32 = 0.9;
const EQ_KILL_DB: f32 = -23.0;
const EQ_ISOLATOR_START: f32 = 0.25;

fn geometric_centre(lo: f32, hi: f32) -> f32 {
    10f32.powf((lo.log10() + hi.log10()) / 2.0)
}

/// Knob position (-1..1) to the pot value: 1 centred, 4 (+12 dB) at the top, 0 at the stop.
pub fn pot_value(v: f32) -> f32 {
    if v >= 0.0 {
        4f32.powf(v)
    } else if v <= -0.995 {
        0.0
    } else {
        4f32.powf(v * 2.0)
    }
}

/// The biquad stage's gain: the pot in dB down to -12, then straight on to the kill gain.
pub fn biquad_db(value: f32) -> f32 {
    if value <= 0.0 {
        return EQ_KILL_DB;
    }
    if value > EQ_ISOLATOR_START {
        return 20.0 * value.log10();
    }
    let start_db = 20.0 * EQ_ISOLATOR_START.log10();
    start_db + (EQ_KILL_DB - start_db) * (1.0 - value / EQ_ISOLATOR_START)
}

/// The isolator's band ratio: whole above the -12 dB point, nothing at the stop.
pub fn isolator_ratio(value: f32) -> f32 {
    (value / EQ_ISOLATOR_START).clamp(0.0, 1.0)
}

/// Two cascaded Butterworth stages: a Linkwitz-Riley 4th-order crossover half.
#[derive(Clone, Copy)]
struct Lr4 {
    a: Biquad,
    b: Biquad,
}

impl Lr4 {
    fn new(kind: Kind, rate: f32, freq: f32) -> Self {
        Lr4 {
            a: Biquad::new(kind, rate, freq, std::f32::consts::FRAC_1_SQRT_2, 0.0),
            b: Biquad::new(kind, rate, freq, std::f32::consts::FRAC_1_SQRT_2, 0.0),
        }
    }
    #[inline]
    fn tick(&mut self, ch: usize, x: f32) -> f32 {
        self.b.tick(ch, self.a.tick(ch, x))
    }
}

/// Band order everywhere is [high, mid, low], as on the console.
pub struct ChannelEq {
    rate: f32,
    boost: [Biquad; 3],
    cut: [Biquad; 3],
    boost_db: [Smooth; 3],
    cut_db: [Smooth; 3],
    band_gain: [Smooth; 3],
    low: Lr4,
    mid_high: Lr4,
    mid_low: Lr4,
    high: Lr4,
    centres: [f32; 3],
    /// Knob positions and kills, [high, mid, low].
    pub knobs: [f32; 3],
    pub kills: [bool; 3],
}

impl ChannelEq {
    pub fn new(rate: f32) -> Self {
        let centres = [
            geometric_centre(EQ_HIGH_CORNER, EQ_MAX_FREQUENCY),
            geometric_centre(EQ_LOW_CORNER, EQ_HIGH_CORNER),
            geometric_centre(EQ_MIN_FREQUENCY, EQ_LOW_CORNER),
        ];
        ChannelEq {
            rate,
            boost: [
                Biquad::new(Kind::Peaking, rate, centres[0], EQ_BOOST_Q, 0.0),
                Biquad::new(Kind::Peaking, rate, centres[1], EQ_BOOST_Q, 0.0),
                Biquad::new(Kind::Lowshelf, rate, EQ_LOW_CORNER, EQ_LOW_BOOST_Q, 0.0),
            ],
            cut: [
                Biquad::new(Kind::Highshelf, rate, centres[0] / 2.0, 1.0, 0.0),
                Biquad::new(Kind::Peaking, rate, centres[1], EQ_MID_CUT_Q, 0.0),
                Biquad::new(Kind::Lowshelf, rate, centres[2] * 2.0, 1.0, 0.0),
            ],
            boost_db: [Smooth::new(0.0); 3],
            cut_db: [Smooth::new(0.0); 3],
            band_gain: [Smooth::new(1.0); 3],
            low: Lr4::new(Kind::Lowpass, rate, EQ_LOW_CORNER),
            mid_high: Lr4::new(Kind::Highpass, rate, EQ_LOW_CORNER),
            mid_low: Lr4::new(Kind::Lowpass, rate, EQ_HIGH_CORNER),
            high: Lr4::new(Kind::Highpass, rate, EQ_HIGH_CORNER),
            centres,
            knobs: [0.0; 3],
            kills: [false; 3],
        }
    }

    /// Re-targets the smoothed gains from the knob positions and kills.
    pub fn apply(&mut self) {
        for i in 0..3 {
            let value = if self.kills[i] {
                0.0
            } else {
                pot_value(self.knobs[i])
            };
            let db = biquad_db(value);
            self.boost_db[i].target = db.max(0.0);
            self.cut_db[i].target = db.min(0.0);
            self.band_gain[i].target = isolator_ratio(value);
        }
    }

    /// Call once per block: glides the gains and redesigns the biquads whose
    /// gain moved. The kinds and Q values never change.
    pub fn settle(&mut self, coeff: f32) {
        let kinds_boost = [Kind::Peaking, Kind::Peaking, Kind::Lowshelf];
        let q_boost = [EQ_BOOST_Q, EQ_BOOST_Q, EQ_LOW_BOOST_Q];
        let freq_boost = [self.centres[0], self.centres[1], EQ_LOW_CORNER];
        let kinds_cut = [Kind::Highshelf, Kind::Peaking, Kind::Lowshelf];
        let q_cut = [1.0, EQ_MID_CUT_Q, 1.0];
        let freq_cut = [
            self.centres[0] / 2.0,
            self.centres[1],
            self.centres[2] * 2.0,
        ];
        for i in 0..3 {
            let before = self.boost_db[i].value;
            let now = self.boost_db[i].step(coeff);
            if (before - now).abs() > 0.01 {
                self.boost[i].design(kinds_boost[i], self.rate, freq_boost[i], q_boost[i], now);
            }
            let before = self.cut_db[i].value;
            let now = self.cut_db[i].step(coeff);
            if (before - now).abs() > 0.01 {
                self.cut[i].design(kinds_cut[i], self.rate, freq_cut[i], q_cut[i], now);
            }
            self.band_gain[i].step(coeff);
        }
    }

    /// One frame (both channels) through the whole circuit, in place.
    #[inline]
    pub fn process(&mut self, frame: &mut [f32; 2]) {
        for ch in 0..2 {
            let mut x = frame[ch];
            for i in [2usize, 1, 0] {
                x = self.boost[i].tick(ch, x);
                x = self.cut[i].tick(ch, x);
            }
            let low = self.low.tick(ch, x);
            let mid = self.mid_low.tick(ch, self.mid_high.tick(ch, x));
            let high = self.high.tick(ch, x);
            frame[ch] = high * self.band_gain[0].value
                + mid * self.band_gain[1].value
                + low * self.band_gain[2].value;
        }
    }
}

/// The sweep filter: a knob at the centre is bypass, below it a resonant
/// low-pass closing down, above it a high-pass opening up.
pub struct SweepFilter {
    rate: f32,
    lowpass: Biquad,
    highpass: Biquad,
    position: Smooth,
}

impl SweepFilter {
    pub fn new(rate: f32) -> Self {
        SweepFilter {
            rate,
            lowpass: Biquad::new(Kind::Lowpass, rate, 22000.0, 0.7, 0.0),
            highpass: Biquad::new(Kind::Highpass, rate, 10.0, 0.7, 0.0),
            position: Smooth::new(0.0),
        }
    }

    pub fn set(&mut self, v: f32) {
        self.position.target = v.clamp(-1.0, 1.0);
    }

    pub fn settle(&mut self, coeff: f32) {
        let before = self.position.value;
        let v = self.position.step(coeff);
        if (before - v).abs() < 0.001 {
            return;
        }
        let q = 0.7 + v.abs() * 4.0;
        if v < -0.02 {
            self.lowpass.design(
                Kind::Lowpass,
                self.rate,
                22000.0 * 2f32.powf(v * 7.2),
                q,
                0.0,
            );
            self.highpass
                .design(Kind::Highpass, self.rate, 10.0, 0.7, 0.0);
        } else if v > 0.02 {
            self.highpass
                .design(Kind::Highpass, self.rate, 10.0 * 2f32.powf(v * 9.3), q, 0.0);
            self.lowpass
                .design(Kind::Lowpass, self.rate, 22000.0, 0.7, 0.0);
        } else {
            self.lowpass
                .design(Kind::Lowpass, self.rate, 22000.0, 0.7, 0.0);
            self.highpass
                .design(Kind::Highpass, self.rate, 10.0, 0.7, 0.0);
        }
    }

    #[inline]
    pub fn process(&mut self, frame: &mut [f32; 2]) {
        for ch in 0..2 {
            frame[ch] = self.highpass.tick(ch, self.lowpass.tick(ch, frame[ch]));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn response_db(eq: &mut ChannelEq, freq: f32) -> f32 {
        let rate = 44100.0;
        let mut peak = 0f32;
        for n in 0..(rate as usize) {
            let t = n as f32 / rate;
            let mut f = [(2.0 * PI * freq * t).sin(), 0.0];
            eq.process(&mut f);
            if n > rate as usize / 2 {
                peak = peak.max(f[0].abs());
            }
        }
        20.0 * peak.log10()
    }

    fn settled(knobs: [f32; 3], kills: [bool; 3]) -> ChannelEq {
        let mut eq = ChannelEq::new(44100.0);
        eq.knobs = knobs;
        eq.kills = kills;
        eq.apply();
        for _ in 0..2000 {
            eq.settle(0.5);
        }
        eq
    }

    #[test]
    fn flat_when_centred() {
        let mut eq = settled([0.0; 3], [false; 3]);
        for f in [40.0, 100.0, 250.0, 800.0, 2500.0, 7000.0, 16000.0] {
            assert!(response_db(&mut eq, f).abs() < 0.3, "{f} Hz");
        }
    }

    #[test]
    fn low_knob_boosts_and_kills_the_bass() {
        let mut up = settled([0.0, 0.0, 1.0], [false; 3]);
        assert!(response_db(&mut up, 50.0) > 11.5);
        assert!(response_db(&mut up, 100.0) > 11.0);
        assert!(response_db(&mut up, 160.0) > 9.5);
        assert!(response_db(&mut up, 250.0) > 5.0);
        assert!(response_db(&mut up, 800.0) < 1.0);
        assert!(response_db(&mut up, 2500.0).abs() < 0.5);
        let mut off = settled([0.0, 0.0, -1.0], [false; 3]);
        assert!(response_db(&mut off, 50.0) < -40.0);
        assert!(response_db(&mut off, 800.0).abs() < 0.5);
        let mut killed = settled([0.0; 3], [false, false, true]);
        assert!(response_db(&mut killed, 50.0) < -40.0);
    }

    #[test]
    fn mid_cut_leaves_the_bass_alone() {
        let mut eq = settled([0.0, -1.0, 0.0], [false; 3]);
        assert!(response_db(&mut eq, 800.0) < -40.0);
        assert!(response_db(&mut eq, 60.0) > -1.0);
        assert!(response_db(&mut eq, 12000.0) > -1.0);
    }

    #[test]
    fn knob_law_matches_the_console() {
        assert!((pot_value(0.0) - 1.0).abs() < 1e-6);
        assert!((pot_value(1.0) - 4.0).abs() < 1e-6);
        assert!((pot_value(-0.5) - 0.25).abs() < 1e-6);
        assert_eq!(pot_value(-1.0), 0.0);
        assert!((biquad_db(4.0) - 12.04).abs() < 0.01);
        assert_eq!(biquad_db(0.0), EQ_KILL_DB);
        assert_eq!(isolator_ratio(0.5), 1.0);
        assert_eq!(isolator_ratio(0.125), 0.5);
    }
}
