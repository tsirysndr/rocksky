//! The `library_tracks` search document, upserted straight over Typesense's
//! HTTP API.

pub mod http;
pub mod memory;

use anyhow::Result;
use async_trait::async_trait;
use serde::{Deserialize, Serialize};

pub use self::http::TypesenseIndex;

pub const COLLECTION: &str = "library_tracks";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LibraryTrackDocument {
    pub id: String,
    pub user_id: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub composer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i64>,
    pub duration: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album_art: Option<String>,
    pub r2_key: String,
    pub mime_type: String,
    pub file_size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub original_filename: Option<String>,
    /// Unix milliseconds.
    pub uploaded_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mb_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_number: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub disc_number: Option<i64>,
}

#[async_trait]
pub trait Index: Send + Sync {
    async fn upsert(&self, document: &LibraryTrackDocument) -> Result<()>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_document_matches_the_collection_schema() {
        let doc = LibraryTrackDocument {
            id: "up1".into(),
            user_id: "u1".into(),
            track_id: "t1".into(),
            title: "T".into(),
            artist: "A".into(),
            album: "B".into(),
            album_artist: "A".into(),
            genre: None,
            composer: None,
            year: None,
            duration: 1000,
            album_art: Some("https://cdn/x.jpg".into()),
            r2_key: "music/u1/abc.mp3".into(),
            mime_type: "audio/mpeg".into(),
            file_size: 12,
            original_filename: Some("x.mp3".into()),
            uploaded_at: 1_700_000_000_000,
            mb_id: None,
            track_number: Some(1),
            disc_number: Some(1),
        };
        let json = serde_json::to_value(&doc).unwrap();
        assert_eq!(json["album_artist"], "A");
        assert_eq!(json["uploaded_at"], 1_700_000_000_000i64);
        assert!(json.get("genre").is_none());
        assert!(json.get("year").is_none());
    }
}
