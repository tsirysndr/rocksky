//! A source connection as the DJ configures it, and the status it reports.

use serde::{Deserialize, Serialize};

pub const MAX_CONNECTIONS: usize = 16;
pub const BITRATES: [u32; 12] = [32, 48, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
pub const DEFAULT_BITRATE: u32 = 128;

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ServerType {
    #[default]
    Icecast2,
    Shoutcast,
    Icecast1,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Format {
    #[default]
    Mp3,
    Ogg,
    Opus,
}

impl Format {
    pub fn content_type(self) -> &'static str {
        match self {
            Format::Mp3 => "audio/mpeg",
            Format::Ogg | Format::Opus => "application/ogg",
        }
    }

    pub fn is_ogg(self) -> bool {
        matches!(self, Format::Ogg | Format::Opus)
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Channels {
    Auto,
    Mono,
    #[default]
    Stereo,
}

impl Channels {
    /// Automatic picks mono for the low bitrates where stereo would smear.
    pub fn count(self, format: Format, bitrate: u32) -> u8 {
        match self {
            Channels::Mono => 1,
            Channels::Stereo => 2,
            Channels::Auto => {
                let mono_below = match format {
                    Format::Mp3 => 100,
                    Format::Ogg => 70,
                    Format::Opus => 0,
                };
                if bitrate <= mono_below {
                    1
                } else {
                    2
                }
            }
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Profile {
    pub name: String,
    /// Started whenever live broadcasting is switched on.
    pub enabled: bool,
    pub server_type: ServerType,
    pub host: String,
    pub port: u16,
    pub mount: String,
    pub login: String,
    pub password: String,
    pub stream_name: String,
    pub stream_description: String,
    pub stream_genre: String,
    pub stream_website: String,
    pub stream_public: bool,
    pub format: Format,
    /// kbit/s, one of [`BITRATES`].
    pub bitrate: u32,
    pub channels: Channels,
    pub reconnect: bool,
    /// Seconds before the first retry after a drop.
    pub reconnect_first_delay: f32,
    /// Seconds between the later retries.
    pub reconnect_period: f32,
    pub limit_reconnects: bool,
    pub maximum_retries: u32,
    /// Template with `$artist`, `$title`, `$album`, `$year`, `$genre`, `$bpm`.
    pub metadata_format: String,
    /// Send `custom_artist` / `custom_title` once instead of the decks' tracks.
    pub static_metadata: bool,
    pub custom_artist: String,
    pub custom_title: String,
    /// Push now-playing updates for Ogg streams too (some listeners glitch).
    pub ogg_dynamic_update: bool,
}

impl Default for Profile {
    fn default() -> Self {
        Profile {
            name: "Connection 1".into(),
            enabled: false,
            server_type: ServerType::Icecast2,
            host: String::new(),
            port: 8000,
            mount: String::new(),
            login: "source".into(),
            password: String::new(),
            stream_name: "Rocksky".into(),
            stream_description: "This stream is online for testing purposes!".into(),
            stream_genre: "Live Mix".into(),
            stream_website: "https://rocksky.app".into(),
            stream_public: false,
            format: Format::Mp3,
            bitrate: DEFAULT_BITRATE,
            channels: Channels::Stereo,
            reconnect: true,
            reconnect_first_delay: 0.0,
            reconnect_period: 5.0,
            limit_reconnects: true,
            maximum_retries: 10,
            metadata_format: "$artist - $title".into(),
            static_metadata: false,
            custom_artist: String::new(),
            custom_title: String::new(),
            ogg_dynamic_update: false,
        }
    }
}

/// What a track on air looks like to the metadata template.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct NowPlaying {
    pub id: String,
    pub artist: String,
    pub title: String,
    pub album: String,
    pub year: String,
    pub genre: String,
    pub bpm: Option<f32>,
}

impl Profile {
    /// The bitrate the encoder actually gets: unknown values fall back to 128.
    pub fn effective_bitrate(&self) -> u32 {
        if BITRATES.contains(&self.bitrate) {
            self.bitrate
        } else {
            DEFAULT_BITRATE
        }
    }

    pub fn channel_count(&self) -> u8 {
        self.channels.count(self.format, self.effective_bitrate())
    }

    /// The mount with its leading slash, empty when none was given.
    pub fn mount_path(&self) -> String {
        let m = self.mount.trim();
        if m.is_empty() || m.starts_with('/') {
            m.to_string()
        } else {
            format!("/{m}")
        }
    }

    /// The host without a scheme or trailing path.
    pub fn host_name(&self) -> String {
        let h = self.host.trim();
        let h = h.split_once("://").map(|(_, rest)| rest).unwrap_or(h);
        h.split('/')
            .next()
            .unwrap_or("")
            .trim_end_matches(':')
            .to_string()
    }

    /// Whether the server could take this stream at all.
    pub fn validate(&self) -> Result<(), String> {
        if self.host_name().is_empty() {
            return Err("No host".into());
        }
        if self.server_type == ServerType::Shoutcast && self.format != Format::Mp3 {
            return Err("Shoutcast only supports MP3".into());
        }
        if self.server_type != ServerType::Shoutcast && self.mount_path().is_empty() {
            return Err("No mount point".into());
        }
        Ok(())
    }

    /// Whether now-playing changes are pushed to the server for this stream.
    pub fn dynamic_metadata(&self) -> bool {
        !self.static_metadata && (!self.format.is_ogg() || self.ogg_dynamic_update)
    }

    /// The song string the template yields for a track.
    pub fn song(&self, now: &NowPlaying) -> String {
        self.metadata_format
            .replace("$artist", &now.artist)
            .replace("$title", &now.title)
            .replace("$album", &now.album)
            .replace("$year", &now.year)
            .replace("$genre", &now.genre)
            .replace(
                "$bpm",
                &now.bpm.map(|b| format!("{b:.1}")).unwrap_or_default(),
            )
            .trim()
            .to_string()
    }

    /// The static song string, or the plain title when no artist is set.
    pub fn static_song(&self) -> String {
        if self.custom_artist.trim().is_empty() {
            self.custom_title.trim().to_string()
        } else {
            format!(
                "{} - {}",
                self.custom_artist.trim(),
                self.custom_title.trim()
            )
        }
    }
}

/// One connection's state, as the console shows it.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    #[default]
    Unconnected,
    Connecting,
    Connected,
    Failure,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn song_fills_the_template() {
        let p = Profile::default();
        let now = NowPlaying {
            artist: "Daft Punk".into(),
            title: "Around the World".into(),
            ..Default::default()
        };
        assert_eq!(p.song(&now), "Daft Punk - Around the World");
        let p = Profile {
            metadata_format: "$title ($bpm) by $artist".into(),
            ..Default::default()
        };
        let now = NowPlaying {
            bpm: Some(121.04),
            ..now
        };
        assert_eq!(p.song(&now), "Around the World (121.0) by Daft Punk");
    }

    #[test]
    fn mount_gets_its_slash_and_host_loses_its_scheme() {
        let p = Profile {
            mount: " live ".into(),
            host: "https://radio.example.org:8443/".into(),
            ..Default::default()
        };
        assert_eq!(p.mount_path(), "/live");
        assert_eq!(p.host_name(), "radio.example.org:8443");
        let p = Profile {
            host: "radio.example.org".into(),
            ..Default::default()
        };
        assert_eq!(p.host_name(), "radio.example.org");
    }

    #[test]
    fn shoutcast_refuses_ogg_and_icecast_needs_a_mount() {
        let p = Profile {
            host: "h".into(),
            server_type: ServerType::Shoutcast,
            format: Format::Ogg,
            ..Default::default()
        };
        assert!(p.validate().is_err());
        let p = Profile {
            host: "h".into(),
            ..Default::default()
        };
        assert_eq!(p.validate(), Err("No mount point".into()));
        let p = Profile {
            host: "h".into(),
            mount: "x".into(),
            ..Default::default()
        };
        assert!(p.validate().is_ok());
    }

    #[test]
    fn automatic_channels_go_mono_at_low_bitrates() {
        assert_eq!(Channels::Auto.count(Format::Mp3, 96), 1);
        assert_eq!(Channels::Auto.count(Format::Mp3, 128), 2);
        assert_eq!(Channels::Auto.count(Format::Ogg, 64), 1);
        assert_eq!(Channels::Mono.count(Format::Opus, 320), 1);
    }

    #[test]
    fn unknown_bitrates_fall_back() {
        let p = Profile {
            bitrate: 100,
            ..Default::default()
        };
        assert_eq!(p.effective_bitrate(), 128);
    }

    #[test]
    fn old_files_take_the_defaults() {
        let p: Profile = serde_json::from_str(r#"{"host":"h","format":"ogg"}"#).unwrap();
        assert_eq!(p.format, Format::Ogg);
        assert_eq!(p.port, 8000);
        assert_eq!(p.metadata_format, "$artist - $title");
    }

    #[test]
    fn ogg_metadata_is_opt_in() {
        let p = Profile {
            format: Format::Ogg,
            ..Default::default()
        };
        assert!(!p.dynamic_metadata());
        let p = Profile {
            ogg_dynamic_update: true,
            ..p
        };
        assert!(p.dynamic_metadata());
        let p = Profile {
            static_metadata: true,
            ..p
        };
        assert!(!p.dynamic_metadata());
    }
}
