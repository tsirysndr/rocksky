//! Waveform peaks for the controller's canvases and, when the library gave
//! none, a tempo and beat grid. The method is the browser engine's: an onset
//! curve, autocorrelation over 60–200 BPM, then a comb over fractional periods
//! that pins the period down and yields the phase.

use super::decode::Pcm;

pub const PEAK_SAMPLES: usize = 256;
const HOP: usize = 512;
const ANALYSIS_SECONDS: usize = 90;

/// Max absolute sample per `PEAK_SAMPLES` frames, quantised to a byte.
pub fn peaks(pcm: &Pcm) -> Vec<u8> {
    let frames = pcm.frames();
    let count = frames.div_ceil(PEAK_SAMPLES);
    let mut out = Vec::with_capacity(count);
    for b in 0..count {
        let start = b * PEAK_SAMPLES;
        let end = (start + PEAK_SAMPLES).min(frames);
        let mut peak = 0f32;
        for i in start..end {
            peak = peak
                .max(pcm.samples[i * 2].abs())
                .max(pcm.samples[i * 2 + 1].abs());
        }
        out.push((peak.clamp(0.0, 1.0) * 255.0).round() as u8);
    }
    out
}

struct Onsets {
    curve: Vec<f32>,
    rate: f32,
}

fn onset_curve(pcm: &Pcm) -> Onsets {
    let frames = pcm
        .frames()
        .min(pcm.sample_rate as usize * ANALYSIS_SECONDS);
    let count = frames / HOP;
    let mut energy = vec![0f32; count];
    for (f, slot) in energy.iter_mut().enumerate() {
        let start = f * HOP;
        let mut sum = 0f32;
        for i in start..start + HOP {
            let l = pcm.samples[i * 2];
            let r = pcm.samples[i * 2 + 1];
            sum += l * l + r * r;
        }
        *slot = (sum / (HOP as f32 * 2.0)).sqrt();
    }
    let mut curve = vec![0f32; count];
    for f in 1..count {
        let d = energy[f] - energy[f - 1];
        curve[f] = d.max(0.0);
    }
    Onsets {
        curve,
        rate: pcm.sample_rate as f32 / HOP as f32,
    }
}

fn interpolated(curve: &[f32], x: f32) -> f32 {
    let i = x.floor();
    if i < 0.0 || (i as usize) + 1 >= curve.len() {
        return 0.0;
    }
    let i = i as usize;
    curve[i] + (curve[i + 1] - curve[i]) * (x - i as f32)
}

fn comb_score(curve: &[f32], period: f32, phase: f32) -> f32 {
    let mut sum = 0f32;
    let mut t = phase;
    while t < curve.len() as f32 {
        sum += interpolated(curve, t);
        t += period;
    }
    sum
}

fn best_phase(curve: &[f32], period: f32) -> (f32, f32) {
    let mut best = (0f32, -1f32);
    let mut phase = 0f32;
    while phase < period {
        let score = comb_score(curve, period, phase);
        if score > best.1 {
            best = (phase, score);
        }
        phase += 0.5;
    }
    best
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tempo {
    pub bpm: f32,
    /// Seconds from the start of the track to a beat.
    pub offset: f32,
}

pub fn analyze_tempo(pcm: &Pcm) -> Option<Tempo> {
    let Onsets { curve, rate } = onset_curve(pcm);
    if (curve.len() as f32) < rate * 10.0 {
        return None;
    }
    let min_lag = ((rate * 60.0) / 200.0).floor() as usize;
    let max_lag = ((rate * 60.0) / 60.0).ceil() as usize;
    let mut best = 0f32;
    let mut best_lag = 0usize;
    for lag in min_lag..=max_lag.min(curve.len().saturating_sub(1)) {
        let mut sum = 0f32;
        for i in lag..curve.len() {
            sum += curve[i] * curve[i - lag];
        }
        let bpm = (rate * 60.0) / lag as f32;
        let weight = if (90.0..=150.0).contains(&bpm) {
            1.0
        } else {
            0.85
        };
        let score = sum / (curve.len() - lag) as f32 * weight;
        if score > best {
            best = score;
            best_lag = lag;
        }
    }
    if best_lag == 0 {
        return None;
    }
    let mut fine = (best_lag as f32, 0f32, -1f32);
    let mut period = best_lag as f32 - 1.0;
    while period <= best_lag as f32 + 1.0 {
        let (phase, score) = best_phase(&curve, period);
        if score > fine.2 {
            fine = (period, phase, score);
        }
        period += 0.01;
    }
    Some(Tempo {
        bpm: ((rate * 60.0 / fine.0) * 100.0).round() / 100.0,
        offset: fine.1 / rate,
    })
}

/// The beat phase for a tempo the library already knows.
pub fn beat_offset(pcm: &Pcm, bpm: f32) -> f32 {
    let Onsets { curve, rate } = onset_curve(pcm);
    best_phase(&curve, rate * 60.0 / bpm).0 / rate
}

#[cfg(test)]
mod tests {
    use super::*;

    fn click_track(bpm: f32, seconds: f32, first_beat: f32) -> Pcm {
        let rate = 22050u32;
        let frames = (seconds * rate as f32) as usize;
        let mut samples = vec![0f32; frames * 2];
        let beat = 60.0 / bpm;
        let mut t = first_beat;
        while t < seconds {
            let start = (t * rate as f32) as usize;
            for i in 0..400 {
                if start + i < frames {
                    let v = 0.9 * (-(i as f32) / 80.0).exp() * ((i as f32) * 0.5).sin();
                    samples[(start + i) * 2] = v;
                    samples[(start + i) * 2 + 1] = v;
                }
            }
            t += beat;
        }
        Pcm {
            samples,
            sample_rate: rate,
            replay_gain: None,
        }
    }

    #[test]
    fn finds_the_tempo_within_a_tenth() {
        for bpm in [96.0, 128.0, 174.0] {
            let t = analyze_tempo(&click_track(bpm, 30.0, 0.0)).expect("tempo");
            assert!((t.bpm - bpm).abs() < 0.1, "{bpm}: {}", t.bpm);
        }
    }

    #[test]
    fn anchors_the_grid_on_the_first_click() {
        let off = beat_offset(&click_track(120.0, 30.0, 0.2), 120.0);
        assert!((off - 0.2).abs() < 0.03, "{off}");
    }

    #[test]
    fn peaks_cover_the_track() {
        let pcm = click_track(120.0, 4.0, 0.0);
        let p = peaks(&pcm);
        assert_eq!(p.len(), (4 * 22050usize).div_ceil(PEAK_SAMPLES));
        assert!(p.iter().any(|&v| v > 100));
    }
}
