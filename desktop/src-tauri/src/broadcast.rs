//! Live broadcasting of the in-app DJ mix: the webview's master worklet
//! posts its output here in blocks, and the shared broadcast crate encodes
//! and streams it to the configured Icecast / Shoutcast connections. The
//! connections are saved beside the app's other settings; their state goes
//! back to the webview as `dj://broadcast` events.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use rocksky_dj_broadcast::manager::{ConnectionReport, Overall};
use rocksky_dj_broadcast::profile::NowPlaying;
use rocksky_dj_broadcast::{Manager, OnAir, Profile};
use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Emitter, Manager as _, State};

const FILE: &str = "dj-broadcast.json";
const EVENT: &str = "dj://broadcast";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BroadcastState {
    pub enabled: bool,
    pub status: Overall,
    pub connections: Vec<ConnectionReport>,
    pub profiles: Vec<Profile>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct File {
    profiles: Vec<Profile>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NowPlayingDto {
    id: String,
    artist: String,
    title: String,
    #[serde(default)]
    album: String,
    #[serde(default)]
    bpm: Option<f32>,
}

struct Inner {
    /// Created on the first enable, once the engine's sample rate is known.
    manager: Option<Manager>,
    sample_rate: u32,
    tap: OnAir,
    /// The connections while no manager holds them yet.
    profiles: Vec<Profile>,
    now: Option<NowPlaying>,
}

pub struct DjBroadcast {
    inner: Mutex<Inner>,
    path: PathBuf,
    app: AppHandle,
}

impl DjBroadcast {
    pub fn new(app: AppHandle, config_dir: PathBuf) -> Self {
        let path = config_dir.join(FILE);
        let profiles = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<File>(&s).ok())
            .map(|f| f.profiles)
            .unwrap_or_default();
        DjBroadcast {
            inner: Mutex::new(Inner {
                manager: None,
                sample_rate: 0,
                tap: OnAir::default(),
                profiles,
                now: None,
            }),
            path,
            app,
        }
    }

    fn snapshot(inner: &Inner) -> BroadcastState {
        match &inner.manager {
            Some(m) => {
                let o = m.overview();
                BroadcastState {
                    enabled: o.enabled,
                    status: o.status,
                    connections: o.connections,
                    profiles: m.profiles().to_vec(),
                }
            }
            None => BroadcastState {
                enabled: false,
                status: Overall::Unconnected,
                connections: inner
                    .profiles
                    .iter()
                    .map(|p| ConnectionReport {
                        name: p.name.clone(),
                        status: Default::default(),
                        error: None,
                        retries: 0,
                    })
                    .collect(),
                profiles: inner.profiles.clone(),
            },
        }
    }

    pub fn state(&self) -> BroadcastState {
        Self::snapshot(&self.inner.lock().unwrap())
    }

    fn save(&self, profiles: &[Profile]) {
        if let Some(dir) = self.path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let file = File {
            profiles: profiles.to_vec(),
        };
        if let Ok(json) = serde_json::to_string(&file) {
            if let Err(e) = std::fs::write(&self.path, json) {
                tracing::warn!("could not write dj broadcast settings: {e}");
            }
        }
    }

    /// The manager for the engine's current rate; a rate change restarts it.
    fn ensure_manager<'a>(&self, inner: &'a mut Inner, sample_rate: u32) -> &'a mut Manager {
        if inner.manager.is_some() && inner.sample_rate != sample_rate {
            if let Some(m) = inner.manager.take() {
                inner.profiles = m.profiles().to_vec();
            }
        }
        if inner.manager.is_none() {
            let app = self.app.clone();
            // Status changes arrive on the connection threads; the overview
            // is read on the runtime so the manager's lock is never taken here.
            let notify: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = app.state::<DjBroadcast>().state();
                    let _ = app.emit(EVENT, state);
                });
            });
            inner.tap = OnAir::default();
            inner.manager = Some(Manager::with_tap(
                std::mem::take(&mut inner.profiles),
                sample_rate,
                notify,
                inner.tap.clone(),
            ));
            inner.sample_rate = sample_rate;
            if let (Some(m), Some(now)) = (inner.manager.as_mut(), inner.now.clone()) {
                m.set_now_playing(Some(now));
            }
        }
        inner.manager.as_mut().expect("manager just created")
    }
}

#[tauri::command]
pub fn dj_broadcast_state(state: State<'_, DjBroadcast>) -> BroadcastState {
    state.state()
}

#[tauri::command]
pub fn dj_broadcast_set_profiles(
    state: State<'_, DjBroadcast>,
    profiles: Vec<Profile>,
) -> BroadcastState {
    let mut inner = state.inner.lock().unwrap();
    let saved: Vec<Profile> = match inner.manager.as_mut() {
        Some(m) => {
            m.set_profiles(profiles);
            m.profiles().to_vec()
        }
        None => {
            inner.profiles = profiles;
            inner.profiles.clone()
        }
    };
    state.save(&saved);
    DjBroadcast::snapshot(&inner)
}

#[tauri::command]
pub fn dj_broadcast_set_enabled(
    state: State<'_, DjBroadcast>,
    on: bool,
    sample_rate: u32,
) -> Result<BroadcastState, String> {
    let mut inner = state.inner.lock().unwrap();
    let rate = if sample_rate == 0 {
        44_100
    } else {
        sample_rate
    };
    let result = state.ensure_manager(&mut inner, rate).set_enabled(on);
    let snapshot = DjBroadcast::snapshot(&inner);
    result.map(|_| snapshot)
}

/// A block of interleaved stereo f32 frames from the master worklet.
#[tauri::command]
pub fn dj_broadcast_audio(
    state: State<'_, DjBroadcast>,
    request: Request<'_>,
) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw audio".into());
    };
    let tap = state.inner.lock().unwrap().tap.clone();
    if !tap.is_live() {
        return Ok(());
    }
    let frames: Vec<f32> = bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect();
    tap.push(&frames);
    Ok(())
}

#[tauri::command]
pub fn dj_broadcast_now_playing(state: State<'_, DjBroadcast>, now: Option<NowPlayingDto>) {
    let now = now.map(|n| NowPlaying {
        id: n.id,
        artist: n.artist,
        title: n.title,
        album: n.album,
        year: String::new(),
        genre: String::new(),
        bpm: n.bpm,
    });
    let mut inner = state.inner.lock().unwrap();
    inner.now = now.clone();
    if let Some(m) = inner.manager.as_mut() {
        m.set_now_playing(now);
    }
}
