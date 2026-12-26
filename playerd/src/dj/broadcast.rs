//! Feeds the DJ mix into the live HLS tap. While a deck plays, the mix
//! takes the stream over from the regular player and holds it for a short
//! tail after the last deck stops, so echo and reverb ring out and a quick
//! cue tap does not flap the stream back and forth. The tap runs at the
//! HLS rate, which may differ from the engine's output rate.

use std::sync::Arc;

use rockbox_playback::tap::PcmTap;

const TAIL_SECONDS: f32 = 1.5;

pub struct Broadcast {
    tap: Arc<PcmTap>,
    /// Engine frames per tap frame.
    step: f64,
    frac: f64,
    last: [f32; 2],
    tail_frames: u32,
    tail_left: u32,
    held: bool,
}

impl Broadcast {
    pub fn new(tap: Arc<PcmTap>, tap_rate: u32, engine_rate: u32) -> Self {
        Broadcast {
            tap,
            step: engine_rate as f64 / tap_rate as f64,
            frac: 0.0,
            last: [0.0; 2],
            tail_frames: (TAIL_SECONDS * engine_rate as f32) as u32,
            tail_left: 0,
            held: false,
        }
    }

    #[cfg(test)]
    pub fn held(&self) -> bool {
        self.held
    }

    /// One engine frame. `active` says whether any deck is making sound.
    #[inline]
    pub fn push(&mut self, frame: [f32; 2], active: bool) {
        if active {
            self.tail_left = self.tail_frames;
        } else if self.tail_left > 0 {
            self.tail_left -= 1;
        }
        let live = active || self.tail_left > 0;
        if live != self.held {
            self.held = live;
            self.tap.set_priority(live);
            if live {
                self.frac = 0.0;
                self.last = frame;
            }
        }
        if !live {
            return;
        }
        // Linear resampling: emit a tap frame each time the engine clock
        // crosses a tap-frame boundary.
        self.frac += 1.0 / self.step;
        while self.frac >= 1.0 {
            self.frac -= 1.0;
            let t = 1.0 - (self.frac * self.step).min(1.0) as f32;
            let l = self.last[0] + (frame[0] - self.last[0]) * t;
            let r = self.last[1] + (frame[1] - self.last[1]) * t;
            if let Some(mut capture) = self.tap.capture_priority() {
                capture.push(to_i16(l), to_i16(r));
            }
        }
        self.last = frame;
    }
}

#[inline]
fn to_i16(v: f32) -> i16 {
    (v.clamp(-1.0, 1.0) * 32767.0).round() as i16
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    fn drain(reader: &mut rockbox_playback::tap::PcmTapReader, tap: &PcmTap) -> usize {
        tap.close();
        let mut bytes = Vec::new();
        let _ = reader.read_to_end(&mut bytes);
        bytes.len() / 4
    }

    #[test]
    fn takes_the_tap_over_while_a_deck_plays_and_resamples() {
        let (tap, mut reader) = PcmTap::new(100_000);
        let mut b = Broadcast::new(tap.clone(), 44100, 48000);
        for _ in 0..48000 {
            b.push([0.5, -0.5], true);
        }
        assert!(b.held());
        assert!(tap.capture().is_none(), "the regular player is gated out");
        assert!(tap.capture_priority().is_some());
        let frames = drain(&mut reader, &tap);
        assert!((frames as i64 - 44100).abs() <= 2, "{frames}");
    }

    #[test]
    fn releases_after_the_tail() {
        let (tap, _reader) = PcmTap::new(10_000);
        let mut b = Broadcast::new(tap.clone(), 48000, 48000);
        b.push([0.1, 0.1], true);
        assert!(b.held());
        for _ in 0..(1.5 * 48000.0) as u32 - 1 {
            b.push([0.0, 0.0], false);
        }
        assert!(b.held());
        b.push([0.0, 0.0], false);
        b.push([0.0, 0.0], false);
        assert!(!b.held());
        assert!(
            tap.capture().is_some(),
            "the regular player has the tap back"
        );
    }
}
