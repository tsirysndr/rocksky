//! Normalized track payload posted to `app.rocksky.scrobble.createScrobble`.
//!
//! Matches the Zod schema at `apps/api/src/types/track.ts`. Only the four
//! required fields are mandatory; everything else is best-effort enrichment
//! from the source's response.

use chrono::{DateTime, Utc};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct NormalizedTrack {
    pub title: String,
    pub artist: String,
    // Keep missing albums empty for matching. Only the final XRPC payload
    // requires a nonempty value, even for plays with no known release.
    #[serde(serialize_with = "serialize_album")]
    pub album: String,
    #[serde(rename = "albumArtist")]
    pub album_artist: String,

    /// Track duration in **milliseconds** (matches the Track schema).
    pub duration: i64,

    /// Unix seconds for when the play occurred (Track schema allows this).
    pub timestamp: i64,

    #[serde(skip_serializing_if = "Option::is_none", rename = "mbId")]
    pub mb_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub isrc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", rename = "albumArt")]
    pub album_art: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", rename = "spotifyLink")]
    pub spotify_link: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", rename = "lastfmLink")]
    pub lastfm_link: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", rename = "trackNumber")]
    pub track_number: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none", rename = "discNumber")]
    pub disc_number: Option<i32>,
}

fn serialize_album<S: serde::Serializer>(album: &str, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(if album.trim().is_empty() {
        "Unknown Album"
    } else {
        album
    })
}

impl NormalizedTrack {
    pub fn at(&self) -> DateTime<Utc> {
        DateTime::from_timestamp(self.timestamp, 0).unwrap_or_else(Utc::now)
    }
}

/// Trim and canonicalize a free-text field from an upstream provider.
///
/// Replaces the curly right single quotation mark (U+2019, `’`) with the
/// ASCII apostrophe (U+0027, `'`) so that artists like "Guns N’ Roses" and
/// "Guns N' Roses" collapse to a single canonical form before dedup and the
/// XRPC post.
pub fn normalize_text(s: &str) -> String {
    s.trim().replace('\u{2019}', "'")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_album_is_only_filled_on_submission() {
        let mut track = NormalizedTrack {
            title: "Track".into(),
            artist: "Artist".into(),
            album: String::new(),
            album_artist: "Artist".into(),
            duration: 0,
            timestamp: 1,
            mb_id: None,
            isrc: None,
            album_art: None,
            spotify_link: None,
            lastfm_link: None,
            track_number: None,
            disc_number: None,
        };
        for album in ["", " \t "] {
            track.album = album.into();
            assert!(crate::enrich::matching_request(&track).album.is_none());
            assert_eq!(
                serde_json::to_value(&track).unwrap()["album"],
                "Unknown Album"
            );
        }
        track.album = "Matched release".into();
        assert_eq!(
            serde_json::to_value(&track).unwrap()["album"],
            "Matched release"
        );
    }

    #[test]
    fn normalizes_curly_apostrophe() {
        assert_eq!(normalize_text(" Guns N\u{2019} Roses "), "Guns N' Roses");
        assert_eq!(normalize_text("Guns N' Roses"), "Guns N' Roses");
    }
}
