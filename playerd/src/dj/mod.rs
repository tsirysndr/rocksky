//! The remote DJ engine: a second, independent player inside playerd that
//! Rocksky DJ consoles drive over WebRTC data channels. It never touches
//! the player protocol; its only contact with the relay is the `dj.*`
//! signalling carried on the open `action` namespace, and its only contact
//! with the regular player is the air bus they share: live broadcasting
//! carries the regular playback until a deck plays, and that deck's track
//! or the player's is what listeners see as the title.

pub mod broadcast;
pub mod decode;
pub mod download;
pub mod engine;
pub mod onair;
pub mod prefs;
pub mod protocol;
pub mod rtc;

pub use rocksky_dj_dsp::tempo;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{anyhow, bail, Context, Result};
use rocksky_sdk::{RemoteCustomCommand, RemotePlayer, RemoteQueueItem};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::mpsc;

use crate::air::Bus;
use crate::remote::Shared;
use crate::resolver::Resolver;
use engine::{Engine, EngineMsg};
use prefs::MixerPrefs;
use protocol::{
    BroadcastServer, BroadcastState, Command, DeckFrame, Event, TrackRef, PROTOCOL_VERSION,
};
use rocksky_dj_broadcast::profile::NowPlaying;
use rocksky_dj_broadcast::{Manager, Profile as BroadcastProfile};
use rocksky_icecast::Server as IcecastServer;
use rtc::{Inbound, Peer, Rtc, CTL};

const FRAME_INTERVAL: Duration = Duration::from_millis(33);
/// How often the title on air and the connection statuses are refreshed.
const AIR_INTERVAL: Duration = Duration::from_millis(300);
const PEAKS_SLICE: usize = 16 * 1024;
const RESOLVE_TIMEOUT: Duration = Duration::from_secs(15);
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
    /// The regular player, for the title on air while no deck plays.
    shared: Arc<Shared>,
    /// The air bus the mix takes over while a deck plays.
    bus: Bus,
    peers: Mutex<HashMap<String, Arc<Peer>>>,
    inbox_tx: mpsc::UnboundedSender<Inbound>,
    ice_tx: mpsc::UnboundedSender<(
        String,
        webrtc::ice_transport::ice_candidate::RTCIceCandidateInit,
    )>,
    resolver: tokio::sync::Mutex<Resolver>,
    downloader: download::Downloader,
    /// Peaks of the track on each deck, re-sent to consoles that join later.
    peaks: Mutex<[Option<(u32, Arc<Vec<u8>>)>; 2]>,
    /// Which console loaded each deck last, for routing load errors.
    loads: Mutex<[u64; 2]>,
    prefs_path: PathBuf,
    /// Raised on every mixer change; the persist loop coalesces them.
    dirty: tokio::sync::Notify,
    /// Live broadcasting, fed by the air bus for the daemon's whole life.
    broadcast: Mutex<Manager>,
    broadcast_path: PathBuf,
    /// Set by the connection threads when a status changes.
    broadcast_dirty: Arc<AtomicBool>,
    /// The built-in Icecast server and its config, when it runs.
    icecast: Option<(Arc<IcecastServer>, rocksky_icecast::Config)>,
    /// Listeners last published, so the state only changes when they do.
    listeners: AtomicU32,
}

impl DjService {
    /// Live broadcasting starts switched on when the built-in server runs
    /// and nothing was saved yet, so the regular playback is on the radio
    /// without a console ever connecting.
    pub fn start(
        config: &DjConfig,
        name: String,
        resolver: Resolver,
        shared: Arc<Shared>,
        bus: Bus,
        prefs_path: PathBuf,
        broadcast_path: PathBuf,
        icecast: Option<(Arc<IcecastServer>, rocksky_icecast::Config)>,
    ) -> Result<Arc<Self>> {
        let (inbox_tx, inbox_rx) = mpsc::unbounded_channel();
        let (ice_tx, ice_rx) = mpsc::unbounded_channel();
        let broadcast_dirty = Arc::new(AtomicBool::new(false));
        let (mut profiles, saved_on_air) = onair::load_profiles(&broadcast_path);
        if profiles.is_empty() {
            if let Some((_, config)) = &icecast {
                profiles.push(builtin_profile(config));
            }
        }
        let dirty = broadcast_dirty.clone();
        let mut manager = Manager::with_tap(
            profiles,
            bus.rate,
            Arc::new(move || dirty.store(true, Ordering::Relaxed)),
            bus.on_air.clone(),
        );
        if saved_on_air.unwrap_or(icecast.is_some()) {
            match manager.set_enabled(true) {
                Ok(()) => tracing::info!("live broadcasting on: the player is on air"),
                Err(error) => tracing::warn!(%error, "live broadcasting stays off"),
            }
        }
        let remote = shared.remote.clone();
        let service = Arc::new(DjService {
            name,
            rtc: Rtc::new(config.ice_servers.clone())?,
            engine: Mutex::new(None),
            shared,
            bus,
            peers: Mutex::new(HashMap::new()),
            inbox_tx,
            ice_tx,
            resolver: tokio::sync::Mutex::new(resolver),
            downloader: download::Downloader::new(MAX_TRACK_BYTES)?,
            peaks: Mutex::new([None, None]),
            loads: Mutex::new([0, 0]),
            prefs_path,
            dirty: tokio::sync::Notify::new(),
            broadcast: Mutex::new(manager),
            broadcast_path,
            broadcast_dirty,
            icecast,
            listeners: AtomicU32::new(0),
        });
        tokio::spawn(service.clone().inbox_loop(inbox_rx));
        tokio::spawn(service.clone().persist_loop());
        tokio::spawn(service.clone().frame_loop());
        tokio::spawn(service.clone().air_loop());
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
        let engine = Arc::new(Engine::start((self.bus.tap.clone(), self.bus.rate), prefs)?);
        tracing::info!(rate = engine.sample_rate, restored, "dj engine started");
        *slot = Some(engine.clone());
        drop(slot);
        self.refresh_broadcast();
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
                    if self.peers.lock().unwrap().remove(&peer).is_some() {
                        tracing::info!(session = %peer, "dj console left");
                    }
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
            Command::Broadcast { on } => {
                let result = {
                    let mut m = self.broadcast.lock().unwrap();
                    let result = m.set_enabled(on);
                    onair::save_profiles(&self.broadcast_path, m.profiles(), m.enabled());
                    result
                };
                if let Err(message) = result {
                    let _ = peer
                        .send(CTL, protocol::encode(&Event::Error { message }))
                        .await;
                }
                self.refresh_broadcast();
            }
            Command::BroadcastProfiles { profiles } => {
                {
                    let mut m = self.broadcast.lock().unwrap();
                    m.set_profiles(profiles);
                    onair::save_profiles(&self.broadcast_path, m.profiles(), m.enabled());
                }
                self.refresh_broadcast();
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

    /// Copies the broadcast overview into the published state, once there is
    /// an engine to publish it through.
    fn refresh_broadcast(&self) {
        let (overview, profiles) = {
            let m = self.broadcast.lock().unwrap();
            (m.overview(), m.profiles().to_vec())
        };
        let server = self.icecast.as_ref().map(|(server, _)| {
            let stats = server.stats();
            let listeners: usize = stats.iter().map(|m| m.listeners).sum();
            let mount = profiles
                .iter()
                .find(|p| p.enabled && is_local(&p.host_name()))
                .map(|p| p.mount_path())
                .filter(|m| !m.is_empty())
                .unwrap_or_else(|| "/live".into());
            BroadcastServer {
                url: server.listen_url(&mount),
                listeners: listeners as u32,
            }
        });
        if let Some(s) = &server {
            self.listeners.store(s.listeners, Ordering::Relaxed);
        }
        let engine = self.engine.lock().unwrap().clone();
        let Some(engine) = engine else { return };
        {
            let mut s = engine.state.lock().unwrap();
            s.mixer.broadcast = BroadcastState {
                enabled: overview.enabled,
                status: overview.status,
                connections: overview.connections,
                profiles,
                server,
            };
        }
        engine.telemetry.version.fetch_add(1, Ordering::Relaxed);
    }

    /// Keeps the connections' statuses published and the title on air
    /// current: the deck the crossfader favours while a deck plays, the
    /// regular player's track otherwise.
    async fn air_loop(self: Arc<Self>) {
        let mut ticker = tokio::time::interval(AIR_INTERVAL);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            ticker.tick().await;
            if self.broadcast_dirty.swap(false, Ordering::Relaxed) || self.listeners_changed() {
                self.refresh_broadcast();
            }
            if !self.broadcast.lock().unwrap().enabled() {
                continue;
            }
            let now = self.on_air_track().await;
            self.broadcast.lock().unwrap().set_now_playing(now);
        }
    }

    async fn on_air_track(&self) -> Option<NowPlaying> {
        let engine = self.engine.lock().unwrap().clone();
        if let Some(engine) = engine {
            let deck_playing = engine
                .telemetry
                .playing
                .iter()
                .any(|p| p.load(Ordering::Relaxed));
            if deck_playing {
                return onair::now_playing(&engine.snapshot());
            }
        }
        let shared = self.shared.clone();
        tokio::task::spawn_blocking(move || {
            onair::player_now_playing(crate::scrobble::current_track(&shared).as_ref())
        })
        .await
        .ok()
        .flatten()
    }

    /// Whether the built-in server's listener count moved since it was published.
    fn listeners_changed(&self) -> bool {
        let Some((server, _)) = &self.icecast else {
            return false;
        };
        let now: usize = server.stats().iter().map(|m| m.listeners).sum();
        now as u32 != self.listeners.load(Ordering::Relaxed)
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
        // The console already holds a stream URL it could play itself; that
        // is fetched first, and only a failure pays for minting our own URL
        // from the ids (an API round trip, bounded so a stalled request can
        // never pin the deck on "loading").
        let started = std::time::Instant::now();
        let mut fetched: Option<(String, Vec<u8>)> = None;
        let mut last_error = None;
        let mut tried: Vec<String> = Vec::new();
        if track.url.starts_with("http://") || track.url.starts_with("https://") {
            tried.push(track.url.clone());
            match self.downloader.fetch(&track.url).await {
                Ok(bytes) => fetched = Some((track.url.clone(), bytes)),
                Err(e) => {
                    tracing::warn!(error = %e, transient = e.transient, "dj source failed");
                    last_error = Some(e.error);
                }
            }
        }
        if fetched.is_none() && (!track.upload_id.is_empty() || !track.track_id.is_empty()) {
            let mut item = item;
            item.url.clear();
            let resolved = tokio::time::timeout(RESOLVE_TIMEOUT, async {
                self.resolver.lock().await.resolve(&item).await
            })
            .await;
            match resolved {
                Ok(Some(uri)) if !tried.contains(&uri) => match self.downloader.fetch(&uri).await {
                    Ok(bytes) => fetched = Some((uri, bytes)),
                    Err(e) => {
                        tracing::warn!(error = %e, transient = e.transient, "dj source failed");
                        last_error = Some(e.error);
                    }
                },
                Ok(_) => {}
                Err(_) => {
                    tracing::warn!(title = %track.title, "dj stream url resolution timed out");
                    last_error.get_or_insert_with(|| anyhow!("stream url resolution timed out"));
                }
            }
        }
        let (uri, bytes) =
            fetched.ok_or_else(|| last_error.unwrap_or_else(|| anyhow!("track not resolvable")))?;
        tracing::info!(
            title = %track.title,
            bytes = bytes.len(),
            fetch_ms = started.elapsed().as_millis() as u64,
            "dj track fetched"
        );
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
            // Peers are served concurrently and the tick waits for all of
            // them, so frames stay ordered per console while a slow console
            // only costs the others one bounded send.
            let mut sends = Vec::with_capacity(peers.len());
            for peer in peers {
                if peer.is_closed() {
                    continue;
                }
                let state = state.clone();
                let frame = frame.clone();
                sends.push(tokio::spawn(async move {
                    if let Some(state) = state {
                        peer.send(CTL, state).await;
                    }
                    peer.send_rt(frame).await;
                }));
            }
            for send in sends {
                let _ = send.await;
            }
            self.prune_peers().await;
        }
    }

    async fn prune_peers(&self) {
        let stale: Vec<Arc<Peer>> = {
            let mut peers = self.peers.lock().unwrap();
            let ids: Vec<String> = peers
                .iter()
                .filter(|(_, p)| p.is_closed())
                .map(|(id, _)| id.clone())
                .collect();
            ids.iter().filter_map(|id| peers.remove(id)).collect()
        };
        for peer in stale {
            tracing::info!(session = %peer.id, "dj console left");
            peer.close().await;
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

/// The source connection a fresh install starts with when the built-in
/// server runs: the console is on air with one click.
fn builtin_profile(config: &rocksky_icecast::Config) -> BroadcastProfile {
    BroadcastProfile {
        name: "This playerd".into(),
        enabled: true,
        host: "127.0.0.1".into(),
        port: config.port,
        mount: "/live".into(),
        login: "source".into(),
        password: config.source_password.clone(),
        stream_name: config.server_name.clone(),
        ..BroadcastProfile::default()
    }
}

fn is_local(host: &str) -> bool {
    let h = host.split(':').next().unwrap_or(host);
    matches!(h, "127.0.0.1" | "localhost" | "::1" | "[::1]")
}

fn deck_index(id: &str) -> Option<usize> {
    match id {
        "a" => Some(0),
        "b" => Some(1),
        _ => None,
    }
}

fn hint_for(uri: &str) -> Option<String> {
    let path = uri.split('?').next().unwrap_or(uri);
    std::path::Path::new(path)
        .extension()
        .map(|ext| ext.to_string_lossy().into_owned())
        .filter(|ext| !ext.is_empty())
}
