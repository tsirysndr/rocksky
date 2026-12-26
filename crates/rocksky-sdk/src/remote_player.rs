//! Build a Rocksky-controllable player.
//!
//! [`RemotePlayer`] speaks the remote-control WebSocket protocol (see
//! `remote-ws/PROTOCOL.md`): it registers as a device, advertises what you're
//! playing (now-playing / status / queue), and surfaces the commands a
//! miniplayer sends (play / pause / next / previous / seek / enqueue / queue
//! actions). Heartbeat, reconnect, and the device-id handshake are handled for
//! you.
//!
//! **Poll model.** Incoming commands are delivered through [`RemotePlayer::next_command`]
//! rather than callbacks — the host drives a simple loop. This keeps the API
//! identical across every FFI binding (UniFFI, C-ABI, NIF), none of which need a
//! callback-into-foreign-code path.
//!
//! ```no_run
//! # use rocksky_sdk::remote_player::{RemotePlayer, RemotePlayerConfig, RemoteCommand, RemoteNowPlaying};
//! # async fn ex() {
//! let player = RemotePlayer::connect(RemotePlayerConfig::new("<token>", "My Player"));
//! player.set_now_playing(RemoteNowPlaying { title: "Song".into(), artist: "Artist".into(), is_playing: true, ..Default::default() });
//! while let Some(cmd) = player.next_command().await {
//!     match cmd {
//!         RemoteCommand::Play => { /* engine.play() */ }
//!         RemoteCommand::Pause => { /* engine.pause() */ }
//!         RemoteCommand::Seek { position_ms } => { let _ = position_ms; }
//!         _ => {}
//!     }
//! }
//! # }
//! ```
//!
//! Gated behind the `remote-player` feature.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::json;

use crate::remote_audio::{RemoteAudioSettings, RemoteRepeat};
use tokio::sync::{mpsc, watch, Mutex};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

/// Default remote-control WebSocket endpoint.
pub const DEFAULT_REMOTE_WS: &str = "wss://api.rocksky.app/ws";

const HEARTBEAT: Duration = Duration::from_secs(10);
const RECONNECT: Duration = Duration::from_secs(3);

/// Configuration for [`RemotePlayer::connect`].
#[derive(Clone, Debug)]
pub struct RemotePlayerConfig {
    /// Rocksky access token (a JWT — from `rocksky login` or an access token).
    pub token: String,
    /// Display name shown in the miniplayer device picker.
    pub name: String,
    /// WebSocket endpoint. Defaults to [`DEFAULT_REMOTE_WS`].
    pub url: String,
}

impl RemotePlayerConfig {
    /// Config with the default endpoint.
    pub fn new(token: impl Into<String>, name: impl Into<String>) -> Self {
        Self {
            token: token.into(),
            name: name.into(),
            url: DEFAULT_REMOTE_WS.to_string(),
        }
    }

    /// Override the endpoint (builder-style).
    pub fn url(mut self, url: impl Into<String>) -> Self {
        self.url = url.into();
        self
    }
}

/// Now-playing state a player advertises.
#[derive(Clone, Debug, Default)]
pub struct RemoteNowPlaying {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub album_art: String,
    /// Total track length, ms.
    pub duration_ms: u64,
    /// Current position, ms.
    pub elapsed_ms: u64,
    pub is_playing: bool,
    /// Audio codec / container of the playing file (e.g. "mp3", "flac"), when
    /// the player knows it. Shown as a format badge by controller UIs.
    pub codec: Option<String>,
    /// Audio sample rate in Hz (e.g. 44100), when the player knows it.
    pub sample_rate: Option<u32>,
    /// Source audio bitrate in kilobits per second.
    pub bitrate: Option<u32>,
    /// 256 normalized amplitude peaks (0..255), in track-time order.
    pub waveform: Option<Vec<u8>>,
    /// "pending", "ready", or "unavailable". Omitted by older players.
    pub waveform_status: Option<String>,
    /// Queue shuffle state. `None` from a player that has no shuffle, which is
    /// how a controller knows to hide the toggle rather than show it wrong.
    pub shuffle: Option<bool>,
    /// Queue repeat mode. `None` when the player has none.
    pub repeat: Option<RemoteRepeat>,
    /// Output volume 0.0..=1.0. `None` when the player has no volume control.
    pub volume: Option<f32>,
}

/// Transport state.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RemoteStatus {
    Playing,
    Paused,
    Stopped,
}

impl RemoteStatus {
    fn code(self) -> i32 {
        match self {
            RemoteStatus::Playing => 1,
            RemoteStatus::Paused => 2,
            RemoteStatus::Stopped => 0,
        }
    }
}

/// One queue entry. Provide `upload_id` (Rocksky uploads) or `track_id`
/// (Navidrome/Subsonic id) so the item can be streamed.
#[derive(Clone, Debug, Default)]
pub struct RemoteQueueItem {
    /// Direct external HTTP(S) audio, validated by the receiving player.
    pub url: String,
    pub upload_id: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub album_art: String,
    pub duration_ms: u64,
    pub song_uri: String,
    pub album_uri: String,
    pub track_number: i32,
}

/// A command from a controller for this player to execute.
#[derive(Clone, Debug)]
pub enum RemoteCommand {
    Play,
    Pause,
    Next,
    Previous,
    Seek {
        position_ms: u64,
    },
    QueueJump {
        index: u32,
    },
    QueueRemove {
        index: u32,
    },
    /// Move the track at `from` to position `to` (indices into the queue as
    /// last pushed; the entry lands exactly at `to`, as in `arrayMove`).
    QueueMove {
        from: u32,
        to: u32,
    },
    Enqueue {
        tracks: Vec<RemoteQueueItem>,
        /// "now" | "next" | "last".
        mode: String,
        shuffle: bool,
        start_index: u32,
    },
    /// Turn queue shuffle on or off.
    SetShuffle {
        enabled: bool,
    },
    /// Set the queue repeat mode.
    SetRepeat {
        mode: RemoteRepeat,
    },
    /// Set output volume, 0.0..=1.0.
    SetVolume {
        volume: f32,
    },
    /// Apply a partial audio-settings document. Sections the player's engine
    /// does not implement are simply not read — see [`RemoteAudioSettings`].
    SetAudioSettings(Box<RemoteAudioSettings>),
}

/// A command this SDK has no typed variant for, handed to the host verbatim.
/// Extensions ride on the relay's open `action` namespace (for instance the
/// `dj.*` signalling of the DJ engine) without the player protocol growing.
#[derive(Clone, Debug)]
pub struct RemoteCustomCommand {
    pub action: String,
    pub args: serde_json::Value,
}

// Outbound state pushes carried from the handle to the background task, which
// frames them with the (post-register) device_id + token before sending.
#[derive(Clone)]
enum OutMsg {
    CommandError(String),
    /// A device-originated frame for controllers, carried on the relay's
    /// `command_error` channel (the one frame type it broadcasts untouched).
    Signal(String, serde_json::Value),
    Track(RemoteNowPlaying, u64, u64),
    Status(i32),
    Queue(Vec<RemoteQueueItem>, u32),
}

/// A controllable player. Cheap to hold; the connection runs in a background
/// task on the current tokio runtime until this handle is dropped (or
/// [`disconnect`](RemotePlayer::disconnect) is called).
pub struct RemotePlayer {
    out: Arc<Outbox>,
    cmd_rx: Mutex<mpsc::UnboundedReceiver<RemoteCommand>>,
    custom_rx: Mutex<mpsc::UnboundedReceiver<RemoteCustomCommand>>,
    stop_tx: watch::Sender<bool>,
    device_id: std::sync::Arc<std::sync::Mutex<Option<String>>>,
}

impl RemotePlayer {
    /// Connect, register, and maintain the session (heartbeat + auto-reconnect)
    /// in a background task. Must be called from within a tokio runtime.
    pub fn connect(config: RemotePlayerConfig) -> Self {
        let out = Arc::new(Outbox::default());
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel();
        let (custom_tx, custom_rx) = mpsc::unbounded_channel();
        let (stop_tx, stop_rx) = watch::channel(false);
        let device_id = std::sync::Arc::new(std::sync::Mutex::new(None));

        tokio::spawn(background(
            config,
            out.clone(),
            cmd_tx,
            custom_tx,
            stop_rx,
            device_id.clone(),
        ));

        Self {
            out,
            cmd_rx: Mutex::new(cmd_rx),
            custom_rx: Mutex::new(custom_rx),
            stop_tx,
            device_id,
        }
    }

    /// The device id the server assigned at registration — `None` until the
    /// `registered` ack arrives (and again briefly after a reconnect). Useful
    /// for a client that both registers a player and lists devices, so it can
    /// recognize (e.g. hide) itself.
    pub fn device_id(&self) -> Option<String> {
        self.device_id.lock().unwrap().clone()
    }

    /// Await the next command from a controller. Returns `None` once the player
    /// is disconnected (handle dropped or [`disconnect`](Self::disconnect) called).
    pub async fn next_command(&self) -> Option<RemoteCommand> {
        self.cmd_rx.lock().await.recv().await
    }

    /// Await the next command the SDK has no typed variant for (an extension
    /// such as `dj.offer`). Returns `None` once disconnected.
    pub async fn next_custom(&self) -> Option<RemoteCustomCommand> {
        self.custom_rx.lock().await.recv().await
    }

    /// Send an extension frame to the account's controllers. Delivered only
    /// while registered; a frame queued while reconnecting is dropped, since
    /// signalling is time-bound.
    pub fn signal(&self, action: impl Into<String>, payload: serde_json::Value) {
        self.out.push(OutMsg::Signal(action.into(), payload));
    }

    /// Advertise the current track. Call on change and periodically (~every 1–4s)
    /// with a fresh `elapsed_ms` so controllers show smooth progress.
    pub fn set_now_playing(&self, np: RemoteNowPlaying) {
        let observed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        self.out
            .push(OutMsg::Track(np, 0, observed.as_millis() as u64));
    }

    /// Advertise transport state.
    pub fn set_status(&self, status: RemoteStatus) {
        self.out.push(OutMsg::Status(status.code()));
    }

    /// Advertise the playback queue + current index.
    pub fn command_error(&self, message: String) {
        self.out.push(OutMsg::CommandError(message));
    }

    pub fn set_queue(&self, items: Vec<RemoteQueueItem>, index: u32) {
        self.out.push(OutMsg::Queue(items, index));
    }

    /// Stop the connection and end [`next_command`](Self::next_command).
    pub fn disconnect(&self) {
        let _ = self.stop_tx.send(true);
    }
}

impl Drop for RemotePlayer {
    fn drop(&mut self) {
        let _ = self.stop_tx.send(true);
    }
}

// ── Background task ───────────────────────────────────────────────────────────

async fn background(
    config: RemotePlayerConfig,
    out: Arc<Outbox>,
    cmd_tx: mpsc::UnboundedSender<RemoteCommand>,
    custom_tx: mpsc::UnboundedSender<RemoteCustomCommand>,
    mut stop_rx: watch::Receiver<bool>,
    shared_device_id: std::sync::Arc<std::sync::Mutex<Option<String>>>,
) {
    loop {
        if *stop_rx.borrow() {
            return;
        }

        tokio::select! {
            _ = stop_rx.changed() => return,
            _ = session(&config, &out, &cmd_tx, &custom_tx, &shared_device_id) => {}
        }

        out.set_connected(false);
        *shared_device_id.lock().unwrap() = None;

        // Reconnect backoff (cancellable).
        tokio::select! {
            _ = stop_rx.changed() => return,
            _ = tokio::time::sleep(RECONNECT) => {}
        }
    }
}

#[derive(Default)]
struct Outbox {
    state: StdMutex<Pending>,
    ready: tokio::sync::Notify,
}

#[derive(Default)]
struct Pending {
    connected: bool,
    sequence: u64,
    epoch: u64,
    track: Option<Arc<OutMsg>>,
    status: Option<Arc<OutMsg>>,
    queue: Option<Arc<OutMsg>>,
    frames: VecDeque<(u64, Arc<OutMsg>)>,
}

impl Outbox {
    fn push(&self, mut msg: OutMsg) {
        let mut s = self.state.lock().unwrap();
        s.sequence += 1;
        let transition = match &mut msg {
            OutMsg::Track(t, seq, _) => {
                *seq = s.sequence;
                !matches!(s.track.as_deref(), Some(OutMsg::Track(prev, _, _))
                    if (prev.title.as_str(), prev.artist.as_str(), prev.album.as_str(), prev.is_playing)
                    == (t.title.as_str(), t.artist.as_str(), t.album.as_str(), t.is_playing))
            }
            OutMsg::Status(code) => {
                !matches!(s.status.as_deref(), Some(OutMsg::Status(prev)) if prev == code)
            }
            _ => true,
        };
        if transition {
            s.epoch += 1;
        }
        let epoch = s.epoch;
        let msg = Arc::new(msg);
        match msg.as_ref() {
            OutMsg::Track(..) => s.track = Some(msg.clone()),
            OutMsg::Status(_) => s.status = Some(msg.clone()),
            OutMsg::Queue(..) => s.queue = Some(msg.clone()),
            OutMsg::CommandError(_) | OutMsg::Signal(..) => {}
        }
        if s.connected || matches!(*msg, OutMsg::CommandError(_)) {
            if !transition {
                if let Some((_, slot)) = s
                    .frames
                    .iter_mut()
                    .rev()
                    .take_while(|(e, _)| *e == epoch)
                    .find(|(_, old)| {
                        std::mem::discriminant(old.as_ref()) == std::mem::discriminant(msg.as_ref())
                    })
                {
                    *slot = msg;
                    return;
                }
            }
            s.frames.push_back((epoch, msg));
            self.ready.notify_one();
        }
    }

    fn set_connected(&self, connected: bool) {
        let mut s = self.state.lock().unwrap();
        s.connected = connected;
        s.frames
            .retain(|(_, m)| matches!(m.as_ref(), OutMsg::CommandError(_)));
        if connected {
            let epoch = s.epoch;
            for msg in [s.track.clone(), s.status.clone(), s.queue.clone()]
                .into_iter()
                .flatten()
            {
                s.frames.push_back((epoch, msg));
            }
            self.ready.notify_one();
        }
    }

    async fn next(&self) -> Arc<OutMsg> {
        loop {
            if let Some((_, msg)) = self.state.lock().unwrap().frames.pop_front() {
                return msg;
            }
            self.ready.notified().await;
        }
    }
}

async fn session(
    config: &RemotePlayerConfig,
    out: &Outbox,
    cmd_tx: &mpsc::UnboundedSender<RemoteCommand>,
    custom_tx: &mpsc::UnboundedSender<RemoteCustomCommand>,
    shared_device_id: &std::sync::Mutex<Option<String>>,
) {
    let (ws, _) = match connect_async(&config.url).await {
        Ok(ok) => ok,
        Err(e) => {
            tracing::warn!(error = %e, "remote-player connect failed");
            return;
        }
    };
    tracing::info!(url = %config.url, "remote-player connected");
    let (mut write, mut read) = ws.split();

    // Register.
    let register = json!({ "type": "register", "clientName": config.name, "token": config.token });
    if write
        .send(Message::Text(register.to_string().into()))
        .await
        .is_err()
    {
        return;
    }

    let mut device_id = String::new();
    let mut heartbeat = tokio::time::interval(HEARTBEAT);
    heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    loop {
        tokio::select! {
            // Outbound state push from the host.
            msg = out.next(), if !device_id.is_empty() => {
                if send_out(&mut write, config, &device_id, &msg).await.is_err() {
                    return;
                }
            }

            // Inbound frame from the server.
            frame = read.next() => {
                match frame {
                    Some(Ok(Message::Text(text))) => {
                        match handle_frame(text.as_str(), cmd_tx, custom_tx) {
                            Frame::Registered(id) => {
                                device_id = id;
                                *shared_device_id.lock().unwrap() = Some(device_id.clone());
                                out.set_connected(true);
                            }
                            Frame::Other => {}
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => return,
                    Some(Err(e)) => {
                        tracing::warn!(error = %e, "remote-player read error");
                        return;
                    }
                    Some(Ok(_)) => {} // ping/pong/binary
                }
            }

            // Heartbeat.
            _ = heartbeat.tick() => {
                if write.send(Message::Text("ping".to_string().into())).await.is_err() {
                    return;
                }
            }
        }
    }
}

async fn send_out<S>(
    write: &mut S,
    config: &RemotePlayerConfig,
    device_id: &str,
    msg: &OutMsg,
) -> Result<(), ()>
where
    S: SinkExt<Message> + Unpin,
{
    let data = match msg {
        OutMsg::CommandError(message) => {
            json!({ "type": "command_error", "action": "enqueue", "message": message })
        }
        OutMsg::Signal(action, payload) => {
            json!({ "type": "command_error", "action": action, "message": "", "payload": payload })
        }
        OutMsg::Track(t, sequence, observed_at_ms) => {
            let mut data = json!({
                "type": "track",
                "title": t.title,
                "artist": t.artist,
                "album": t.album,
                "album_artist": if t.album_artist.is_empty() { &t.artist } else { &t.album_artist },
                "length": t.duration_ms,
                "elapsed": t.elapsed_ms,
                "sequence": sequence,
                "observed_at_ms": observed_at_ms,
                "duration_ms": t.duration_ms,
                "album_art": t.album_art,
                "is_playing": t.is_playing,
                "device_name": config.name,
            });
            if let Some(codec) = &t.codec {
                data["codec"] = json!(codec);
            }
            if let Some(sample_rate) = t.sample_rate {
                data["sample_rate"] = json!(sample_rate);
            }
            if let Some(bitrate) = t.bitrate {
                data["bitrate"] = json!(bitrate);
            }
            if let Some(peaks) = &t.waveform {
                if peaks.len() == 256 {
                    data["waveform"] = json!(peaks);
                }
            }
            if let Some(status) = &t.waveform_status {
                data["waveform_status"] = json!(status);
            }
            // Omitted, not defaulted: a controller must be able to tell "this
            // player has no shuffle" from "shuffle is off".
            if let Some(shuffle) = t.shuffle {
                data["shuffle"] = json!(shuffle);
            }
            if let Some(repeat) = t.repeat {
                data["repeat"] = json!(repeat.as_wire());
            }
            if let Some(volume) = t.volume {
                data["volume"] = json!(volume);
            }
            data
        }
        OutMsg::Status(s) => json!({ "type": "status", "status": s }),
        OutMsg::Queue(items, index) => json!({
            "type": "queue",
            "index": index,
            "queue": items.iter().map(queue_item_json).collect::<Vec<_>>(),
        }),
    };
    let frame = json!({
        "type": "message",
        "device_id": device_id,
        "token": config.token,
        "data": data,
    });
    write
        .send(Message::Text(frame.to_string().into()))
        .await
        .map_err(|_| ())
}

fn queue_item_json(t: &RemoteQueueItem) -> serde_json::Value {
    json!({
        "url": t.url,
        "uploadId": t.upload_id,
        "trackId": t.track_id,
        "title": t.title,
        "artist": t.artist,
        "album": t.album,
        "album_artist": t.album_artist,
        "album_art": t.album_art,
        "duration": t.duration_ms,
        "song_uri": t.song_uri,
        "album_uri": t.album_uri,
        "track_number": t.track_number,
    })
}

enum Frame {
    Registered(String),
    Other,
}

fn handle_frame(
    text: &str,
    cmd_tx: &mpsc::UnboundedSender<RemoteCommand>,
    custom_tx: &mpsc::UnboundedSender<RemoteCustomCommand>,
) -> Frame {
    if text == "pong" {
        return Frame::Other;
    }
    let Ok(msg) = serde_json::from_str::<Inbound>(text) else {
        return Frame::Other;
    };
    // Capture our device id ONLY from the registration reply — never from a
    // `device_registered` broadcast (which carries another device's id).
    if msg.status.as_deref() == Some("registered") {
        if let Some(id) = msg.device_id {
            return Frame::Registered(id);
        }
    }
    if msg.r#type.as_deref() == Some("command") {
        if let Some(cmd) = parse_command(&msg) {
            let _ = cmd_tx.send(cmd);
        } else if let Some(action) = msg.action.clone() {
            let _ = custom_tx.send(RemoteCustomCommand {
                action,
                args: msg.args.clone().unwrap_or(serde_json::Value::Null),
            });
        }
    }
    Frame::Other
}

fn parse_command(msg: &Inbound) -> Option<RemoteCommand> {
    let action = msg.action.as_deref()?;
    let args = msg.args.clone().unwrap_or(serde_json::Value::Null);
    Some(match action {
        "play" => RemoteCommand::Play,
        "pause" => RemoteCommand::Pause,
        "next" => RemoteCommand::Next,
        "previous" => RemoteCommand::Previous,
        "seek" => RemoteCommand::Seek {
            position_ms: args
                .get("position")
                .and_then(|v| v.as_u64())
                .or_else(|| args.as_u64())
                .unwrap_or(0),
        },
        "queue_jump" => RemoteCommand::QueueJump {
            index: args.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
        },
        "queue_remove" => RemoteCommand::QueueRemove {
            index: args.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
        },
        "queue_move" => RemoteCommand::QueueMove {
            from: args.get("from").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
            to: args.get("to").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
        },
        "enqueue" => {
            let tracks = args
                .get("tracks")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().map(descriptor_to_item).collect())
                .unwrap_or_default();
            RemoteCommand::Enqueue {
                tracks,
                mode: args
                    .get("mode")
                    .and_then(|v| v.as_str())
                    .unwrap_or("now")
                    .to_string(),
                shuffle: args
                    .get("shuffle")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                start_index: args.get("startIndex").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
            }
        }
        "shuffle" => RemoteCommand::SetShuffle {
            enabled: args
                .get("enabled")
                .and_then(|v| v.as_bool())
                .or_else(|| args.as_bool())
                .unwrap_or(false),
        },
        "repeat" => RemoteCommand::SetRepeat {
            mode: RemoteRepeat::from_wire(
                args.get("mode")
                    .and_then(|v| v.as_str())
                    .or_else(|| args.as_str())
                    .unwrap_or("off"),
            ),
        },
        "volume" => RemoteCommand::SetVolume {
            volume: args
                .get("volume")
                .and_then(|v| v.as_f64())
                .or_else(|| args.as_f64())
                .unwrap_or(1.0)
                .clamp(0.0, 1.0) as f32,
        },
        // A document that fails to parse, or carries only sections this build
        // has never heard of, is dropped rather than delivered empty — the host
        // should not be woken to apply nothing.
        "audio_settings" => {
            let settings: RemoteAudioSettings = serde_json::from_value(args).ok()?;
            if settings.is_empty() {
                return None;
            }
            RemoteCommand::SetAudioSettings(Box::new(settings))
        }
        _ => return None,
    })
}

fn descriptor_to_item(v: &serde_json::Value) -> RemoteQueueItem {
    let s = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    RemoteQueueItem {
        url: s("url"),
        upload_id: s("uploadId"),
        track_id: s("trackId"),
        title: s("title"),
        artist: s("artist"),
        album: s("album"),
        album_artist: s("album_artist"),
        album_art: s("album_art"),
        duration_ms: v.get("duration").and_then(|x| x.as_u64()).unwrap_or(0),
        song_uri: s("song_uri"),
        album_uri: s("album_uri"),
        track_number: v.get("track_number").and_then(|x| x.as_i64()).unwrap_or(0) as i32,
    }
}

#[derive(Deserialize)]
struct Inbound {
    #[serde(default)]
    r#type: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default, rename = "deviceId")]
    device_id: Option<String>,
    #[serde(default)]
    action: Option<String>,
    #[serde(default)]
    args: Option<serde_json::Value>,
}

#[cfg(test)]
mod audio_url_tests {
    use super::*;
    #[tokio::test]
    async fn reconnect_discards_old_positions_but_keeps_latest_state() {
        let out = Outbox::default();
        let track = |title: &str, elapsed_ms| {
            OutMsg::Track(
                RemoteNowPlaying {
                    title: title.into(),
                    elapsed_ms,
                    ..Default::default()
                },
                0,
                9000 + elapsed_ms,
            )
        };
        out.push(track("Old", 100));
        out.push(track("Current", 1));
        out.set_connected(true);
        for elapsed in 2..=100 {
            out.push(track("Current", elapsed));
        }
        assert_eq!(out.state.lock().unwrap().frames.len(), 1);
        assert!(
            matches!(out.next().await.as_ref(), OutMsg::Track(t, _, 9100) if t.title == "Current" && t.elapsed_ms == 100)
        );
        out.push(track("Next", 0));
        out.push(track("After", 0));
        assert_eq!(out.state.lock().unwrap().frames.len(), 2);
        out.set_connected(false);
        out.push(track("Latest", 10));
        out.set_connected(true);
        assert!(matches!(out.next().await.as_ref(), OutMsg::Track(t, _, _) if t.title == "Latest"));
        assert!(out.state.lock().unwrap().frames.is_empty());
    }

    #[tokio::test]
    async fn waveform_is_sent_with_current_track_and_cleared_on_next_track() {
        let (mut tx, mut rx) = futures::channel::mpsc::unbounded();
        let config = RemotePlayerConfig::new("test", "Player");
        let peaks = vec![128; 256];
        for track in [
            RemoteNowPlaying {
                title: "First".into(),
                waveform: Some(peaks.clone()),
                waveform_status: Some("ready".into()),
                ..Default::default()
            },
            RemoteNowPlaying {
                title: "Second".into(),
                waveform_status: Some("pending".into()),
                ..Default::default()
            },
        ] {
            send_out(&mut tx, &config, "device", &OutMsg::Track(track, 1, 1234))
                .await
                .unwrap();
        }
        let first: serde_json::Value =
            serde_json::from_str(rx.next().await.unwrap().to_text().unwrap()).unwrap();
        assert_eq!(first["data"]["waveform"], json!(peaks));
        assert_eq!(first["data"]["waveform_status"], "ready");
        assert!(first.to_string().len() < 2048);
        let next: serde_json::Value =
            serde_json::from_str(rx.next().await.unwrap().to_text().unwrap()).unwrap();
        assert_eq!(next["data"]["title"], "Second");
        assert!(next["data"].get("waveform").is_none());
        assert_eq!(next["data"]["waveform_status"], "pending");
    }

    #[test]
    fn direct_url_survives_queue_serialization() {
        let item = RemoteQueueItem {
            url: "http://192.0.2.1:8200/audio/42".into(),
            ..Default::default()
        };
        let wire = queue_item_json(&item);
        assert_eq!(descriptor_to_item(&wire).url, item.url);
        assert!(descriptor_to_item(&json!({"uploadId": "legacy"}))
            .url
            .is_empty());
    }
}
