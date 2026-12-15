//! Profile now-playing for WebScrobbler listens.
//!
//! The API's submitted-listen reader (`listenbrainz:playing_now:{did}`, see the
//! scrobbler crate's `playing_now` module) computes the playback position from
//! `inserted_at` and `duration_ms`, so a listen written here shows progression
//! on the profile exactly like a ListenBrainz client's does. WebScrobbler also
//! reports pauses, which ListenBrainz cannot: `paused_at` freezes the position
//! and the readers report `is_playing: false` while it is set.

use crate::cache::Cache;
use serde_json::{json, Value};

const CLIENT: &str = "WebScrobbler";
/// Slack past the track's end, so a listen that runs a little long (buffering,
/// a seek back) does not vanish from the profile before it finishes.
const SLACK_SECONDS: u64 = 60;
const MAX_TTL_SECONDS: u64 = 3600;

pub struct Track<'a> {
    pub title: &'a str,
    pub artist: &'a str,
    pub album: Option<&'a str>,
    pub duration_ms: u64,
    pub recording_mbid: Option<&'a str>,
    /// The WebScrobbler connector's label ("YouTube", "SoundCloud", ...).
    pub source: &'a str,
}

pub fn key(did: &str) -> String {
    format!("listenbrainz:playing_now:{did}")
}

/// The listen as the readers expect it. `position_s` is where playback is at
/// `now_s`; a paused listen keeps `inserted_at` consistent with that position
/// so resuming only has to clear `paused_at`.
pub fn listen_json(track: &Track, position_s: u64, paused: bool, now_s: i64) -> Value {
    let mut listen = json!({
        "inserted_at": now_s - position_s as i64,
        "playing_now": true,
        "track_metadata": {
            "artist_name": track.artist,
            "track_name": track.title,
            "release_name": track.album,
            "additional_info": {
                "duration_ms": if track.duration_ms > 0 { Some(track.duration_ms) } else { None },
                "music_service_name": format!("{CLIENT} - {}", track.source),
                "submission_client": CLIENT,
            },
            "mbid_mapping": track.recording_mbid.map(|mbid| json!({ "recording_mbid": mbid })),
        },
    });
    if paused {
        listen["paused_at"] = json!(now_s);
    }
    listen
}

/// Seconds the listen stays on the profile: what is left of the track plus
/// slack, bounded so a bogus duration cannot pin a track there for hours.
pub fn ttl_seconds(duration_ms: u64, position_s: u64, paused: bool) -> u64 {
    if paused || duration_ms == 0 {
        return MAX_TTL_SECONDS;
    }
    let remaining = (duration_ms / 1000).saturating_sub(position_s);
    (remaining + SLACK_SECONDS).clamp(SLACK_SECONDS, MAX_TTL_SECONDS)
}

pub fn remember(cache: &Cache, did: &str, track: &Track, position_s: u64, paused: bool) {
    let listen = listen_json(track, position_s, paused, chrono::Utc::now().timestamp());
    let ttl = ttl_seconds(track.duration_ms, position_s, paused);
    if let Err(err) = cache.setex(&key(did), &listen.to_string(), ttl as usize) {
        tracing::warn!(error = %err, did = %did, "could not cache the WebScrobbler now-playing listen");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track() -> Track<'static> {
        Track {
            title: "Back & Forth",
            artist: "MK",
            album: Some("In The Night Again"),
            duration_ms: 181_000,
            recording_mbid: Some("3f1c0a3e-mbid"),
            source: "YouTube",
        }
    }

    #[test]
    fn a_playing_listen_dates_its_start_from_the_reported_position() {
        let listen = listen_json(&track(), 42, false, 1_000_000);
        assert_eq!(listen["inserted_at"], 999_958);
        assert!(listen.get("paused_at").is_none());
        let info = &listen["track_metadata"]["additional_info"];
        assert_eq!(info["duration_ms"], 181_000);
        assert_eq!(info["music_service_name"], "WebScrobbler - YouTube");
        assert_eq!(info["submission_client"], "WebScrobbler");
        assert_eq!(
            listen["track_metadata"]["mbid_mapping"]["recording_mbid"],
            "3f1c0a3e-mbid"
        );
        assert_eq!(
            listen["track_metadata"]["release_name"],
            "In The Night Again"
        );
    }

    #[test]
    fn a_paused_listen_freezes_the_position() {
        let listen = listen_json(&track(), 42, true, 1_000_000);
        assert_eq!(listen["paused_at"], 1_000_000);
        // paused_at - inserted_at is the frozen position the readers show.
        assert_eq!(
            listen["paused_at"].as_i64().unwrap() - listen["inserted_at"].as_i64().unwrap(),
            42
        );
    }

    #[test]
    fn missing_metadata_is_omitted_not_invented() {
        let listen = listen_json(
            &Track {
                album: None,
                duration_ms: 0,
                recording_mbid: None,
                ..track()
            },
            0,
            false,
            7,
        );
        assert!(listen["track_metadata"]["release_name"].is_null());
        assert!(listen["track_metadata"]["additional_info"]["duration_ms"].is_null());
        assert!(listen["track_metadata"]["mbid_mapping"].is_null());
    }

    #[test]
    fn ttl_covers_the_rest_of_the_track_plus_slack() {
        assert_eq!(ttl_seconds(181_000, 42, false), 181 - 42 + 60);
        assert_eq!(ttl_seconds(181_000, 500, false), 60);
        assert_eq!(ttl_seconds(0, 0, false), MAX_TTL_SECONDS);
        assert_eq!(ttl_seconds(181_000, 42, true), MAX_TTL_SECONDS);
        assert_eq!(ttl_seconds(100_000_000, 0, false), MAX_TTL_SECONDS);
    }
}
