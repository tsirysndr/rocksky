//! Whole-file decode to interleaved stereo f32 at the file's own rate. The
//! deck reads it with a fractional step, so no separate resampler is needed:
//! the ratio between the file rate and the output rate folds into the step.
//!
//! Symphonia first. What it refuses goes through the Rockbox codecs, which
//! cover the long tail (WavPack, TTA, APE, Musepack, Opus, …) but share one
//! global codec state per process: that decode waits for whatever the
//! player engine is decoding, so it is the fallback and never the default.

use anyhow::{bail, Context, Result};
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
    let ext = extension_of(hint, &bytes);
    match decode_symphonia(bytes.clone(), hint) {
        Ok(pcm) => Ok(pcm),
        Err(first) => match ext.as_deref() {
            Some(ext) => decode_rockbox(&bytes, ext)
                .map_err(|second| anyhow::anyhow!("{first}; rockbox fallback: {second}")),
            None => Err(first),
        },
    }
}

/// The codecs probe by file name and some need a seekable source, so the
/// bytes go through a scratch file rather than the in-memory entry point.
fn decode_rockbox(bytes: &[u8], ext: &str) -> Result<Pcm> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let path =
        std::env::temp_dir().join(format!("playerd-dj-{}-{stamp}.{ext}", std::process::id()));
    std::fs::write(&path, bytes).with_context(|| format!("writing {}", path.display()))?;
    let decoded = rockbox_codecs::decode_file_sync(&path).map_err(|e| anyhow::anyhow!("{e}"));
    let _ = std::fs::remove_file(&path);
    let decoded = decoded?;
    if decoded.pcm.is_empty() || decoded.sample_rate == 0 {
        bail!("nothing decoded");
    }
    Ok(Pcm {
        samples: decoded.pcm.iter().map(|&s| s as f32 / 32768.0).collect(),
        sample_rate: decoded.sample_rate,
    })
}

/// The container name the Rockbox probe wants: from the hint when it has
/// one, else from the magic bytes of the formats symphonia lacks.
fn extension_of(hint: Option<&str>, bytes: &[u8]) -> Option<String> {
    if let Some(h) = hint.map(str::trim).filter(|h| !h.is_empty()) {
        let ext = h.rsplit('/').next().unwrap_or(h).trim_start_matches('.');
        let ext = match ext {
            "x-wavpack" => "wv",
            "x-tta" | "tta" => "tta",
            "x-ape" | "x-monkeys-audio" => "ape",
            "x-musepack" => "mpc",
            "x-opus+ogg" | "opus" => "opus",
            other => other,
        };
        if !ext.is_empty() {
            return Some(ext.to_ascii_lowercase());
        }
    }
    let starts = |m: &[u8]| bytes.len() >= m.len() && &bytes[..m.len()] == m;
    if starts(b"wvpk") {
        Some("wv".into())
    } else if starts(b"TTA1") {
        Some("tta".into())
    } else if starts(b"MAC ") {
        Some("ape".into())
    } else if starts(b"MPCK") || starts(b"MP+") {
        Some("mpc".into())
    } else if starts(b"OggS") {
        Some(if bytes.windows(8).take(200).any(|w| w == b"OpusHead") {
            "opus".into()
        } else {
            "ogg".into()
        })
    } else {
        None
    }
}

fn decode_symphonia(bytes: Vec<u8>, hint: Option<&str>) -> Result<Pcm> {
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

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(ext: &str, codec_args: &[&str]) -> Option<Vec<u8>> {
        let dir = std::env::temp_dir().join("playerd-dj-decode-tests");
        std::fs::create_dir_all(&dir).ok()?;
        let path = dir.join(format!("tone.{ext}"));
        let status = std::process::Command::new("ffmpeg")
            .args([
                "-y",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=2",
                "-af",
                "volume=9",
            ])
            .args(codec_args)
            .arg(&path)
            .status()
            .ok()?;
        status
            .success()
            .then(|| std::fs::read(&path).ok())
            .flatten()
    }

    fn assert_tone(pcm: &Pcm) {
        assert!(
            (pcm.duration_secs() - 2.0).abs() < 0.1,
            "{}",
            pcm.duration_secs()
        );
        let peak = pcm.samples.iter().fold(0f32, |m, s| m.max(s.abs()));
        assert!(peak > 0.3 && peak <= 1.0, "{peak}");
    }

    #[test]
    fn wav_decodes_with_symphonia() {
        let Some(bytes) = fixture("wav", &["-ac", "2"]) else {
            return;
        };
        assert_tone(&decode(bytes, Some("wav")).unwrap());
    }

    #[test]
    fn wavpack_falls_through_to_rockbox() {
        let Some(bytes) = fixture("wv", &["-ac", "2", "-c:a", "wavpack"]) else {
            return;
        };
        assert!(decode_symphonia(bytes.clone(), Some("wv")).is_err());
        assert_tone(&decode(bytes.clone(), Some("wv")).unwrap());
        assert_tone(&decode(bytes, None).unwrap());
    }

    #[test]
    fn tta_falls_through_to_rockbox() {
        let Some(bytes) = fixture("tta", &["-ac", "2", "-c:a", "tta"]) else {
            return;
        };
        assert_tone(&decode(bytes, Some("audio/x-tta")).unwrap());
    }

    #[test]
    fn opus_is_told_apart_from_vorbis() {
        let Some(bytes) = fixture("opus", &["-ac", "2", "-c:a", "libopus"]) else {
            return;
        };
        assert_eq!(extension_of(None, &bytes).as_deref(), Some("opus"));
        assert_tone(&decode(bytes, None).unwrap());
    }
}
