//! Live broadcasting glue: the source connections and the ON AIR switch
//! saved beside the mixer settings, and which track the listeners are
//! hearing, from the decks or from the regular player.

use std::path::Path;

use rocksky_dj_broadcast::profile::NowPlaying;
use rocksky_dj_broadcast::Profile;
use rocksky_dj_dsp::mixer::crossfader_gains;
use serde::{Deserialize, Serialize};

use super::protocol::{DeckState, State};
use crate::scrobble::Current;

#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct File {
    profiles: Vec<Profile>,
    /// Absent in files written before the switch was saved.
    on_air: Option<bool>,
}

/// The saved connections and, when it was ever saved, the ON AIR switch.
pub fn load_profiles(path: &Path) -> (Vec<Profile>, Option<bool>) {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<File>(&s).ok())
        .map(|f| (f.profiles, f.on_air))
        .unwrap_or_default()
}

/// Best-effort: losing this costs the DJ their server settings, never audio.
pub fn save_profiles(path: &Path, profiles: &[Profile], on_air: bool) {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let file = File {
        profiles: profiles.to_vec(),
        on_air: Some(on_air),
    };
    match serde_json::to_string(&file) {
        Ok(json) => {
            if let Err(e) = std::fs::write(path, json) {
                tracing::warn!("could not write dj broadcast settings: {e}");
            }
        }
        Err(e) => tracing::warn!("could not encode dj broadcast settings: {e}"),
    }
}

/// The track on air: of the playing decks with the fader up, the one the
/// crossfader favours most. None while nothing plays.
pub fn now_playing(state: &State) -> Option<NowPlaying> {
    let gains = crossfader_gains(state.mixer.crossfader);
    let score = |d: &DeckState, i: usize| -> Option<f32> {
        let track = d.track.as_ref()?;
        if !d.playing || d.fader <= 0.0 || track.title.is_empty() && track.artist.is_empty() {
            return None;
        }
        Some(d.fader * gains[i])
    };
    let a = score(&state.a, 0);
    let b = score(&state.b, 1);
    let deck = match (a, b) {
        (Some(x), Some(y)) if y > x => &state.b,
        (Some(_), _) => &state.a,
        (None, Some(_)) => &state.b,
        (None, None) => return None,
    };
    let track = deck.track.as_ref()?;
    Some(NowPlaying {
        id: if track.id.is_empty() {
            format!("{}\u{1f}{}", track.artist, track.title)
        } else {
            track.id.clone()
        },
        artist: track.artist.clone(),
        title: track.title.clone(),
        album: track.album.clone(),
        year: String::new(),
        genre: String::new(),
        bpm: deck.bpm.or(track.bpm),
    })
}

/// The regular player's track while it plays; nothing while it is paused,
/// stopped or untitled.
pub fn player_now_playing(current: Option<&Current>) -> Option<NowPlaying> {
    let c = current.filter(|c| c.playing)?;
    if c.title.is_empty() && c.artist.is_empty() {
        return None;
    }
    Some(NowPlaying {
        id: c.key.clone(),
        artist: c.artist.clone(),
        title: c.title.clone(),
        album: c.album.clone(),
        year: String::new(),
        genre: String::new(),
        bpm: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dj::protocol::TrackRef;

    fn deck(title: &str, playing: bool, fader: f32) -> DeckState {
        DeckState {
            track: Some(TrackRef {
                id: title.into(),
                title: title.into(),
                artist: "Artist".into(),
                ..Default::default()
            }),
            playing,
            fader,
            ..Default::default()
        }
    }

    #[test]
    fn the_crossfader_picks_the_deck_on_air() {
        let mut state = State {
            a: deck("one", true, 1.0),
            b: deck("two", true, 1.0),
            ..Default::default()
        };
        state.mixer.crossfader = 0.2;
        assert_eq!(now_playing(&state).unwrap().title, "one");
        state.mixer.crossfader = 0.8;
        assert_eq!(now_playing(&state).unwrap().title, "two");
        state.mixer.crossfader = 0.5;
        assert_eq!(
            now_playing(&state).unwrap().title,
            "one",
            "ties go to deck A"
        );
    }

    #[test]
    fn stopped_or_silent_decks_do_not_count() {
        let mut state = State {
            a: deck("one", false, 1.0),
            b: deck("two", true, 0.0),
            ..Default::default()
        };
        assert!(now_playing(&state).is_none());
        state.b.fader = 0.3;
        assert_eq!(now_playing(&state).unwrap().title, "two");
    }

    #[test]
    fn profiles_round_trip_through_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub").join("broadcast.json");
        assert_eq!(load_profiles(&path), (Vec::new(), None));
        let profiles = vec![Profile {
            name: "Radio".into(),
            host: "radio.example".into(),
            ..Default::default()
        }];
        save_profiles(&path, &profiles, true);
        assert_eq!(load_profiles(&path), (profiles, Some(true)));
    }

    #[test]
    fn files_without_the_switch_leave_it_undecided() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("broadcast.json");
        std::fs::write(&path, r#"{"profiles":[]}"#).unwrap();
        assert_eq!(load_profiles(&path), (Vec::new(), None));
    }
}
