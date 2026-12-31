//! The wire format between a Rocksky DJ console and this engine. Binary
//! MessagePack over two WebRTC data channels: `ctl` (reliable, ordered) for
//! commands and state, `rt` (unreliable, unordered) for the continuous
//! controls and the telemetry frames, where only the latest value matters.
//!
//! Every message is a map with a `t` tag. Positions on the wire are seconds;
//! deck ids are "a" / "b"; bands are [high, mid, low] as on the console.

use rocksky_dj_broadcast::manager::{ConnectionReport, Overall};
use rocksky_dj_broadcast::Profile as BroadcastProfile;
use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 1;

/// A track the console asks a deck to load, resolved by the engine the same
/// way an `enqueue` descriptor is.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct TrackRef {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub url: String,
    #[serde(default, rename = "uploadId")]
    pub upload_id: String,
    #[serde(default, rename = "trackId")]
    pub track_id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub art: Option<String>,
    /// Seconds.
    #[serde(default)]
    pub duration: f64,
    #[serde(default)]
    pub key: Option<String>,
    #[serde(default)]
    pub bpm: Option<f32>,
}

/// Console → engine.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "t", rename_all = "snake_case")]
pub enum Command {
    Hello {
        v: u32,
    },
    Load {
        deck: String,
        track: TrackRef,
    },
    Unload {
        deck: String,
    },
    Play {
        deck: String,
    },
    Pause {
        deck: String,
    },
    Toggle {
        deck: String,
    },
    CuePress {
        deck: String,
    },
    CueRelease {
        deck: String,
    },
    Seek {
        deck: String,
        seconds: f64,
    },
    Pitch {
        deck: String,
        percent: f32,
    },
    Bend {
        deck: String,
        direction: i8,
    },
    Scrub {
        deck: String,
        rate: Option<f32>,
    },
    Backspin {
        deck: String,
    },
    Hotcue {
        deck: String,
        index: u8,
    },
    HotcueClear {
        deck: String,
        index: u8,
    },
    LoopToggle {
        deck: String,
    },
    LoopResize {
        deck: String,
        double: bool,
    },
    JumpCycle {
        deck: String,
    },
    BeatJump {
        deck: String,
        direction: i8,
    },
    DownbeatHere {
        deck: String,
    },
    Sync {
        deck: String,
        on: bool,
    },
    Keylock {
        deck: String,
        on: bool,
    },
    Fx {
        deck: String,
        kind: String,
        on: bool,
        amount: f32,
        param: f32,
        #[serde(default)]
        controls: Vec<f32>,
    },
    Headphones {
        deck: String,
        on: bool,
    },
    HeadphoneDevice {
        name: Option<String>,
    },
    MasterMode {
        mode: String,
        bpm: f32,
    },
    Eq {
        deck: String,
        band: u8,
        value: f32,
    },
    Kill {
        deck: String,
        band: u8,
        on: bool,
    },
    Gain {
        deck: String,
        value: f32,
    },
    Filter {
        deck: String,
        value: f32,
    },
    Fader {
        deck: String,
        value: f32,
    },
    Crossfader {
        value: f32,
    },
    Master {
        value: f32,
    },
    /// Replaces the live broadcasting source connections.
    BroadcastProfiles {
        profiles: Vec<BroadcastProfile>,
    },
    /// Live broadcasting on or off.
    Broadcast {
        on: bool,
    },
    /// Clock sync: echoed back with the engine's clock.
    Ping {
        sent: f64,
    },
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct LoopState {
    pub start: f64,
    pub end: f64,
    pub beats: f32,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct FxState {
    pub kind: String,
    pub on: bool,
    pub amount: f32,
    pub param: f32,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub controls: Vec<f32>,
}

impl Default for FxState {
    fn default() -> Self {
        FxState {
            kind: "echo".into(),
            on: false,
            amount: 0.5,
            param: 0.4,
            controls: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct DeckState {
    pub track: Option<TrackRef>,
    pub loading: bool,
    pub error: Option<String>,
    pub duration: f64,
    pub playing: bool,
    pub pitch: f32,
    pub bpm: Option<f32>,
    pub key: Option<String>,
    #[serde(rename = "beatOffset")]
    pub beat_offset: f32,
    pub sync: bool,
    pub keylock: bool,
    pub cue: f64,
    pub hotcues: Vec<Option<f64>>,
    #[serde(rename = "loop")]
    pub looping: Option<LoopState>,
    #[serde(rename = "loopBeats")]
    pub loop_beats: f32,
    #[serde(rename = "jumpBeats")]
    pub jump_beats: u8,
    pub gain: f32,
    pub eq: [f32; 3],
    pub kills: [bool; 3],
    pub filter: f32,
    pub fader: f32,
    pub fx: FxState,
    pub headphones: bool,
    /// Track gain in dB the engine applies from the file's tags.
    #[serde(rename = "replayGain")]
    pub replay_gain: Option<f32>,
}

impl Default for DeckState {
    fn default() -> Self {
        DeckState {
            track: None,
            loading: false,
            error: None,
            duration: 0.0,
            playing: false,
            pitch: 0.0,
            bpm: None,
            key: None,
            beat_offset: 0.0,
            sync: false,
            keylock: false,
            cue: 0.0,
            hotcues: vec![None; 8],
            looping: None,
            loop_beats: 4.0,
            jump_beats: 4,
            gain: 0.0,
            eq: [0.0; 3],
            kills: [false; 3],
            filter: 0.0,
            fader: 1.0,
            fx: FxState::default(),
            headphones: false,
            replay_gain: None,
        }
    }
}

/// The built-in Icecast server, when playerd runs one.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BroadcastServer {
    /// Where listeners tune in.
    pub url: String,
    pub listeners: u32,
}

/// Live broadcasting as the console shows it: the ON AIR state and the
/// source connections with their status.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BroadcastState {
    pub enabled: bool,
    pub status: Overall,
    pub connections: Vec<ConnectionReport>,
    pub profiles: Vec<BroadcastProfile>,
    #[serde(default)]
    pub server: Option<BroadcastServer>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct MixerState {
    pub crossfader: f32,
    pub master: f32,
    #[serde(rename = "masterBpm")]
    pub master_bpm: Option<f32>,
    #[serde(rename = "masterMode")]
    pub master_mode: String,
    #[serde(rename = "masterManualBpm")]
    pub master_manual_bpm: f32,
    #[serde(rename = "headphoneDevice")]
    pub headphone_device: Option<String>,
    #[serde(rename = "headphoneDevices")]
    pub headphone_devices: Vec<String>,
    #[serde(default)]
    pub broadcast: BroadcastState,
}

impl Default for MixerState {
    fn default() -> Self {
        MixerState {
            crossfader: 0.5,
            master: 1.0,
            master_bpm: None,
            master_mode: "auto".into(),
            master_manual_bpm: 128.0,
            headphone_device: None,
            headphone_devices: Vec::new(),
            broadcast: BroadcastState::default(),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct State {
    pub a: DeckState,
    pub b: DeckState,
    pub mixer: MixerState,
}

/// One deck's telemetry: enough to extrapolate the playhead and drive meters.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct DeckFrame {
    /// Seconds.
    pub pos: f64,
    pub playing: bool,
    /// Effective rate the playhead moves at (0 when paused).
    pub rate: f32,
    pub levels: [f32; 2],
}

/// Engine → console.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "t", rename_all = "snake_case")]
pub enum Event {
    Welcome {
        v: u32,
        name: String,
        #[serde(rename = "sampleRate")]
        sample_rate: u32,
    },
    State {
        state: State,
    },
    /// Waveform peaks for a deck, one byte per `PEAK_SAMPLES` frames of the
    /// track. Sent in slices so no single message exceeds the channel limit.
    Peaks {
        deck: String,
        #[serde(rename = "sampleRate")]
        sample_rate: u32,
        total: u32,
        offset: u32,
        #[serde(with = "serde_bytes")]
        bins: Vec<u8>,
    },
    /// Telemetry at 30 Hz on the `rt` channel.
    Frame {
        /// Engine clock, seconds.
        clock: f64,
        a: DeckFrame,
        b: DeckFrame,
        master: f32,
    },
    Pong {
        sent: f64,
        clock: f64,
    },
    Error {
        message: String,
    },
}

pub fn encode<T: Serialize>(msg: &T) -> Vec<u8> {
    rmp_serde::to_vec_named(msg).unwrap_or_default()
}

pub fn decode<'a, T: Deserialize<'a>>(bytes: &'a [u8]) -> Option<T> {
    rmp_serde::from_slice(bytes).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commands_round_trip_through_messagepack() {
        let cmd = Command::Eq {
            deck: "a".into(),
            band: 2,
            value: -0.5,
        };
        let bytes = encode(&cmd);
        assert_eq!(decode::<Command>(&bytes), Some(cmd));
        let event = Event::Peaks {
            deck: "b".into(),
            sample_rate: 44100,
            total: 3,
            offset: 0,
            bins: vec![1, 2, 3],
        };
        let bytes = encode(&event);
        assert_eq!(decode::<Event>(&bytes), Some(event));
    }

    #[test]
    fn tags_are_snake_case_strings_for_the_console() {
        let bytes = encode(&Command::CuePress { deck: "a".into() });
        let value: rmpv::Value = rmp_serde::from_slice(&bytes).unwrap();
        let map = value.as_map().unwrap();
        assert!(map
            .iter()
            .any(|(k, v)| k.as_str() == Some("t") && v.as_str() == Some("cue_press")));
    }
}
