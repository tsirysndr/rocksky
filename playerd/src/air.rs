//! The air bus: the audio a listener hears. The regular player fills it with
//! its pre-volume output and the DJ mix takes it over while a deck plays, so
//! whatever is on air arrives here as one stream. A reader thread fans it
//! out to the HLS encoder and the live broadcast connections, off the audio
//! callbacks.

use std::io::Read;
use std::sync::Arc;

use anyhow::Result;
use rockbox_playback::tap::{PcmTap, PcmTapReader};
use rocksky_dj_broadcast::OnAir;

/// Two seconds at 48 kHz: a stalled reader drops frames instead of blocking.
const CAPACITY_FRAMES: usize = 96_000;
const BLOCK_FRAMES: usize = 1024;

/// The bus before the player opens: the tap goes into the player config.
pub struct Air {
    tap: Arc<PcmTap>,
    reader: PcmTapReader,
    on_air: OnAir,
}

/// The running bus, for the DJ engine (which writes the mix into the tap)
/// and the broadcast manager (which hands connections to the on-air tap).
#[derive(Clone)]
pub struct Bus {
    pub tap: Arc<PcmTap>,
    pub rate: u32,
    pub on_air: OnAir,
}

impl Default for Air {
    fn default() -> Self {
        Self::new()
    }
}

impl Air {
    pub fn new() -> Air {
        let (tap, reader) = PcmTap::new(CAPACITY_FRAMES);
        Air {
            tap,
            reader,
            on_air: OnAir::default(),
        }
    }

    pub fn tap(&self) -> Arc<PcmTap> {
        self.tap.clone()
    }

    /// Starts the fan-out once the player's output rate is known. `hls` is
    /// the encoder's input, which runs at the same rate.
    pub fn run(self, rate: u32, hls: Option<Arc<PcmTap>>) -> Result<Bus> {
        let Air {
            tap,
            mut reader,
            on_air,
        } = self;
        let bus = Bus {
            tap,
            rate,
            on_air: on_air.clone(),
        };
        std::thread::Builder::new()
            .name("playerd-air".into())
            .spawn(move || {
                let mut bytes = vec![0u8; BLOCK_FRAMES * 4];
                let mut carry: Vec<u8> = Vec::new();
                let mut frames: Vec<f32> = Vec::with_capacity(BLOCK_FRAMES * 2);
                loop {
                    let n = match reader.read(&mut bytes) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => n,
                    };
                    carry.extend_from_slice(&bytes[..n]);
                    let whole = carry.len() - carry.len() % 4;
                    if whole == 0 {
                        continue;
                    }
                    let block = carry.drain(..whole).collect::<Vec<u8>>();
                    if let Some(hls) = &hls {
                        feed_hls(hls, &block);
                    }
                    if on_air.is_live() {
                        frames.clear();
                        frames.extend(
                            block
                                .chunks_exact(2)
                                .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0),
                        );
                        on_air.push(&frames);
                    }
                }
            })?;
        Ok(bus)
    }
}

/// The encoder's reader holds the tap lock while it drains, so a refused
/// capture is retried briefly before the block is given up.
fn feed_hls(hls: &PcmTap, block: &[u8]) {
    for _ in 0..20 {
        if let Some(mut capture) = hls.capture_priority() {
            for frame in block.chunks_exact(4) {
                capture.push(
                    i16::from_le_bytes([frame[0], frame[1]]),
                    i16::from_le_bytes([frame[2], frame[3]]),
                );
            }
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(1));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drain(reader: &mut PcmTapReader, tap: &PcmTap) -> Vec<i16> {
        tap.close();
        let mut bytes = Vec::new();
        let _ = reader.read_to_end(&mut bytes);
        bytes
            .chunks_exact(2)
            .map(|b| i16::from_le_bytes([b[0], b[1]]))
            .collect()
    }

    #[test]
    fn the_player_output_reaches_the_hls_tap() {
        let air = Air::new();
        let source = air.tap();
        let (hls, mut hls_reader) = PcmTap::new(10_000);
        let _bus = air.run(48000, Some(hls.clone())).unwrap();
        {
            let mut capture = source.capture().unwrap();
            for i in 0..1000 {
                capture.push(i, -i);
            }
        }
        let mut bytes = vec![0u8; 4000];
        hls_reader.read_exact(&mut bytes).unwrap();
        let samples = drain(&mut hls_reader, &hls);
        assert!(
            samples.is_empty(),
            "nothing beyond what the player produced"
        );
        let first: Vec<i16> = bytes[..8]
            .chunks_exact(2)
            .map(|b| i16::from_le_bytes([b[0], b[1]]))
            .collect();
        assert_eq!(first, [0, 0, 1, -1]);
        source.close();
    }
}
