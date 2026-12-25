use actix_web::HttpResponse;
use serde_json::{json, Value};
use std::sync::Arc;

use crate::{handlers::albums::mime_to_suffix, repo, response};
use rocksky_db::Handle as Db;

pub async fn handle_get_starred2(
    format: &str,
    user_id: &str,
    pool: &Arc<Db>,
    method: &str,
) -> HttpResponse {
    let key = if method == "getStarred" {
        "starred"
    } else {
        "starred2"
    };

    match repo::starred::get_starred_tracks(pool, user_id).await {
        Ok(tracks) => {
            let songs: Vec<Value> = tracks
                .iter()
                .map(|t| {
                    let suffix = mime_to_suffix(&t.mime_type);
                    let path = format!("{}/{}/{}.{}", t.artist, t.album, t.title, suffix);
                    let mut s = json!({
                        "id": t.xata_id,
                        "isDir": false,
                        "isVideo": false,
                        "title": t.title,
                        "album": t.album,
                        "artist": t.artist,
                        "albumArtist": t.album_artist,
                        "duration": t.duration / 1000,
                        "size": t.file_size,
                        "contentType": t.mime_type,
                        "suffix": suffix,
                        "type": "music",
                        "starred": t.starred_at.to_rfc3339(),
                        "created": t.xata_createdat.to_rfc3339(),
                        "path": path,
                    });
                    if let Some(sr) = t.sample_rate {
                        s["samplingRate"] = json!(sr);
                    }
                    crate::handlers::songs::analysis_fields(&mut s, t.key.as_deref(), t.bpm);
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
                    if let Some(album_id) = &t.album_id {
                        s["albumId"] = json!(album_id);
                        s["coverArt"] = json!(format!("al-{}", album_id));
                    } else if t.album_art.is_some() {
                        s["coverArt"] = json!(format!("tr-{}", t.xata_id));
                    }
                    // The CDN URL itself, same as songs::track_to_json — without it
                    // clients have no art to render but the credentialed
                    // /rest/getCoverArt link, which puts the API key in an <img src>.
                    if let Some(art) = &t.album_art {
                        s["coverArtUrl"] = json!(art);
                    }
                    if let Some(artist_id) = &t.artist_id {
                        s["artistId"] = json!(artist_id);
                    }
                    s
                })
                .collect();

            let mut obj = serde_json::Map::new();
            obj.insert(
                key.to_string(),
                json!({ "artist": [], "album": [], "song": songs }),
            );
            response::ok(format, Value::Object(obj))
        }
        Err(e) => {
            tracing::error!("getStarred2 error: {}", e);
            response::err(format, 0, "Internal server error")
        }
    }
}
