//! `POST /uploads/track`, step for step what the API does:
//!
//! 1. read the `file` part and the optional `storage_provider_id`
//! 2. identify the container from its bytes, read and validate the tags
//! 3. measure loudness and write ReplayGain tags when the file has none
//! 4. hash the stored bytes; a file already in this library is a 409
//! 5. store the embedded cover (best effort)
//! 6. have the API write the catalogue rows and publish the records
//! 7. store the audio, insert the `user_uploads` row
//! 8. index the search document and analyse key/BPM in the background

pub mod analysis;
pub mod validate;

use crate::auth::{self, Caller};
use crate::catalogue::{CatalogueError, TrackInput};
use crate::error::ApiError;
use crate::queue::{Job, Queue};
use crate::state::AppState;
use crate::storage::{Destination, ObjectError};
use crate::store::NewUpload;
use crate::typesense::LibraryTrackDocument;
use axum::extract::{FromRequest, Multipart, Request, State};
use axum::http::{HeaderMap, StatusCode};
use axum::{Extension, Json};
use rocksky_audio::Tags;
use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::Arc;
use tokio::io::AsyncWriteExt;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadAccepted {
    pub upload_id: String,
    pub track_id: String,
    pub track: TrackSummary,
}

#[derive(Debug, Serialize)]
pub struct TrackSummary {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: i64,
    pub genre: Option<String>,
}

fn invalid_form(_: axum::extract::multipart::MultipartError) -> ApiError {
    ApiError::bad_request("INVALID_FORM", "Invalid or interrupted multipart form")
}

pub(crate) async fn upload_track(
    State(state): State<AppState>,
    Extension(queue): Extension<Arc<Queue>>,
    headers: HeaderMap,
    request: Request,
) -> Result<Json<serde_json::Value>, ApiError> {
    struct PendingReceipt;
    impl Drop for PendingReceipt {
        fn drop(&mut self) {
            tracing::warn!("upload request cancelled before receipt");
        }
    }
    let pending = PendingReceipt;
    let result = receive(state, queue, headers, request).await;
    std::mem::forget(pending);
    match &result {
        Ok(id) => tracing::info!(job=%id, "upload receipt issued"),
        Err(e) => tracing::warn!(status=%e.status,error=%e.code,"upload rejected before receipt"),
    }
    let id = result?;
    Ok(Json(
        json!({"jobId": id, "status": "queued", "statusUrl": format!("/uploads/jobs/{id}")}),
    ))
}

async fn receive(
    state: AppState,
    queue: Arc<Queue>,
    headers: HeaderMap,
    request: Request,
) -> Result<String, ApiError> {
    let mut retries = 0;
    let caller = loop {
        match auth::authenticate(state.store.as_ref(), &state.config.jwt_secret, &headers).await {
            Err(e) if e.status.is_server_error() && retries < 3 => {
                tokio::time::sleep(std::time::Duration::from_millis(250 << retries)).await;
                retries += 1;
            }
            result => break result?,
        }
    };
    let mut multipart = Multipart::from_request(request, &state)
        .await
        .map_err(|_| ApiError::bad_request("INVALID_FORM", "Invalid multipart form data"))?;
    let mut staged = None;
    let mut filename = String::from("upload");
    let mut provider = None;
    let mut request_id = None;
    let mut digest = Sha256::new();
    while let Some(mut field) = multipart.next_field().await.map_err(invalid_form)? {
        match field.name().unwrap_or_default() {
            "file" => {
                if staged.is_some() {
                    return Err(ApiError::bad_request("INVALID_FORM", "Expected one file"));
                }
                if let Some(name) = field.file_name() {
                    filename = name.to_owned();
                }
                let (file, path) = tempfile::Builder::new()
                    .prefix("incoming-")
                    .rand_bytes(32)
                    .tempfile_in(&state.config.queue_dir)
                    .map_err(ApiError::internal)?
                    .into_parts();
                let mut file = tokio::fs::File::from_std(file);
                let mut size = 0;
                let mut prefix = Vec::new();
                while let Some(chunk) = field.chunk().await.map_err(invalid_form)? {
                    size += chunk.len();
                    if size > state.config.max_file_bytes {
                        return Err(ApiError::new(
                            StatusCode::PAYLOAD_TOO_LARGE,
                            "FILE_TOO_LARGE",
                            "File exceeds upload limit",
                        ));
                    }
                    prefix.extend_from_slice(&chunk[..chunk.len().min(16 - prefix.len())]);
                    digest.update(&chunk);
                    file.write_all(&chunk).await.map_err(ApiError::internal)?;
                }
                if rocksky_audio::detect_mime(&prefix).is_none() {
                    return Err(ApiError::bad_request(
                        "INVALID_FORMAT",
                        "Only audio files are accepted (MP3, FLAC, M4A, OGG, WAV, AIFF)",
                    ));
                }
                file.flush().await.map_err(ApiError::internal)?;
                file.sync_all().await.map_err(ApiError::internal)?;
                staged = Some(path);
            }
            "request_id" => {
                let value = field.text().await.map_err(invalid_form)?;
                if !(1..=128).contains(&value.len()) || request_id.is_some() {
                    return Err(ApiError::bad_request("INVALID_FORM", "Invalid request ID"));
                }
                request_id = Some(value);
            }
            "storage_provider_id" => {
                let value = field.text().await.map_err(invalid_form)?;
                let value = value.trim();
                provider = (!value.is_empty() && value != "null").then(|| value.to_owned());
            }
            _ => {}
        }
    }
    let path = staged.ok_or_else(|| ApiError::bad_request("NO_FILE", "No file provided"))?;
    // Include the file and destination so a reused client ID can never
    // return a successful receipt for different bytes.
    let submission = request_id.map(|id| {
        digest.update(json!([id, filename, provider]).to_string());
        hex::encode(digest.finalize())
    });
    Ok(queue
        .enqueue(caller, path, filename, provider, submission)
        .await?)
}

/// Everything that happens to the bytes on disk before they are stored:
/// tags, validation and ReplayGain. Runs on a blocking thread.
struct Prepared {
    tags: Tags,
    stored: Vec<u8>,
}

fn prepare(source: &Path, extension: &str) -> Result<Prepared, ApiError> {
    let scratch = tempfile::tempdir().map_err(ApiError::internal)?;
    let path: &Path = &scratch.path().join(format!("audio.{extension}"));
    std::fs::copy(source, path).map_err(ApiError::internal)?;

    let tags = rocksky_audio::read_tags(path).map_err(|err| {
        tracing::info!(error = %err, "could not read tags from an upload");
        ApiError::unprocessable(
            "METADATA_PARSE_FAILED",
            "Could not read audio tags from this file",
        )
    })?;
    if validate::has_no_tags(&tags) {
        return Err(ApiError::unprocessable(
            "NO_TAGS",
            "No audio tags found in this file. Please tag your file before uploading.",
        ));
    }
    let missing = validate::missing(&tags);
    if !missing.is_empty() {
        return Err(ApiError::unprocessable(
            "INCOMPLETE_METADATA",
            format!(
                "Missing required tags: {}. Please tag your file before uploading.",
                missing.join(", ")
            ),
        )
        .with("missingFields", json!(missing)));
    }

    // Rewrites the file in place; the stored bytes are what is on disk after.
    rocksky_audio::ensure_replay_gain(path, extension, tags.has_replay_gain);
    let stored = std::fs::read(path).map_err(ApiError::internal)?;
    Ok(Prepared { tags, stored })
}

pub fn storage_key(user_id: &str, stored: &[u8], extension: &str) -> String {
    format!(
        "music/{user_id}/{}.{extension}",
        rocksky_audio::content_hash(stored)
    )
}

async fn store_cover(state: &AppState, tags: &Tags) -> Option<String> {
    let (mime, data) = tags.picture.as_ref()?;
    let extension = rocksky_audio::picture_extension(mime)?;
    let key = format!(
        "covers/{}.{extension}",
        rocksky_audio::cover_id(tags.album_artist(), &tags.album)
    );
    match state.objects.put_cover(&key, data, mime).await {
        Ok(()) => Some(format!("{}/{key}", state.config.cdn_url)),
        Err(err) => {
            tracing::warn!(error = %err, "album art upload failed, continuing without it");
            None
        }
    }
}

fn catalogue_error(err: CatalogueError) -> ApiError {
    match err {
        CatalogueError::Unauthorized => ApiError::unauthorized("Unauthorized"),
        CatalogueError::Rejected { status, body } => {
            let parsed: serde_json::Value = serde_json::from_str(&body).unwrap_or_default();
            let code = parsed["error"].as_str().unwrap_or("CATALOGUE_REJECTED");
            let message = parsed["message"]
                .as_str()
                .map(str::to_string)
                .unwrap_or_else(|| body.clone());
            ApiError::new(
                StatusCode::from_u16(status).unwrap_or(StatusCode::UNPROCESSABLE_ENTITY),
                code,
                message,
            )
        }
        CatalogueError::Unavailable(message) => {
            tracing::error!(error = %message, "catalogue unavailable");
            ApiError::upstream("Uploaded track was not indexed")
        }
    }
}

pub(crate) async fn process(
    state: &AppState,
    queue: &Queue,
    job: &Job,
    caller: Caller,
) -> Result<Json<UploadAccepted>, ApiError> {
    let source = state.config.queue_dir.join(&job.id);
    let (prepared, mime) = tokio::task::spawn_blocking(move || {
        use std::io::Read;
        let mut prefix = [0; 16];
        let n = std::fs::File::open(&source)
            .and_then(|mut f| f.read(&mut prefix))
            .map_err(ApiError::internal)?;
        let mime = rocksky_audio::detect_mime(&prefix[..n])
            .ok_or_else(|| ApiError::bad_request("INVALID_FORMAT", "Invalid staged audio"))?;
        prepare(&source, rocksky_audio::extension_for(mime)).map(|p| (p, mime))
    })
    .await
    .map_err(ApiError::internal)??;
    let extension = rocksky_audio::extension_for(mime);
    let Prepared { tags, stored } = prepared;

    let key = storage_key(&caller.user_id, &stored, extension);
    let existing = state.store.duplicate_upload(&caller.user_id, &key).await?;
    // After the S3 checkpoint, a row can already exist if the connection
    // dropped after COMMIT. Resume indexing in that case.
    let stored_already = job.inserting_key.as_deref() == Some(&key);
    if let Some(row) = existing.as_ref().filter(|_| !stored_already) {
        return Err(ApiError::new(
            StatusCode::CONFLICT,
            "DUPLICATE_FILE",
            "This exact file is already in your library",
        )
        .with("uploadId", json!(row.id)));
    }

    // Storage is resolved before the catalogue is touched, so a missing
    // provider fails without publishing anything.
    let provider = match job.provider.as_deref() {
        None => None,
        Some(id) => Some(
            state
                .store
                .storage_provider(&caller.user_id, id)
                .await?
                .ok_or_else(|| {
                    ApiError::not_found(format!("Storage provider {id} not found for user"))
                })?,
        ),
    };

    let track = match &job.track {
        Some(track) => serde_json::from_str(track).map_err(ApiError::internal)?,
        None => {
            let art = store_cover(state, &tags).await;
            let track = state
                .catalogue
                .ensure(&caller.token, &TrackInput::from_tags(&tags, art))
                .await
                .map_err(catalogue_error)?;
            queue.catalogued(&job.id, &track).await?;
            track
        }
    };

    if !stored_already {
        let destination = match &provider {
            Some(row) => Destination::Provider(row),
            None => Destination::Managed,
        };
        let metadata = [
            ("userId", caller.user_id.clone()),
            ("trackId", track.id.clone()),
            (
                "originalFilename",
                crate::catalogue::percent_encode(&job.filename),
            ),
        ];
        state
            .objects
            .put_audio(destination, &key, &stored, mime, &metadata)
            .await
            .map_err(|err| match err {
                ObjectError::Credentials { .. } => ApiError::unprocessable(
                    "INVALID_STORAGE_CREDENTIALS",
                    "Cannot read storage credentials",
                ),
                ObjectError::Rejected(message) => {
                    ApiError::unprocessable("STORAGE_REJECTED", message)
                }
                ObjectError::S3(message) => {
                    tracing::error!(error = %message, key, "could not store the audio");
                    ApiError::upstream(message)
                }
            })?;

        queue.inserting(&job.id, &key).await?;
    }
    let upload = match existing {
        Some(row) => row,
        None => {
            state
                .store
                .insert_upload(&NewUpload {
                    user_id: caller.user_id.clone(),
                    track_id: track.id.clone(),
                    r2_key: key.clone(),
                    mime_type: mime.to_string(),
                    file_size: stored.len() as i64,
                    original_filename: job.filename.clone(),
                    storage_provider_id: provider.as_ref().map(|p| p.id.clone()),
                    sample_rate: tags.sample_rate,
                })
                .await?
        }
    };

    tracing::info!(
        did = %caller.did,
        title = %track.title,
        artist = %track.artist,
        bytes = stored.len(),
        "stored an upload"
    );

    if track.needs_analysis() {
        analysis::spawn(
            state.store.clone(),
            stored.clone(),
            extension.to_string(),
            track.id.clone(),
        );
    }

    let document = LibraryTrackDocument {
        id: upload.id.clone(),
        user_id: caller.user_id.clone(),
        track_id: track.id.clone(),
        title: track.title.clone(),
        artist: track.artist.clone(),
        album: track.album.clone(),
        album_artist: track.album_artist.clone(),
        genre: track.genre.clone(),
        composer: track.composer.clone(),
        year: None,
        duration: track.duration,
        album_art: track.album_art.clone(),
        r2_key: key,
        mime_type: mime.to_string(),
        file_size: stored.len() as i64,
        original_filename: Some(job.filename.clone()),
        uploaded_at: upload.uploaded_at.timestamp_millis(),
        mb_id: track.mb_id.clone(),
        track_number: track.track_number,
        disc_number: track.disc_number,
    };
    let index = state.index.clone();
    tokio::spawn(async move {
        if let Err(err) = index.upsert(&document).await {
            tracing::warn!(error = %err, "typesense index failed");
        }
    });

    Ok(accepted(upload.id, track))
}

fn accepted(upload_id: String, track: crate::catalogue::CatalogueTrack) -> Json<UploadAccepted> {
    Json(UploadAccepted {
        upload_id,
        track_id: track.id,
        track: TrackSummary {
            title: track.title,
            artist: track.artist,
            album: track.album,
            duration: track.duration,
            genre: track.genre,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_keys_are_user_scoped_content_hashes() {
        let key = storage_key("user_1", b"abc", "mp3");
        assert_eq!(
            key,
            "music/user_1/ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.mp3"
        );
    }

    #[test]
    fn a_rejected_catalogue_write_keeps_the_api_error_shape() {
        let err = catalogue_error(CatalogueError::Rejected {
            status: 422,
            body: r#"{"error":"PdsSessionExpired","message":"Sign in again"}"#.into(),
        });
        assert_eq!(err.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(err.code, "PdsSessionExpired");
        assert_eq!(err.message, "Sign in again");
    }
}
