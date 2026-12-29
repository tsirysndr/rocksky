//! Stream encoders. Each takes the engine's interleaved stereo float mix at
//! its own rate and yields bytes for the socket: an MPEG audio stream, an
//! Ogg Vorbis stream, or (with the `opus` feature) an Ogg Opus stream.

use std::fmt;
use std::io::{self, Write};
use std::num::{NonZeroU32, NonZeroU8};
use std::sync::{Arc, Mutex};

use crate::profile::{Format, Profile};

#[derive(Debug)]
pub struct Error(pub String);

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Error {}

pub trait Encoder: Send {
    /// Interleaved stereo frames in; stream bytes appended to `out`.
    fn encode(&mut self, frames: &[f32], out: &mut Vec<u8>) -> Result<(), Error>;
    /// Whatever ends the stream cleanly, for a server that is still listening.
    fn finish(&mut self, out: &mut Vec<u8>);
}

/// The encoder a profile asks for, fed at `sample_rate`.
pub fn build(profile: &Profile, sample_rate: u32) -> Result<Box<dyn Encoder>, Error> {
    let channels = profile.channel_count();
    let bitrate = profile.effective_bitrate();
    match profile.format {
        Format::Mp3 => Ok(Box::new(Mp3::new(sample_rate, channels, bitrate)?)),
        Format::Ogg => Ok(Box::new(Vorbis::new(sample_rate, channels, bitrate)?)),
        #[cfg(feature = "opus")]
        Format::Opus => Ok(Box::new(opus::Opus::new(sample_rate, channels, bitrate)?)),
        #[cfg(not(feature = "opus"))]
        Format::Opus => Err(Error("this build has no Opus encoder".into())),
    }
}

/// Splits the interleaved stereo mix into the channel layout an encoder wants.
struct Planes {
    channels: u8,
    left: Vec<f32>,
    right: Vec<f32>,
}

impl Planes {
    fn new(channels: u8) -> Self {
        Planes {
            channels,
            left: Vec::new(),
            right: Vec::new(),
        }
    }

    /// Mono takes the average of both sides.
    fn split(&mut self, frames: &[f32]) {
        self.left.clear();
        self.right.clear();
        for pair in frames.chunks_exact(2) {
            if self.channels == 1 {
                self.left.push((pair[0] + pair[1]) * 0.5);
            } else {
                self.left.push(pair[0]);
                self.right.push(pair[1]);
            }
        }
    }
}

// ── MP3 ─────────────────────────────────────────────────────────────────

pub struct Mp3 {
    lame: mp3lame_encoder::Encoder,
    planes: Planes,
}

impl Mp3 {
    pub fn new(sample_rate: u32, channels: u8, bitrate: u32) -> Result<Self, Error> {
        use mp3lame_encoder::{Bitrate, Builder, Mode, Quality};
        let mut b = Builder::new().ok_or_else(|| Error("cannot allocate LAME".into()))?;
        let lame_err =
            |what: &str, e: mp3lame_encoder::BuildError| Error(format!("LAME {what}: {e:?}"));
        b.set_num_channels(channels)
            .map_err(|e| lame_err("channels", e))?;
        b.set_sample_rate(sample_rate)
            .map_err(|e| lame_err("sample rate", e))?;
        if sample_rate > 48_000 {
            b.set_output_sample_rate(NonZeroU32::new(48_000))
                .map_err(|e| lame_err("output rate", e))?;
        }
        let brate = match bitrate {
            32 => Bitrate::Kbps32,
            48 => Bitrate::Kbps48,
            64 => Bitrate::Kbps64,
            80 => Bitrate::Kbps80,
            96 => Bitrate::Kbps96,
            112 => Bitrate::Kbps112,
            160 => Bitrate::Kbps160,
            192 => Bitrate::Kbps192,
            224 => Bitrate::Kbps224,
            256 => Bitrate::Kbps256,
            320 => Bitrate::Kbps320,
            _ => Bitrate::Kbps128,
        };
        b.set_brate(brate).map_err(|e| lame_err("bitrate", e))?;
        b.set_quality(Quality::NearBest)
            .map_err(|e| lame_err("quality", e))?;
        b.set_mode(if channels == 1 {
            Mode::Mono
        } else {
            Mode::JointStereo
        })
        .map_err(|e| lame_err("mode", e))?;
        b.set_to_write_vbr_tag(false)
            .map_err(|e| lame_err("tag", e))?;
        let lame = b.build().map_err(|e| lame_err("init", e))?;
        Ok(Mp3 {
            lame,
            planes: Planes::new(channels),
        })
    }
}

impl Encoder for Mp3 {
    fn encode(&mut self, frames: &[f32], out: &mut Vec<u8>) -> Result<(), Error> {
        use mp3lame_encoder::{DualPcm, MonoPcm};
        self.planes.split(frames);
        let n = self.planes.left.len();
        out.reserve(mp3lame_encoder::max_required_buffer_size(n));
        let result = if self.planes.channels == 1 {
            self.lame.encode_to_vec(MonoPcm(&self.planes.left), out)
        } else {
            self.lame.encode_to_vec(
                DualPcm {
                    left: &self.planes.left,
                    right: &self.planes.right,
                },
                out,
            )
        };
        result
            .map(|_| ())
            .map_err(|e| Error(format!("LAME encode: {e:?}")))
    }

    fn finish(&mut self, out: &mut Vec<u8>) {
        out.reserve(mp3lame_encoder::max_required_buffer_size(0));
        let _ = self.lame.flush_to_vec::<mp3lame_encoder::FlushNoGap>(out);
    }
}

// ── Ogg Vorbis ──────────────────────────────────────────────────────────

/// A sink the Vorbis encoder writes pages into, drained after each block.
#[derive(Clone, Default)]
struct Shared(Arc<Mutex<Vec<u8>>>);

impl Write for Shared {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl Shared {
    fn drain_into(&self, out: &mut Vec<u8>) {
        out.append(&mut self.0.lock().unwrap());
    }
}

pub struct Vorbis {
    enc: Option<vorbis_enc::Encoder<Shared>>,
    sink: Shared,
    planes: Planes,
}

impl Vorbis {
    pub fn new(sample_rate: u32, channels: u8, bitrate: u32) -> Result<Self, Error> {
        use vorbis_enc::{BitrateManagementStrategy, EncoderBuilder};
        let rate = NonZeroU32::new(sample_rate).ok_or_else(|| Error("zero sample rate".into()))?;
        let ch = NonZeroU8::new(channels).ok_or_else(|| Error("zero channels".into()))?;
        let sink = Shared::default();
        let average =
            NonZeroU32::new(bitrate * 1000).ok_or_else(|| Error("zero bitrate".into()))?;
        let enc = EncoderBuilder::new(rate, ch, sink.clone())
            .bitrate_management_strategy(BitrateManagementStrategy::Abr {
                average_bitrate: average,
            })
            .stream_serial(serial())
            .comment_tag("ENCODER", concat!("rocksky-dj/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| Error(format!("Vorbis init: {e}")))?;
        Ok(Vorbis {
            enc: Some(enc),
            sink,
            planes: Planes::new(channels),
        })
    }
}

impl Encoder for Vorbis {
    fn encode(&mut self, frames: &[f32], out: &mut Vec<u8>) -> Result<(), Error> {
        let Some(enc) = self.enc.as_mut() else {
            return Err(Error("Vorbis stream finished".into()));
        };
        self.planes.split(frames);
        let block: Vec<&[f32]> = if self.planes.channels == 1 {
            vec![&self.planes.left]
        } else {
            vec![&self.planes.left, &self.planes.right]
        };
        enc.encode_audio_block(block)
            .map_err(|e| Error(format!("Vorbis encode: {e}")))?;
        self.sink.drain_into(out);
        Ok(())
    }

    fn finish(&mut self, out: &mut Vec<u8>) {
        if let Some(enc) = self.enc.take() {
            let _ = enc.finish();
            self.sink.drain_into(out);
        }
    }
}

/// A stream serial nobody else on the same server is likely to use.
fn serial() -> i32 {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    (nanos ^ pid.rotate_left(16)) as i32
}

// ── Ogg Opus ────────────────────────────────────────────────────────────

#[cfg(feature = "opus")]
mod opus {
    use super::{serial, Encoder, Error, Planes};
    use audiopus::coder::Encoder as Codec;
    use audiopus::{Application, Bitrate, Channels, SampleRate, Signal};
    use ogg::{PacketWriteEndInfo, PacketWriter};

    /// 20 ms at 48 kHz.
    const FRAME: usize = 960;

    pub struct Opus {
        codec: Codec,
        writer: PacketWriter<'static, Vec<u8>>,
        serial: u32,
        channels: u8,
        rate_in: u32,
        pre_skip: u16,
        resample_pos: f64,
        resample_last: [f32; 2],
        pending: Vec<f32>,
        granule: u64,
        scratch: Vec<u8>,
        planes: Planes,
        headers_sent: bool,
    }

    impl Opus {
        pub fn new(sample_rate: u32, channels: u8, bitrate: u32) -> Result<Self, Error> {
            let ch = if channels == 1 {
                Channels::Mono
            } else {
                Channels::Stereo
            };
            let mut codec = Codec::new(SampleRate::Hz48000, ch, Application::Audio)
                .map_err(|e| Error(format!("Opus init: {e}")))?;
            let opus_err = |what: &str, e: audiopus::Error| Error(format!("Opus {what}: {e}"));
            codec
                .set_bitrate(Bitrate::BitsPerSecond((bitrate * 1000) as i32))
                .map_err(|e| opus_err("bitrate", e))?;
            codec.set_vbr(true).map_err(|e| opus_err("vbr", e))?;
            codec
                .set_vbr_constraint(true)
                .map_err(|e| opus_err("vbr constraint", e))?;
            codec
                .set_complexity(10)
                .map_err(|e| opus_err("complexity", e))?;
            codec
                .set_signal(Signal::Music)
                .map_err(|e| opus_err("signal", e))?;
            let pre_skip = codec.lookahead().map_err(|e| opus_err("lookahead", e))? as u16;
            Ok(Opus {
                codec,
                writer: PacketWriter::new(Vec::new()),
                serial: serial() as u32,
                channels,
                rate_in: sample_rate,
                pre_skip,
                resample_pos: 0.0,
                resample_last: [0.0; 2],
                pending: Vec::new(),
                granule: 0,
                scratch: vec![0u8; 4000],
                planes: Planes::new(channels),
                headers_sent: false,
            })
        }

        fn write_headers(&mut self) -> Result<(), Error> {
            let mut head = Vec::with_capacity(19);
            head.extend_from_slice(b"OpusHead");
            head.push(1);
            head.push(self.channels);
            head.extend_from_slice(&self.pre_skip.to_le_bytes());
            head.extend_from_slice(&self.rate_in.to_le_bytes());
            head.extend_from_slice(&0i16.to_le_bytes());
            head.push(0);
            let vendor = concat!("rocksky-dj/", env!("CARGO_PKG_VERSION"));
            let mut tags = Vec::new();
            tags.extend_from_slice(b"OpusTags");
            tags.extend_from_slice(&(vendor.len() as u32).to_le_bytes());
            tags.extend_from_slice(vendor.as_bytes());
            tags.extend_from_slice(&0u32.to_le_bytes());
            self.writer
                .write_packet(head, self.serial, PacketWriteEndInfo::EndPage, 0)
                .map_err(|e| Error(format!("Ogg header: {e}")))?;
            self.writer
                .write_packet(tags, self.serial, PacketWriteEndInfo::EndPage, 0)
                .map_err(|e| Error(format!("Ogg tags: {e}")))?;
            self.headers_sent = true;
            Ok(())
        }

        /// Linear resampling to 48 kHz, interleaved stereo in and out.
        fn to_48k(&mut self, frames: &[f32]) -> Vec<f32> {
            if self.rate_in == 48_000 {
                return frames.to_vec();
            }
            let step = self.rate_in as f64 / 48_000.0;
            let n = frames.len() / 2;
            let mut out = Vec::with_capacity((n as f64 / step) as usize * 2 + 4);
            while self.resample_pos < n as f64 {
                let i = self.resample_pos.floor() as usize;
                let t = (self.resample_pos - i as f64) as f32;
                let prev = if i == 0 {
                    self.resample_last
                } else {
                    [frames[(i - 1) * 2], frames[(i - 1) * 2 + 1]]
                };
                let cur = [frames[i * 2], frames[i * 2 + 1]];
                out.push(prev[0] + (cur[0] - prev[0]) * t);
                out.push(prev[1] + (cur[1] - prev[1]) * t);
                self.resample_pos += step;
            }
            self.resample_pos -= n as f64;
            if n > 0 {
                self.resample_last = [frames[(n - 1) * 2], frames[(n - 1) * 2 + 1]];
            }
            out
        }

        fn encode_frame(&mut self, pcm: &[f32], end: PacketWriteEndInfo) -> Result<(), Error> {
            let n = self
                .codec
                .encode_float(pcm, &mut self.scratch)
                .map_err(|e| Error(format!("Opus encode: {e}")))?;
            self.granule += FRAME as u64;
            self.writer
                .write_packet(
                    self.scratch[..n].to_vec(),
                    self.serial,
                    end,
                    self.granule + self.pre_skip as u64,
                )
                .map_err(|e| Error(format!("Ogg page: {e}")))
        }

        fn take_pages(&mut self, out: &mut Vec<u8>) {
            out.append(self.writer.inner_mut());
        }
    }

    impl Encoder for Opus {
        fn encode(&mut self, frames: &[f32], out: &mut Vec<u8>) -> Result<(), Error> {
            if !self.headers_sent {
                self.write_headers()?;
            }
            let frames = self.to_48k(frames);
            self.planes.split(&frames);
            if self.channels == 1 {
                self.pending.extend_from_slice(&self.planes.left);
            } else {
                for (l, r) in self.planes.left.iter().zip(&self.planes.right) {
                    self.pending.push(*l);
                    self.pending.push(*r);
                }
            }
            let per_frame = FRAME * self.channels as usize;
            while self.pending.len() >= per_frame {
                let frame: Vec<f32> = self.pending.drain(..per_frame).collect();
                self.encode_frame(&frame, PacketWriteEndInfo::EndPage)?;
            }
            self.take_pages(out);
            Ok(())
        }

        fn finish(&mut self, out: &mut Vec<u8>) {
            if !self.headers_sent {
                return;
            }
            let per_frame = FRAME * self.channels as usize;
            let mut frame = std::mem::take(&mut self.pending);
            frame.resize(per_frame, 0.0);
            let _ = self.encode_frame(&frame, PacketWriteEndInfo::EndStream);
            self.take_pages(out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(seconds: f32, rate: u32) -> Vec<f32> {
        let n = (seconds * rate as f32) as usize;
        (0..n)
            .flat_map(|i| {
                let v = (i as f32 * 440.0 * std::f32::consts::TAU / rate as f32).sin() * 0.5;
                [v, v * 0.5]
            })
            .collect()
    }

    fn profile(format: Format, channels: crate::profile::Channels) -> Profile {
        Profile {
            format,
            channels,
            ..Default::default()
        }
    }

    #[test]
    fn mp3_yields_mpeg_frames_at_the_bitrate() {
        let mut enc = build(
            &profile(Format::Mp3, crate::profile::Channels::Stereo),
            44100,
        )
        .unwrap();
        let mut out = Vec::new();
        for chunk in tone(2.0, 44100).chunks(2048) {
            enc.encode(chunk, &mut out).unwrap();
        }
        enc.finish(&mut out);
        let sync = out
            .windows(2)
            .position(|w| w[0] == 0xFF && (w[1] & 0xE0) == 0xE0)
            .expect("an MPEG sync word");
        assert!(sync < 2000, "no ID3 padding ahead of the audio: {sync}");
        // 128 kbps over 2 s is 32 kB, give or take the encoder's delay.
        assert!((28_000..36_000).contains(&out.len()), "{}", out.len());
    }

    #[test]
    fn mp3_mono_encodes_too() {
        let mut enc = build(&profile(Format::Mp3, crate::profile::Channels::Mono), 48000).unwrap();
        let mut out = Vec::new();
        enc.encode(&tone(0.5, 48000), &mut out).unwrap();
        enc.finish(&mut out);
        assert!(!out.is_empty());
    }

    #[test]
    fn vorbis_yields_ogg_pages_and_ends_the_stream() {
        let mut enc = build(
            &profile(Format::Ogg, crate::profile::Channels::Stereo),
            44100,
        )
        .unwrap();
        let mut out = Vec::new();
        for chunk in tone(1.0, 44100).chunks(4096) {
            enc.encode(chunk, &mut out).unwrap();
        }
        assert_eq!(&out[..4], b"OggS", "headers come with the first block");
        assert!(out.windows(6).any(|w| w == b"vorbis"));
        let before = out.len();
        enc.finish(&mut out);
        assert!(out.len() > before);
        let last_page = out.windows(4).rposition(|w| w == b"OggS").unwrap();
        assert_eq!(
            out[last_page + 5] & 0x04,
            0x04,
            "end-of-stream flag on the last page"
        );
        let pages = out.windows(4).filter(|w| *w == b"OggS").count();
        assert!(pages >= 3, "{pages}");
    }

    #[test]
    fn vorbis_mono_downmixes() {
        let mut enc = build(&profile(Format::Ogg, crate::profile::Channels::Mono), 44100).unwrap();
        let mut out = Vec::new();
        enc.encode(&tone(0.3, 44100), &mut out).unwrap();
        enc.finish(&mut out);
        assert!(out.starts_with(b"OggS"));
    }

    #[cfg(feature = "opus")]
    #[test]
    fn opus_yields_an_ogg_opus_stream_from_any_rate() {
        let mut enc = build(
            &profile(Format::Opus, crate::profile::Channels::Stereo),
            44100,
        )
        .unwrap();
        let mut out = Vec::new();
        for chunk in tone(1.0, 44100).chunks(2048) {
            enc.encode(chunk, &mut out).unwrap();
        }
        assert!(out.starts_with(b"OggS"));
        assert!(out.windows(8).any(|w| w == b"OpusHead"));
        assert!(out.windows(8).any(|w| w == b"OpusTags"));
        let pages = out.windows(4).filter(|w| *w == b"OggS").count();
        // 1 s of 20 ms frames, one page each, plus two header pages.
        assert!((45..=55).contains(&pages), "{pages}");
        enc.finish(&mut out);
        let last_page = out.windows(4).rposition(|w| w == b"OggS").unwrap();
        assert_eq!(out[last_page + 5] & 0x04, 0x04);
    }

    #[cfg(not(feature = "opus"))]
    #[test]
    fn opus_is_refused_without_the_feature() {
        assert!(build(
            &profile(Format::Opus, crate::profile::Channels::Stereo),
            48000
        )
        .is_err());
    }
}
