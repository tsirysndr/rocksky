//! A fully decoded track: interleaved stereo f32 at the file's own rate.
//! The deck reads it with a fractional step, so the ratio between the file
//! rate and the output rate folds into playback and no resampler is needed.

pub struct Pcm {
    /// Interleaved stereo samples.
    pub samples: Vec<f32>,
    pub sample_rate: u32,
    /// The track's ReplayGain tags, when the file carries them.
    pub replay_gain: Option<ReplayGainTag>,
}

impl Pcm {
    pub fn frames(&self) -> usize {
        self.samples.len() / 2
    }

    pub fn duration_secs(&self) -> f64 {
        self.frames() as f64 / self.sample_rate as f64
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReplayGainTag {
    pub gain_db: f32,
    pub peak: Option<f32>,
}

impl ReplayGainTag {
    /// The linear factor to apply, held back so the track's peak cannot clip.
    pub fn factor(self) -> f32 {
        let mut factor = 10f32.powf(self.gain_db / 20.0);
        if let Some(peak) = self.peak.filter(|p| *p > 0.0) {
            factor = factor.min(1.0 / peak);
        }
        factor
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replay_gain_is_capped_by_the_peak() {
        let loud = ReplayGainTag {
            gain_db: 6.0,
            peak: Some(0.8),
        };
        assert!((loud.factor() - 1.25).abs() < 1e-6);
        let quiet = ReplayGainTag {
            gain_db: -6.0,
            peak: Some(1.0),
        };
        assert!((quiet.factor() - 0.501187).abs() < 1e-5);
        let untagged_peak = ReplayGainTag {
            gain_db: 6.0,
            peak: None,
        };
        assert!((untagged_peak.factor() - 1.995262).abs() < 1e-5);
    }

    #[test]
    fn frames_and_duration_follow_the_stereo_layout() {
        let pcm = Pcm {
            samples: vec![0.0; 96000],
            sample_rate: 48000,
            replay_gain: None,
        };
        assert_eq!(pcm.frames(), 48000);
        assert!((pcm.duration_secs() - 1.0).abs() < 1e-9);
    }
}
