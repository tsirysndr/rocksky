//! The catalogue write, delegated to the API: it holds the OAuth session that
//! signs the `app.rocksky.song` / `album` / `artist` records, and its indexer
//! turns them into rows. We send the track as the API's own `Track` JSON and
//! get the indexed row back.

pub mod api;
pub mod memory;

use anyhow::Result;
use async_trait::async_trait;
use percent_encoding::{utf8_percent_encode, AsciiSet, NON_ALPHANUMERIC};
use rocksky_audio::Tags;
use serde::{Deserialize, Serialize};

pub use api::ApiCatalogue;

/// RFC 3986 unreserved characters stay, as in Gleam's `uri.percent_encode`.
const PERCENT: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'~');

pub fn percent_encode(value: &str) -> String {
    utf8_percent_encode(value, PERCENT).to_string()
}

/// The API's `Track` payload (`rocksky_api/lib/track`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInput {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    /// Milliseconds.
    pub duration: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mb_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub isrc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album_art: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_number: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub release_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i64>,
    pub disc_number: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lyrics: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub composer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub copyright_message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub lastfm_link: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genres: Option<Vec<String>>,
}

fn non_empty(value: &Option<String>) -> Option<String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
}

impl TrackInput {
    /// Mirrors `metadata.to_track` in the API.
    pub fn from_tags(tags: &Tags, album_art: Option<String>) -> Self {
        let title = tags.title.trim().to_string();
        let artist = tags.artist.trim().to_string();
        Self {
            lastfm_link: format!(
                "https://www.last.fm/music/{}/_/{}",
                percent_encode(&artist),
                percent_encode(&title)
            ),
            title,
            artist,
            album: tags.album.trim().to_string(),
            album_artist: tags.album_artist().trim().to_string(),
            duration: tags.duration_ms,
            mb_id: non_empty(&tags.mb_id),
            isrc: non_empty(&tags.isrc),
            album_art,
            track_number: tags.track_number,
            release_date: tags.release_date.clone(),
            year: tags.year,
            disc_number: tags.disc(),
            lyrics: non_empty(&tags.lyrics),
            composer: non_empty(&tags.composer),
            copyright_message: non_empty(&tags.copyright_message),
            label: non_empty(&tags.label),
            genres: non_empty(&tags.genre).map(|g| vec![g]),
        }
    }
}

/// The indexed `tracks` row the API returns.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogueTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub duration: i64,
    #[serde(default)]
    pub genre: Option<String>,
    #[serde(default)]
    pub composer: Option<String>,
    #[serde(default)]
    pub mb_id: Option<String>,
    #[serde(default)]
    pub track_number: Option<i64>,
    #[serde(default)]
    pub disc_number: Option<i64>,
    #[serde(default)]
    pub album_art: Option<String>,
    #[serde(default)]
    pub key: Option<String>,
    #[serde(default)]
    pub bpm: Option<f64>,
    #[serde(default)]
    pub acoustid_fingerprint: Option<String>,
}

impl CatalogueTrack {
    pub fn needs_analysis(&self) -> bool {
        self.key.is_none() || self.bpm.is_none() || self.acoustid_fingerprint.is_none()
    }
}

#[derive(Debug, thiserror::Error)]
pub enum CatalogueError {
    #[error("the API did not accept the uploader's token")]
    Unauthorized,
    /// The API refused the track; its body is the error to show.
    #[error("the API rejected the track ({status}): {body}")]
    Rejected { status: u16, body: String },
    #[error("the catalogue is unavailable: {0}")]
    Unavailable(String),
}

#[async_trait]
pub trait Catalogue: Send + Sync {
    async fn ensure(
        &self,
        bearer: &str,
        input: &TrackInput,
    ) -> Result<CatalogueTrack, CatalogueError>;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tags() -> Tags {
        Tags {
            title: " Mother ".into(),
            artist: "Parov Stelar".into(),
            album: "The Princess".into(),
            album_artist: String::new(),
            duration_ms: 241_000,
            track_number: Some(3),
            disc_number: None,
            year: Some(2012),
            genre: Some("Electro Swing".into()),
            composer: Some("".into()),
            isrc: Some("ATS071200015".into()),
            release_date: Some("2012-04-27".into()),
            ..Default::default()
        }
    }

    #[test]
    fn the_payload_uses_the_api_track_keys() {
        let input = TrackInput::from_tags(&tags(), Some("https://cdn/x.jpg".into()));
        let json = serde_json::to_value(&input).unwrap();
        assert_eq!(json["title"], "Mother");
        assert_eq!(json["albumArtist"], "Parov Stelar");
        assert_eq!(json["duration"], 241_000);
        assert_eq!(json["discNumber"], 1);
        assert_eq!(json["trackNumber"], 3);
        assert_eq!(json["releaseDate"], "2012-04-27");
        assert_eq!(json["albumArt"], "https://cdn/x.jpg");
        assert_eq!(json["genres"], serde_json::json!(["Electro Swing"]));
        assert_eq!(
            json["lastfmLink"],
            "https://www.last.fm/music/Parov%20Stelar/_/Mother"
        );
        assert!(json.get("composer").is_none(), "blank fields are omitted");
        assert!(json.get("mbId").is_none());
    }

    #[test]
    fn percent_encoding_keeps_unreserved_characters_only() {
        assert_eq!(percent_encode("a-b_c.d~e f/g&h"), "a-b_c.d~e%20f%2Fg%26h");
    }

    #[test]
    fn analysis_is_needed_while_any_field_is_missing() {
        let mut track: CatalogueTrack = serde_json::from_value(serde_json::json!({
            "id": "t1", "title": "a", "artist": "b", "album": "c", "albumArtist": "b",
            "duration": 1000, "key": "Fm", "bpm": 120.0, "acoustidFingerprint": "AQ"
        }))
        .unwrap();
        assert!(!track.needs_analysis());
        track.bpm = None;
        assert!(track.needs_analysis());
    }
}
