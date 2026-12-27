//! The remote DJ engine: a second, independent player inside playerd that
//! Rocksky DJ consoles drive over WebRTC data channels. It never touches
//! the rockbox engine or the player protocol; its only contact with the
//! relay is the `dj.*` signalling carried on the open `action` namespace.

pub mod broadcast;
pub mod deck;
pub mod decode;
pub mod engine;
pub mod eq;
pub mod fx;
pub mod prefs;
pub mod protocol;
pub mod rtc;
pub mod tempo;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{anyhow, bail, Context, Result};
use rocksky_sdk::{RemoteCustomCommand, RemotePlayer, RemoteQueueItem};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::mpsc;

use crate::resolver::Resolver;
use engine::{Engine, EngineMsg};
use prefs::MixerPrefs;
use protocol::{Command, DeckFrame, Event, TrackRef, PROTOCOL_VERSION};
use rockbox_playback::tap::PcmTap;
use rtc::{Inbound, Peer, Rtc, CTL};

const FRAME_INTERVAL: Duration = Duration::from_millis(33);
const PEAKS_SLICE: usize = 16 * 1024;
const MAX_TRACK_BYTES: usize = 300 * 1024 * 1024;
const PERSIST_DEBOUNCE: Duration = Duration::from_secs(1);

#[derive(Clone, Debug, Deserialize)]
#[serde(default)]
pub struct DjConfig {
    pub enabled: bool,
    /// Loopback signalling endpoint for consoles on this machine; `0` disables it.
    pub bind: String,
    pub port: u16,
    pub ice_servers: Vec<String>,
}

impl Default for DjConfig {
    fn default() -> Self {
        DjConfig {
            enabled: true,
            bind: "127.0.0.1".into(),
            port: 18200,
            ice_servers: vec!["stun:stun.l.google.com:19302".into()],
        }
    }
}

pub struct DjService {
    name: String,
    rtc: Rtc,
    engine: Mutex<Option<Arc<Engine>>>,
    /// The live HLS tap and its rate, when broadcasting is on.
    hls: Option<(Arc<PcmTap>, u32)>,
    peers: Mutex<HashMap<String, Arc<Peer>>>,
    inbox_tx: mpsc::UnboundedSender<Inbound>,
    ice_tx: mpsc::UnboundedSender<(
        String,
        webrtc::ice_transport::ice_candidate::RTCIceCandidateInit,
    )>,
    resolver: tokio::sync::Mutex<Resolver>,
    http: reqwest::Client,
    /// Peaks of the track on each deck, re-sent to consoles that join later.
    peaks: Mutex<[Option<(u32, Arc<Vec<u8>>)>; 2]>,
    /// Which console loaded each deck last, for routing load errors.
    loads: Mutex<[u64; 2]>,
    prefs_path: PathBuf,
    /// Raised on every mixer change; the persist loop coalesces them.
    dirty: tokio::sync::Notify,
}

impl DjService {
    pub fn start(
        config: &DjConfig,
        name: String,
        resolver: Resolver,
        remote: Arc<RemotePlayer>,
        hls: Option<(Arc<PcmTap>, u32)>,
        prefs_path: PathBuf,
    ) -> Result<Arc<Self>> {
        let (inbox_tx, inbox_rx) = mpsc::unbounded_channel();
        let (ice_tx, ice_rx) = mpsc::unbounded_channel();
        let service = Arc::new(DjService {
            name,
            rtc: Rtc::new(config.ice_servers.clone())?,
            engine: Mutex::new(None),
            hls,
            peers: Mutex::new(HashMap::new()),
            inbox_tx,
            ice_tx,
            resolver: tokio::sync::Mutex::new(resolver),
            http: reqwest::Client::new(),
            peaks: Mutex::new([None, None]),
            loads: Mutex::new([0, 0]),
            prefs_path,
            dirty: tokio::sync::Notify::new(),
        });
        tokio::spawn(service.clone().inbox_loop(inbox_rx));
        tokio::spawn(service.clone().persist_loop());
        tokio::spawn(service.clone().frame_loop());
        tokio::spawn(Self::ice_loop(ice_rx, remote.clone()));
        tokio::spawn(service.clone().signal_loop(remote));
        if config.port != 0 {
            tokio::spawn(
                service
                    .clone()
                    .http_signalling(config.bind.clone(), config.port),
            );
        }
        Ok(service)
    }

    fn engine(&self) -> Result<Arc<Engine>> {
        let mut slot = self.engine.lock().unwrap();
        if let Some(e) = slot.as_ref() {
            return Ok(e.clone());
        }
        let prefs = MixerPrefs::load(&self.prefs_path);
        let restored = prefs.is_some();
        let engine = Arc::new(Engine::start(self.hls.clone(), prefs)?);
        tracing::info!(
            rate = engine.sample_rate,
            broadcast = self.hls.is_some(),
            restored,
            "dj engine started"
        );
        *slot = Some(engine.clone());
        Ok(engine)
    }

    // ── Signalling ────────────────────────────────────────────────────────

    /// Relay signalling: `dj.offer`, `dj.ice` and `dj.close` from a console,
    /// answered with `dj.signal` frames carrying the same `session`.
    async fn signal_loop(self: Arc<Self>, remote: Arc<RemotePlayer>) {
        while let Some(RemoteCustomCommand { action, args }) = remote.next_custom().await {
            let session = args
                .get("session")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            if session.is_empty() {
                continue;
            }
            match action.as_str() {
                "dj.offer" => {
                    let sdp = args
                        .get("sdp")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string();
                    match self.accept(session.clone(), sdp, true).await {
                        Ok(answer) => remote.signal(
                            "dj.signal",
                            json!({ "session": session, "kind": "answer", "sdp": answer }),
                        ),
                        Err(e) => {
                            tracing::warn!(error = %e, "dj offer rejected");
                            remote.signal(
                                "dj.signal",
                                json!({ "session": session, "kind": "error", "message": e.to_string() }),
                            )
                        }
                    }
                }
                "dj.ice" => {
                    let peer = self.peers.lock().unwrap().get(&session).cloned();
                    if let (Some(peer), Some(candidate)) = (peer, args.get("candidate")) {
                        if let Ok(init) = serde_json::from_value(candidate.clone()) {
                            if let Err(e) = peer.add_ice(init).await {
                                tracing::debug!(error = %e, "ice candidate rejected");
                            }
                        }
                    }
                }
                "dj.close" => self.drop_peer(&session).await,
                _ => {}
            }
        }
    }

    async fn ice_loop(
        mut rx: mpsc::UnboundedReceiver<(
            String,
            webrtc::ice_transport::ice_candidate::RTCIceCandidateInit,
        )>,
        remote: Arc<RemotePlayer>,
    ) {
        while let Some((session, init)) = rx.recv().await {
            if let Ok(candidate) = serde_json::to_value(&init) {
                remote.signal(
                    "dj.signal",
                    json!({ "session": session, "kind": "ice", "candidate": candidate }),
                );
            }
        }
    }

    /// `POST /dj/offer {session, sdp}` → `{sdp}` with every candidate inlined,
    /// for consoles on this machine (the desktop app, development).
    async fn http_signalling(self: Arc<Self>, bind: String, port: u16) {
        use axum::{extract::State, routing::post, Json, Router};
        #[derive(Deserialize)]
        struct Offer {
            session: String,
            sdp: String,
        }
        async fn offer(
            State(service): State<Arc<DjService>>,
            Json(body): Json<Offer>,
        ) -> Result<Json<Value>, (axum::http::StatusCode, String)> {
            service
                .accept(body.session, body.sdp, false)
                .await
                .map(|sdp| Json(json!({ "sdp": sdp })))
                .map_err(|e| (axum::http::StatusCode::BAD_REQUEST, e.to_string()))
        }
        async fn info(State(service): State<Arc<DjService>>) -> Json<Value> {
            Json(json!({ "name": service.name, "protocol": PROTOCOL_VERSION }))
        }
        let cors = tower_http::cors::CorsLayer::permissive();
        let app = Router::new()
            .route("/dj/offer", post(offer))
            .route("/dj", axum::routing::get(info))
            .layer(cors)
            .with_state(self);
        match tokio::net::TcpListener::bind((bind.as_str(), port)).await {
            Ok(listener) => {
                tracing::info!("dj signalling on http://{bind}:{port}/dj/offer");
                if let Err(e) = axum::serve(listener, app).await {
                    tracing::warn!(error = %e, "dj signalling server stopped");
                }
            }
            Err(e) => tracing::warn!(error = %e, "dj signalling bind failed"),
        }
    }

    async fn accept(&self, session: String, sdp: String, trickle: bool) -> Result<String> {
        if sdp.is_empty() {
            bail!("missing sdp");
        }
        self.engine()?;
        self.drop_peer(&session).await;
        let ice = trickle.then(|| self.ice_tx.clone());
        let (peer, answer) = self
            .rtc
            .answer(session.clone(), sdp, self.inbox_tx.clone(), ice)
            .await?;
        self.peers.lock().unwrap().insert(session, peer);
        Ok(answer)
    }

    async fn drop_peer(&self, session: &str) {
        let peer = self.peers.lock().unwrap().remove(session);
        if let Some(peer) = peer {
            peer.close().await;
        }
    }

    // ── Console messages ──────────────────────────────────────────────────

    async fn inbox_loop(self: Arc<Self>, mut rx: mpsc::UnboundedReceiver<Inbound>) {
        while let Some(msg) = rx.recv().await {
            match msg {
                Inbound::Opened { peer, label } => {
                    if label == CTL {
                        tracing::info!(session = %peer, "dj console connected");
                    }
                }
                Inbound::Closed { peer } => {
                    tracing::info!(session = %peer, "dj console left");
                    self.peers.lock().unwrap().remove(&peer);
                }
                Inbound::Message { peer, label, data } => {
                    let Some(cmd) = protocol::decode::<Command>(&data) else {
                        continue;
                    };
                    let target = self.peers.lock().unwrap().get(&peer).cloned();
                    let Some(target) = target else { continue };
                    self.handle(target, &label, cmd).await;
                }
            }
        }
    }

    async fn handle(self: &Arc<Self>, peer: Arc<Peer>, label: &str, cmd: Command) {
        let Ok(engine) = self.engine() else {
            let _ = peer
                .send(
                    CTL,
                    protocol::encode(&Event::Error {
                        message: "no audio output".into(),
                    }),
                )
                .await;
            return;
        };
        let mixer_change = matches!(
            cmd,
            Command::Eq { .. }
                | Command::Kill { .. }
                | Command::Gain { .. }
                | Command::Filter { .. }
                | Command::Fader { .. }
                | Command::Crossfader { .. }
                | Command::Master { .. }
        );
        match cmd {
            Command::Hello { v } => {
                if v != PROTOCOL_VERSION {
                    tracing::warn!(console = v, ours = PROTOCOL_VERSION, "dj protocol mismatch");
                }
                let _ = peer
                    .send(
                        CTL,
                        protocol::encode(&Event::Welcome {
                            v: PROTOCOL_VERSION,
                            name: self.name.clone(),
                            sample_rate: engine.sample_rate,
                        }),
                    )
                    .await;
                let _ = peer
                    .send(
                        CTL,
                        protocol::encode(&Event::State {
                            state: engine.snapshot(),
                        }),
                    )
                    .await;
                let peaks = self.peaks.lock().unwrap().clone();
                for (i, p) in peaks.iter().enumerate() {
                    if let Some((rate, bins)) = p {
                        send_peaks(&peer, i, *rate, bins).await;
                    }
                }
            }
            Command::Ping { sent } => {
                let clock = engine
                    .telemetry
                    .clock
                    .load(std::sync::atomic::Ordering::Relaxed) as f64
                    / engine.sample_rate as f64;
                let _ = peer
                    .send(label, protocol::encode(&Event::Pong { sent, clock }))
                    .await;
            }
            Command::Load { deck, track } => {
                let Some(i) = deck_index(&deck) else { return };
                let service = self.clone();
                engine.send(EngineMsg::LoadStarted {
                    deck: i,
                    track: track.clone(),
                });
                let generation = {
                    let mut l = self.loads.lock().unwrap();
                    l[i] += 1;
                    l[i]
                };
                self.peaks.lock().unwrap()[i] = None;
                tokio::spawn(async move {
                    match service.load(&track).await {
                        Ok((pcm, bpm, offset, peaks)) => {
                            if service.loads.lock().unwrap()[i] != generation {
                                return;
                            }
                            let rate = pcm.sample_rate;
                            let peaks = Arc::new(peaks);
                            service.peaks.lock().unwrap()[i] = Some((rate, peaks.clone()));
                            engine.send(EngineMsg::Loaded {
                                deck: i,
                                pcm,
                                bpm,
                                beat_offset: offset,
                            });
                            let peers: Vec<Arc<Peer>> =
                                service.peers.lock().unwrap().values().cloned().collect();
                            for p in peers {
                                send_peaks(&p, i, rate, &peaks).await;
                            }
                        }
                        Err(e) => {
                            tracing::warn!(error = %e, title = %track.title, "dj load failed");
                            if service.loads.lock().unwrap()[i] == generation {
                                engine.send(EngineMsg::LoadFailed {
                                    deck: i,
                                    error: e.to_string(),
                                });
                            }
                        }
                    }
                });
            }
            Command::Unload { deck } => {
                if let Some(i) = deck_index(&deck) {
                    self.loads.lock().unwrap()[i] += 1;
                    self.peaks.lock().unwrap()[i] = None;
                    engine.send(EngineMsg::LoadStarted {
                        deck: i,
                        track: TrackRef::default(),
                    });
                    engine.send(EngineMsg::LoadFailed {
                        deck: i,
                        error: String::new(),
                    });
                    engine.send(EngineMsg::Command(Command::Unload { deck }));
                }
            }
            Command::HeadphoneDevice { name } => {
                let engine = engine.clone();
                let peer = peer.clone();
                tokio::task::spawn_blocking(move || {
                    if let Err(e) = engine.set_headphone_device(name) {
                        tracing::warn!(error = %e, "dj headphone output");
                        let msg = protocol::encode(&Event::Error {
                            message: format!("Headphones: {e}"),
                        });
                        tokio::runtime::Handle::current()
                            .block_on(async move { peer.send(CTL, msg).await });
                    }
                });
            }
            other => engine.send(EngineMsg::Command(other)),
        }
        if mixer_change {
            self.dirty.notify_one();
        }
    }

    /// Writes the mixer settings a second after the last change, so a knob
    /// sweep costs one write rather than hundreds.
    async fn persist_loop(self: Arc<Self>) {
        loop {
            self.dirty.notified().await;
            tokio::time::sleep(PERSIST_DEBOUNCE).await;
            let engine = self.engine.lock().unwrap().clone();
            if let Some(engine) = engine {
                MixerPrefs::from_state(&engine.snapshot()).save(&self.prefs_path);
            }
        }
    }

    /// Fetches, decodes and analyses a track off the async runtime.
    async fn load(
        &self,
        track: &TrackRef,
    ) -> Result<(Arc<decode::Pcm>, Option<f32>, f32, Vec<u8>)> {
        let item = RemoteQueueItem {
            url: track.url.clone(),
            upload_id: track.upload_id.clone(),
            track_id: track.track_id.clone(),
            title: track.title.clone(),
            artist: track.artist.clone(),
            album: track.album.clone(),
            ..Default::default()
        };
        // The console already holds a stream URL it could play itself; use it
        // first and fall back to minting our own from the ids.
        let mut sources: Vec<String> = Vec::new();
        if track.url.starts_with("http://") || track.url.starts_with("https://") {
            sources.push(track.url.clone());
        }
        if !track.upload_id.is_empty() || !track.track_id.is_empty() {
            let mut item = item;
            item.url.clear();
            if let Some(uri) = self.resolver.lock().await.resolve(&item).await {
                if !sources.contains(&uri) {
                    sources.push(uri);
                }
            }
        }
        if sources.is_empty() {
            bail!("track not resolvable");
        }
        let mut fetched: Option<(String, Vec<u8>)> = None;
        let mut last_error = None;
        for uri in sources {
            match fetch(&self.http, &uri).await {
                Ok(bytes) => {
                    fetched = Some((uri, bytes));
                    break;
                }
                Err(e) => last_error = Some(e),
            }
        }
        let (uri, bytes) =
            fetched.ok_or_else(|| last_error.unwrap_or_else(|| anyhow!("no source")))?;
        let hint = hint_for(&uri);
        let known_bpm = track.bpm.filter(|b| *b > 0.0);
        tokio::task::spawn_blocking(move || {
            let pcm = decode::decode(bytes, hint.as_deref())?;
            let peaks = tempo::peaks(&pcm);
            let (bpm, offset) = match known_bpm {
                Some(b) => (Some(b), tempo::beat_offset(&pcm, b)),
                None => match tempo::analyze_tempo(&pcm) {
                    Some(t) => (Some(t.bpm), t.offset),
                    None => (None, 0.0),
                },
            };
            Ok((Arc::new(pcm), bpm, offset, peaks))
        })
        .await
        .context("decode task")?
    }

    // ── Telemetry ─────────────────────────────────────────────────────────

    async fn frame_loop(self: Arc<Self>) {
        let mut ticker = tokio::time::interval(FRAME_INTERVAL);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut last_version = 0u64;
        loop {
            ticker.tick().await;
            let engine = self.engine.lock().unwrap().clone();
            let Some(engine) = engine else { continue };
            let peers: Vec<Arc<Peer>> = self.peers.lock().unwrap().values().cloned().collect();
            if peers.is_empty() {
                continue;
            }
            let t = &engine.telemetry;
            let version = t.version.load(std::sync::atomic::Ordering::Relaxed);
            let state = (version != last_version).then(|| {
                last_version = version;
                protocol::encode(&Event::State {
                    state: engine.snapshot(),
                })
            });
            let deck = |i: usize| DeckFrame {
                pos: t.position(i),
                playing: t.playing[i].load(std::sync::atomic::Ordering::Relaxed),
                rate: t.rate(i),
                levels: [t.level(i * 2), t.level(i * 2 + 1)],
            };
            let frame = protocol::encode(&Event::Frame {
                clock: t.clock.load(std::sync::atomic::Ordering::Relaxed) as f64
                    / engine.sample_rate as f64,
                a: deck(0),
                b: deck(1),
                master: t.level(4),
            });
            for peer in peers {
                if peer.is_closed() {
                    continue;
                }
                if let Some(state) = &state {
                    peer.send(CTL, state.clone()).await;
                }
                peer.send_rt(frame.clone()).await;
            }
        }
    }
}

async fn send_peaks(peer: &Peer, deck: usize, rate: u32, bins: &[u8]) {
    let name = if deck == 0 { "a" } else { "b" };
    let total = bins.len() as u32;
    let mut offset = 0usize;
    while offset < bins.len() || (bins.is_empty() && offset == 0) {
        let end = (offset + PEAKS_SLICE).min(bins.len());
        let event = Event::Peaks {
            deck: name.into(),
            sample_rate: rate,
            total,
            offset: offset as u32,
            bins: bins[offset..end].to_vec(),
        };
        if !peer.send(CTL, protocol::encode(&event)).await {
            return;
        }
        if bins.is_empty() {
            break;
        }
        offset = end;
    }
}

fn deck_index(id: &str) -> Option<usize> {
    match id {
        "a" => Some(0),
        "b" => Some(1),
        _ => None,
    }
}

async fn fetch(http: &reqwest::Client, uri: &str) -> Result<Vec<u8>> {
    if let Some(path) = uri.strip_prefix("file://") {
        return std::fs::read(path).with_context(|| format!("reading {path}"));
    }
    if !(uri.starts_with("http://") || uri.starts_with("https://")) {
        return std::fs::read(uri).with_context(|| format!("reading {uri}"));
    }
    let response = http
        .get(uri)
        .send()
        .await
        .with_context(|| format!("fetching {uri}"))?;
    if !response.status().is_success() {
        bail!("fetching audio: HTTP {}", response.status());
    }
    if response.content_length().unwrap_or(0) as usize > MAX_TRACK_BYTES {
        bail!("track too large");
    }
    let bytes = response.bytes().await.context("reading audio body")?;
    if bytes.len() > MAX_TRACK_BYTES {
        bail!("track too large");
    }
    Ok(bytes.to_vec())
}

fn hint_for(uri: &str) -> Option<String> {
    let path = uri.split('?').next().unwrap_or(uri);
    std::path::Path::new(path)
        .extension()
        .map(|ext| ext.to_string_lossy().into_owned())
        .filter(|ext| !ext.is_empty())
}
