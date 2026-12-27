//! The mixer settings a DJ expects to find where they left them: each
//! channel's EQ knobs, kills, trim, filter and fader, plus the crossfader
//! and master. Saved a moment after the last change and replayed into the
//! engine when it starts, so a console that connects sees them straight away.

use std::path::Path;

use serde::{Deserialize, Serialize};

use super::protocol::{Command, DeckState, State};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct DeckPrefs {
    pub gain: f32,
    pub eq: [f32; 3],
    pub kills: [bool; 3],
    pub filter: f32,
    pub fader: f32,
}

impl Default for DeckPrefs {
    fn default() -> Self {
        let d = DeckState::default();
        DeckPrefs {
            gain: d.gain,
            eq: d.eq,
            kills: d.kills,
            filter: d.filter,
            fader: d.fader,
        }
    }
}

impl DeckPrefs {
    fn from_state(d: &DeckState) -> Self {
        DeckPrefs {
            gain: d.gain,
            eq: d.eq,
            kills: d.kills,
            filter: d.filter,
            fader: d.fader,
        }
    }

    fn commands(&self, deck: &str) -> impl Iterator<Item = Command> + '_ {
        let deck = deck.to_string();
        let eq = (0..3u8).map({
            let deck = deck.clone();
            move |band| Command::Eq {
                deck: deck.clone(),
                band,
                value: self.eq[band as usize],
            }
        });
        let kills = (0..3u8).filter(|b| self.kills[*b as usize]).map({
            let deck = deck.clone();
            move |band| Command::Kill {
                deck: deck.clone(),
                band,
                on: true,
            }
        });
        let rest = [
            Command::Gain {
                deck: deck.clone(),
                value: self.gain,
            },
            Command::Filter {
                deck: deck.clone(),
                value: self.filter,
            },
            Command::Fader {
                deck,
                value: self.fader,
            },
        ];
        eq.chain(kills).chain(rest)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct MixerPrefs {
    pub a: DeckPrefs,
    pub b: DeckPrefs,
    pub crossfader: f32,
    pub master: f32,
}

impl Default for MixerPrefs {
    fn default() -> Self {
        MixerPrefs::from_state(&State::default())
    }
}

impl MixerPrefs {
    pub fn from_state(state: &State) -> Self {
        MixerPrefs {
            a: DeckPrefs::from_state(&state.a),
            b: DeckPrefs::from_state(&state.b),
            crossfader: state.mixer.crossfader,
            master: state.mixer.master,
        }
    }

    /// The console commands that bring a fresh engine to these settings.
    pub fn commands(&self) -> Vec<Command> {
        self.a
            .commands("a")
            .chain(self.b.commands("b"))
            .chain([
                Command::Crossfader {
                    value: self.crossfader,
                },
                Command::Master { value: self.master },
            ])
            .collect()
    }

    pub fn load(path: &Path) -> Option<MixerPrefs> {
        serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()
    }

    /// Best-effort: losing this costs knob positions, never audio.
    pub fn save(&self, path: &Path) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        match serde_json::to_string(self) {
            Ok(json) => {
                if let Err(e) = std::fs::write(path, json) {
                    tracing::warn!("could not write dj mixer settings: {e}");
                }
            }
            Err(e) => tracing::warn!("could not encode dj mixer settings: {e}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> MixerPrefs {
        MixerPrefs {
            a: DeckPrefs {
                gain: 0.25,
                eq: [0.5, -0.2, 1.0],
                kills: [false, false, true],
                filter: -0.4,
                fader: 0.8,
            },
            b: DeckPrefs {
                gain: -0.5,
                eq: [0.0, 0.3, -1.0],
                kills: [true, false, false],
                filter: 0.6,
                fader: 1.0,
            },
            crossfader: 0.3,
            master: 0.9,
        }
    }

    #[test]
    fn round_trips_through_json_on_disk() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("dj.json");
        sample().save(&path);
        assert_eq!(MixerPrefs::load(&path), Some(sample()));
    }

    #[test]
    fn missing_or_corrupt_file_is_none() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(MixerPrefs::load(&dir.path().join("none.json")), None);
        let path = dir.path().join("bad.json");
        std::fs::write(&path, "{nope").unwrap();
        assert_eq!(MixerPrefs::load(&path), None);
    }

    #[test]
    fn fields_missing_from_an_old_file_take_the_engine_defaults() {
        let prefs: MixerPrefs = serde_json::from_str(r#"{"a":{"gain":0.5},"master":0.7}"#).unwrap();
        assert_eq!(prefs.a.gain, 0.5);
        assert_eq!(prefs.a.fader, 1.0);
        assert_eq!(prefs.b, DeckPrefs::default());
        assert_eq!(prefs.crossfader, 0.5);
        assert_eq!(prefs.master, 0.7);
    }

    #[test]
    fn commands_rebuild_the_same_settings_in_a_state() {
        let prefs = sample();
        let mut state = State::default();
        for cmd in prefs.commands() {
            match cmd {
                Command::Eq { deck, band, value } => {
                    deck_mut(&mut state, &deck).eq[band as usize] = value
                }
                Command::Kill { deck, band, on } => {
                    deck_mut(&mut state, &deck).kills[band as usize] = on
                }
                Command::Gain { deck, value } => deck_mut(&mut state, &deck).gain = value,
                Command::Filter { deck, value } => deck_mut(&mut state, &deck).filter = value,
                Command::Fader { deck, value } => deck_mut(&mut state, &deck).fader = value,
                Command::Crossfader { value } => state.mixer.crossfader = value,
                Command::Master { value } => state.mixer.master = value,
                other => panic!("unexpected {other:?}"),
            }
        }
        assert_eq!(MixerPrefs::from_state(&state), prefs);
    }

    #[test]
    fn default_prefs_issue_no_kills() {
        let kills = MixerPrefs::default()
            .commands()
            .into_iter()
            .filter(|c| matches!(c, Command::Kill { .. }))
            .count();
        assert_eq!(kills, 0);
    }

    fn deck_mut<'a>(state: &'a mut State, deck: &str) -> &'a mut DeckState {
        if deck == "a" {
            &mut state.a
        } else {
            &mut state.b
        }
    }
}
