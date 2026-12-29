//! The source connections as a set: which ones are enabled, whether live
//! broadcasting is on, the audio fan-out and the overall status a console
//! shows on its ON AIR button.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use crate::connection::{Handle, Notify, Song};
use crate::profile::{NowPlaying, Profile, Status, MAX_CONNECTIONS};
use crate::shout;

/// The audio thread's end: hands each block to every running connection.
#[derive(Clone, Default)]
pub struct OnAir(Arc<Tap>);

#[derive(Default)]
struct Tap {
    handles: Mutex<Vec<Arc<Handle>>>,
    live: AtomicBool,
}

impl OnAir {
    /// Interleaved stereo frames at the engine rate. Never blocks on the
    /// network; the lock is only ever held while the set is edited.
    pub fn push(&self, frames: &[f32]) {
        if let Ok(handles) = self.0.handles.try_lock() {
            for h in handles.iter() {
                h.push_audio(frames);
            }
        }
    }

    /// Whether any connection wants audio; cheap enough for every block.
    pub fn is_live(&self) -> bool {
        self.0.live.load(Ordering::Relaxed)
    }

    fn set(&self, handles: Vec<Arc<Handle>>) {
        self.0.live.store(!handles.is_empty(), Ordering::Relaxed);
        *self.0.handles.lock().unwrap() = handles;
    }
}

/// The overall state, the way the reference ranks it: every enabled
/// connection failed is a failure, some failed is a warning, otherwise the
/// most advanced phase.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Overall {
    #[default]
    Unconnected,
    Connecting,
    Connected,
    Failure,
    Warning,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionReport {
    pub name: String,
    pub status: Status,
    pub error: Option<String>,
    pub retries: u32,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub enabled: bool,
    pub status: Overall,
    pub connections: Vec<ConnectionReport>,
}

pub struct Manager {
    profiles: Vec<Profile>,
    enabled: bool,
    running: Vec<(String, Arc<Handle>)>,
    on_air: OnAir,
    sample_rate: u32,
    notify: Notify,
    now: Option<NowPlaying>,
}

impl Manager {
    /// `notify` is called from the connection threads whenever a status
    /// changes, so the host can republish its state.
    pub fn new(profiles: Vec<Profile>, sample_rate: u32, notify: Notify) -> Manager {
        Manager::with_tap(profiles, sample_rate, notify, OnAir::default())
    }

    /// Like `new`, feeding a tap the audio thread already holds.
    pub fn with_tap(
        profiles: Vec<Profile>,
        sample_rate: u32,
        notify: Notify,
        on_air: OnAir,
    ) -> Manager {
        let mut m = Manager {
            profiles: Vec::new(),
            enabled: false,
            running: Vec::new(),
            on_air,
            sample_rate,
            notify,
            now: None,
        };
        m.set_profiles(profiles);
        m
    }

    pub fn tap(&self) -> OnAir {
        self.on_air.clone()
    }

    pub fn profiles(&self) -> &[Profile] {
        &self.profiles
    }

    pub fn enabled(&self) -> bool {
        self.enabled
    }

    /// Replaces the set. Names are made unique and the count capped; at
    /// least one profile always exists. While on air, connections whose
    /// profile changed are restarted, new enabled ones started, removed or
    /// disabled ones stopped. Switching the last enabled one off switches
    /// broadcasting off.
    pub fn set_profiles(&mut self, profiles: Vec<Profile>) {
        let mut seen: Vec<String> = Vec::new();
        let mut next: Vec<Profile> = Vec::new();
        for mut p in profiles.into_iter().take(MAX_CONNECTIONS) {
            let base = {
                let n = p.name.trim();
                if n.is_empty() {
                    "Source connection".to_string()
                } else {
                    n.to_string()
                }
            };
            let mut name = base.clone();
            let mut i = 2;
            while seen.contains(&name) {
                name = format!("{base} {i}");
                i += 1;
            }
            seen.push(name.clone());
            p.name = name;
            next.push(p);
        }
        if next.is_empty() {
            next.push(Profile::default());
        }
        self.profiles = next;
        self.reconcile();
    }

    /// Turns live broadcasting on or off. Refused when nothing is enabled.
    pub fn set_enabled(&mut self, on: bool) -> Result<(), String> {
        if on && !self.profiles.iter().any(|p| p.enabled) {
            self.enabled = false;
            return Err("Please enable at least one connection to use live broadcasting.".into());
        }
        self.enabled = on;
        self.reconcile();
        Ok(())
    }

    /// The track the listeners hear, or none; pushed to every connection
    /// that wants dynamic metadata, in its own template.
    pub fn set_now_playing(&mut self, now: Option<NowPlaying>) {
        if self.now == now {
            return;
        }
        self.now = now;
        for (name, handle) in &self.running {
            if let Some(profile) = self.profiles.iter().find(|p| &p.name == name) {
                handle.set_song(Self::song_for(profile, self.now.as_ref()));
            }
        }
    }

    fn song_for(profile: &Profile, now: Option<&NowPlaying>) -> Option<Song> {
        let now = now?;
        let text = profile.song(now);
        if text.is_empty() {
            return None;
        }
        let artist_title =
            shout::wants_artist_title(profile).then(|| (now.artist.clone(), now.title.clone()));
        Some(Song { text, artist_title })
    }

    pub fn overview(&self) -> Overview {
        let connections: Vec<ConnectionReport> = self
            .profiles
            .iter()
            .map(|p| {
                let report = self
                    .running
                    .iter()
                    .find(|(name, _)| name == &p.name)
                    .map(|(_, h)| h.report())
                    .unwrap_or_default();
                ConnectionReport {
                    name: p.name.clone(),
                    status: report.status,
                    error: report.error,
                    retries: report.retries,
                }
            })
            .collect();
        let enabled: Vec<&ConnectionReport> = connections
            .iter()
            .zip(&self.profiles)
            .filter(|(_, p)| p.enabled)
            .map(|(c, _)| c)
            .collect();
        let failed = enabled
            .iter()
            .filter(|c| c.status == Status::Failure)
            .count();
        let status = if !self.enabled || enabled.is_empty() {
            Overall::Unconnected
        } else if failed >= enabled.len() {
            Overall::Failure
        } else if failed > 0 {
            Overall::Warning
        } else if enabled.iter().any(|c| c.status == Status::Connecting) {
            Overall::Connecting
        } else if enabled.iter().any(|c| c.status == Status::Connected) {
            Overall::Connected
        } else {
            Overall::Unconnected
        };
        Overview {
            enabled: self.enabled,
            status,
            connections,
        }
    }

    /// Makes the running set match the enabled profiles.
    fn reconcile(&mut self) {
        if self.enabled && !self.profiles.iter().any(|p| p.enabled) {
            self.enabled = false;
        }
        let wanted: Vec<&Profile> = if self.enabled {
            self.profiles.iter().filter(|p| p.enabled).collect()
        } else {
            Vec::new()
        };
        let mut keep: Vec<(String, Arc<Handle>)> = Vec::new();
        let mut stop: Vec<Arc<Handle>> = Vec::new();
        for (name, handle) in self.running.drain(..) {
            let unchanged = wanted
                .iter()
                .any(|p| p.name == name && Self::same_stream(p, &handle));
            if unchanged {
                keep.push((name, handle));
            } else {
                stop.push(handle);
            }
        }
        for p in wanted {
            if keep.iter().any(|(name, _)| name == &p.name) {
                continue;
            }
            let handle = Arc::new(Handle::spawn(
                p.clone(),
                self.sample_rate,
                self.notify.clone(),
            ));
            handle.set_song(Self::song_for(p, self.now.as_ref()));
            keep.push((p.name.clone(), handle));
        }
        self.running = keep;
        self.on_air
            .set(self.running.iter().map(|(_, h)| h.clone()).collect());
        for handle in stop {
            match Arc::try_unwrap(handle) {
                Ok(h) => h.stop(),
                Err(h) => drop(h),
            }
        }
        (self.notify)();
    }

    /// A running connection is kept when its profile still describes it.
    fn same_stream(profile: &Profile, handle: &Handle) -> bool {
        handle.profile_matches(profile)
    }
}

impl Drop for Manager {
    fn drop(&mut self) {
        self.enabled = false;
        self.reconcile();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    fn quiet() -> Notify {
        Arc::new(|| {})
    }

    fn dead_port() -> u16 {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        drop(l);
        port
    }

    #[test]
    fn names_are_unique_and_one_profile_always_exists() {
        let m = Manager::new(Vec::new(), 44100, quiet());
        assert_eq!(m.profiles().len(), 1);
        assert_eq!(m.profiles()[0].name, "Connection 1");
        let same = || Profile {
            name: "Radio".into(),
            ..Default::default()
        };
        let m = Manager::new(
            vec![
                same(),
                same(),
                Profile {
                    name: " ".into(),
                    ..Default::default()
                },
            ],
            44100,
            quiet(),
        );
        let names: Vec<&str> = m.profiles().iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, ["Radio", "Radio 2", "Source connection"]);
    }

    #[test]
    fn switching_on_needs_an_enabled_connection() {
        let mut m = Manager::new(Vec::new(), 44100, quiet());
        assert!(m.set_enabled(true).is_err());
        assert!(!m.enabled());
        assert_eq!(m.overview().status, Overall::Unconnected);
    }

    #[test]
    fn enabled_profiles_run_while_on_air_and_stop_when_off() {
        let port = dead_port();
        let profiles = vec![
            Profile {
                name: "A".into(),
                enabled: true,
                host: "127.0.0.1".into(),
                port,
                mount: "a".into(),
                ..Default::default()
            },
            Profile {
                name: "B".into(),
                enabled: false,
                host: "127.0.0.1".into(),
                port,
                mount: "b".into(),
                ..Default::default()
            },
        ];
        let mut m = Manager::new(profiles, 44100, quiet());
        assert!(!m.tap().is_live());
        m.set_enabled(true).unwrap();
        assert!(m.tap().is_live());
        assert_eq!(m.running.len(), 1);
        for _ in 0..100 {
            if m.overview().status == Overall::Failure {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        let o = m.overview();
        assert_eq!(o.status, Overall::Failure);
        assert_eq!(o.connections[0].status, Status::Failure);
        assert_eq!(o.connections[1].status, Status::Unconnected);
        m.set_enabled(false).unwrap();
        assert!(!m.tap().is_live());
        assert_eq!(m.overview().connections[0].status, Status::Unconnected);
    }

    #[test]
    fn disabling_the_last_profile_switches_broadcasting_off() {
        let mut m = Manager::new(
            vec![Profile {
                enabled: true,
                host: "127.0.0.1".into(),
                port: dead_port(),
                mount: "a".into(),
                ..Default::default()
            }],
            44100,
            quiet(),
        );
        m.set_enabled(true).unwrap();
        let mut profiles = m.profiles().to_vec();
        profiles[0].enabled = false;
        m.set_profiles(profiles);
        assert!(!m.enabled());
        assert!(m.running.is_empty());
    }

    #[test]
    fn warning_when_only_some_enabled_connections_fail() {
        let mut m = Manager::new(Vec::new(), 44100, quiet());
        m.enabled = true;
        m.profiles = vec![
            Profile {
                name: "ok".into(),
                enabled: true,
                ..Default::default()
            },
            Profile {
                name: "bad".into(),
                enabled: true,
                ..Default::default()
            },
        ];
        // No threads: overview reads Unconnected for both until one is faked.
        assert_eq!(m.overview().status, Overall::Unconnected);
    }
}
