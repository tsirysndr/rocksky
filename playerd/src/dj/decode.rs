//! Whole-file decode to interleaved stereo f32 at the file's own rate. The
//! deck reads it with a fractional step, so no separate resampler is needed:
//! the ratio between the file rate and the output rate folds into the step.

use anyhow::{bail, Result};
use std::io::Cursor;
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::{MediaSourceStream, MediaSourceStreamOptions};
use symphonia::core::meta::MetadataOptions;

pub struct Pcm {
    /// Interleaved stereo samples.
    pub samples: Vec<f32>,
    pub sample_rate: u32,
}

impl Pcm {
    pub fn frames(&self) -> usize {
        self.samples.len() / 2
    }

    pub fn duration_secs(&self) -> f64 {
        self.frames() as f64 / self.sample_rate as f64
    }
}

/// Decode `bytes` completely. `hint` is a file extension or MIME type when
/// known; the container is probed either way.
pub fn decode(bytes: Vec<u8>, hint: Option<&str>) -> Result<Pcm> {
    if bytes.is_empty() {
        bail!("empty audio");
    }
    let source = MediaSourceStream::new(
        Box::new(Cursor::new(bytes)),
        MediaSourceStreamOptions::default(),
    );
    let mut probe_hint = Hint::new();
    if let Some(h) = hint.map(str::trim).filter(|h| !h.is_empty()) {
        let ext = h.rsplit('/').next().unwrap_or(h);
        probe_hint.with_extension(ext);
    }
    let mut format = symphonia::default::get_probe().probe(
        &probe_hint,
        source,
        FormatOptions::default(),
        MetadataOptions::default(),
    )?;
    let track = format
        .default_track(TrackType::Audio)
        .or_else(|| format.tracks().first())
        .ok_or_else(|| anyhow::anyhow!("no audio track"))?;
    let track_id = track.id;
    let codec_params = track
        .codec_params
        .as_ref()
        .and_then(|p| p.audio())
        .ok_or_else(|| anyhow::anyhow!("track carries no audio parameters"))?
        .clone();
    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(&codec_params, &AudioDecoderOptions::default())?;
    let mut sample_rate = 0u32;
    let mut samples: Vec<f32> = Vec::new();
    let mut interleaved: Vec<f32> = Vec::new();
    loop {
        let packet = match format.next_packet() {
            Ok(Some(p)) => p,
            Ok(None) => break,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        };
        if packet.track_id != track_id {
            continue;
        }
        let audio = match decoder.decode(&packet) {
            Ok(a) => a,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        };
        let spec = audio.spec();
        let channels = spec.channels().count();
        if sample_rate == 0 {
            sample_rate = spec.rate();
        }
        if channels == 0 || spec.rate() != sample_rate {
            break;
        }
        audio.copy_to_vec_interleaved(&mut interleaved);
        match channels {
            1 => {
                for &s in &interleaved {
                    samples.push(s);
                    samples.push(s);
                }
            }
            2 => samples.extend_from_slice(&interleaved),
            n => {
                for frame in interleaved.chunks(n) {
                    samples.push(frame[0]);
                    samples.push(frame[1]);
                }
            }
        }
    }
    if samples.is_empty() || sample_rate == 0 {
        bail!("nothing decoded");
    }
    Ok(Pcm {
        samples,
        sample_rate,
    })
}
