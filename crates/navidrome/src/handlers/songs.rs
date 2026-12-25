use actix_web::HttpResponse;
use serde_json::{json, Value};
use std::sync::Arc;

use crate::{handlers::albums::mime_to_suffix, repo, response};
use rocksky_db::Handle as Db;

pub async fn handle_get_song(
    format: &str,
    user_id: &str,
    song_id: &str,
    pool: &Arc<Db>,
) -> HttpResponse {
    match repo::track::get_track_by_id(pool, song_id, user_id).await {
        Ok(Some(t)) => {
            let song = track_to_json(&t, user_id);
            response::ok(format, json!({ "song": song }))
        }
        Ok(None) => response::err(format, 70, "Song not found"),
        Err(e) => {
            tracing::error!("getSong error: {}", e);
            response::err(format, 0, "Internal server error")
        }
    }
}

pub async fn handle_get_random_songs(
    format: &str,
    user_id: &str,
    pool: &Arc<Db>,
    params: &std::collections::HashMap<String, String>,
) -> HttpResponse {
    let count: i64 = params
        .get("size")
        .and_then(|s| s.parse().ok())
        .unwrap_or(10)
        .min(500);
    let genre = params.get("genre").map(|s| s.as_str());
    let from_year: Option<i32> = params.get("fromYear").and_then(|s| s.parse().ok());
    let to_year: Option<i32> = params.get("toYear").and_then(|s| s.parse().ok());

    match repo::track::get_random_songs(pool, user_id, count, genre, from_year, to_year).await {
        Ok(tracks) => {
            let songs: Vec<Value> = tracks.iter().map(|t| track_to_json(t, user_id)).collect();
            response::ok(format, json!({ "randomSongs": { "song": songs } }))
        }
        Err(e) => {
            tracing::error!("getRandomSongs error: {}", e);
            response::err(format, 0, "Internal server error")
        }
    }
}

/// `bpm` is the Subsonic field every client understands; `key` is Rocksky's
/// own addition, which other clients ignore like any unknown field.
pub fn analysis_fields(s: &mut Value, key: Option<&str>, bpm: Option<f32>) {
    if let Some(bpm) = bpm.filter(|b| *b > 0.0) {
        s["bpm"] = json!(bpm.round() as i64);
    }
    if let Some(key) = key.map(str::trim).filter(|k| !k.is_empty()) {
        s["key"] = json!(key);
    }
}

pub fn track_to_json(t: &crate::xata::track::TrackWithUpload, _user_id: &str) -> Value {
    let suffix = mime_to_suffix(&t.mime_type);
    let path = format!("{}/{}/{}.{}", t.artist, t.album, t.title, suffix);
    let mut s = json!({
        "id": t.xata_id,
        "isDir": false,
        "isVideo": false,
        "title": t.title,
        "album": t.album,
        "artist": t.artist,
        "duration": t.duration / 1000,
        "size": t.file_size,
        "contentType": t.mime_type,
        "suffix": suffix,
        "type": "music",
        "created": t.xata_createdat.to_rfc3339(),
        "path": path,
    });

    if let Some(sr) = t.sample_rate {
        s["samplingRate"] = json!(sr);
    }
    if let Some(tn) = t.track_number {
        s["track"] = json!(tn);
    }
    if let Some(dn) = t.disc_number {
        s["discNumber"] = json!(dn);
    }
    if let Some(g) = &t.genre {
        s["genre"] = json!(g);
    }
    if let Some(mb) = &t.mb_id {
        s["musicBrainzId"] = json!(mb);
    }
    analysis_fields(&mut s, t.key.as_deref(), t.bpm);

    if let Some(album_id) = &t.album_id {
        s["albumId"] = json!(album_id);
        s["coverArt"] = json!(format!("al-{}", album_id));
    } else if t.album_art.is_some() {
        s["coverArt"] = json!(format!("tr-{}", t.xata_id));
    }

    // The CDN URL itself, so clients never have to build a credentialed
    // /rest/getCoverArt link to render a picture that is public anyway.
    if let Some(art) = &t.album_art {
        s["coverArtUrl"] = json!(art);
    }

    if let Some(artist_id) = &t.artist_id {
        s["artistId"] = json!(artist_id);
    }

    s
}
