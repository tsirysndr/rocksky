//! The HTTP contract, end to end against in-memory stand-ins and the real
//! audio fixtures `crates/audio` ships.

use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use axum::Router;
use http_body_util::BodyExt;
use rocksky_uploads::auth::{self, Claims, ACCESS_TOKEN_TYPE};
use rocksky_uploads::catalogue::memory::MemoryCatalogue;
use rocksky_uploads::catalogue::CatalogueTrack;
use rocksky_uploads::config::Config;
use rocksky_uploads::state::AppState;
use rocksky_uploads::storage::memory::MemoryObjects;
use rocksky_uploads::store::memory::MemoryStore;
use rocksky_uploads::store::{NewUpload, ProviderRow, Store};
use rocksky_uploads::tokens::memory::MemoryTokens;
use rocksky_uploads::typesense::memory::MemoryIndex;
use std::collections::HashMap;
use std::sync::Arc;
use tower::ServiceExt;

const SECRET: &str = "test-secret";
const DID: &str = "did:plc:alice";
const USER: &str = "user_alice";

struct Harness {
    app: Router,
    dir: tempfile::TempDir,
    state: AppState,
    store: Arc<MemoryStore>,
    objects: Arc<MemoryObjects>,
    catalogue: Arc<MemoryCatalogue>,
    tokens: Arc<MemoryTokens>,
    index: Arc<MemoryIndex>,
}

fn config() -> Config {
    let env = HashMap::from([
        ("XATA_POSTGRES_URL", "postgres://x@127.0.0.1/xata"),
        ("JWT_SECRET", SECRET),
        (
            "STORAGE_ENCRYPTION_KEY",
            "abababababababababababababababababababababababababababababababab",
        ),
        ("S3_ENDPOINT", "https://r2.example"),
        ("S3_ACCESS_KEY_ID", "a"),
        ("S3_SECRET_ACCESS_KEY", "b"),
        ("TYPESENSE_API_KEY", "t"),
        ("CDN_URL", "https://cdn.test"),
    ]);
    Config::from_lookup(|k| env.get(k).map(|v| v.to_string())).unwrap()
}

fn indexed_track() -> CatalogueTrack {
    serde_json::from_value(serde_json::json!({
        "id": "track_1", "title": "Fixture Song", "artist": "Fixture Artist",
        "album": "Fixture Album", "albumArtist": "Fixture Album Artist", "duration": 1000,
        "genre": "Test", "albumArt": "https://cdn.test/covers/x.jpg",
        "key": "Am", "bpm": 120.0, "acoustidFingerprint": "AQ"
    }))
    .unwrap()
}

async fn harness() -> Harness {
    let dir = tempfile::tempdir().unwrap();
    let mut config = config();
    config.max_attempts = 2;
    config.queue_dir = dir.path().into();
    let store = Arc::new(MemoryStore::with_user(DID, USER));
    let objects = Arc::new(MemoryObjects::default());
    let catalogue = Arc::new(MemoryCatalogue::returning(indexed_track()));
    let tokens = Arc::new(MemoryTokens::default());
    let index = Arc::new(MemoryIndex::default());
    let state = AppState {
        config: Arc::new(config),
        store: store.clone(),
        objects: objects.clone(),
        catalogue: catalogue.clone(),
        tokens: tokens.clone(),
        index: index.clone(),
        http: reqwest::Client::new(),
    };
    Harness {
        app: rocksky_uploads::router(state.clone()).await.unwrap(),
        dir,
        state,
        store,
        objects,
        catalogue,
        tokens,
        index,
    }
}

fn session_token() -> String {
    auth::mint(
        SECRET,
        &Claims {
            did: Some(DID.into()),
            ..Default::default()
        },
    )
}

fn fixture(name: &str) -> Vec<u8> {
    std::fs::read(format!(
        "{}/../audio/tests/fixtures/{name}",
        env!("CARGO_MANIFEST_DIR")
    ))
    .expect("fixture")
}

fn multipart(parts: &[(&str, Option<&str>, &[u8])]) -> (String, Vec<u8>) {
    let boundary = "----rockskytestboundary";
    let mut body = Vec::new();
    for (name, filename, content) in parts {
        body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
        match filename {
            Some(filename) => body.extend_from_slice(
                format!(
                    "Content-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\n\
                     Content-Type: application/octet-stream\r\n\r\n"
                )
                .as_bytes(),
            ),
            None => body.extend_from_slice(
                format!("Content-Disposition: form-data; name=\"{name}\"\r\n\r\n").as_bytes(),
            ),
        }
        body.extend_from_slice(content);
        body.extend_from_slice(b"\r\n");
    }
    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    (format!("multipart/form-data; boundary={boundary}"), body)
}

async fn post_upload(
    app: &Router,
    token: Option<&str>,
    parts: &[(&str, Option<&str>, &[u8])],
) -> (StatusCode, serde_json::Value) {
    let (status, body) = submit(app, token, parts).await;
    if !status.is_success() {
        return (status, body);
    }
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "queued");
    wait_for_job(app, token.unwrap(), body["statusUrl"].as_str().unwrap()).await
}

async fn get_job(app: &Router, token: &str, url: &str) -> (StatusCode, serde_json::Value) {
    let response = app
        .clone()
        .oneshot(
            Request::get(url)
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap())
}

async fn wait_for_job(app: &Router, token: &str, url: &str) -> (StatusCode, serde_json::Value) {
    tokio::time::timeout(std::time::Duration::from_secs(20), async {
        loop {
            let result = get_job(app, token, url).await;
            if result.0 != StatusCode::ACCEPTED {
                return result;
            }
            tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        }
    })
    .await
    .expect("job timed out")
}

async fn submit(
    app: &Router,
    token: Option<&str>,
    parts: &[(&str, Option<&str>, &[u8])],
) -> (StatusCode, serde_json::Value) {
    let (content_type, body) = multipart(parts);
    let mut request = Request::post("/uploads/track").header(header::CONTENT_TYPE, content_type);
    if let Some(token) = token {
        request = request.header(header::AUTHORIZATION, format!("Bearer {token}"));
    }
    let response = app
        .clone()
        .oneshot(request.body(Body::from(body)).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
    (status, json)
}

#[tokio::test]
async fn uploading_requires_authentication() {
    let h = harness().await;
    let (status, body) = post_upload(&h.app, None, &[("file", Some("a.mp3"), b"ID3\x04")]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "Unauthorized");
}

#[tokio::test]
async fn an_anonymous_post_without_a_body_is_still_a_401() {
    let h = harness().await;
    let response = h
        .app
        .clone()
        .oneshot(Request::post("/uploads/track").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn a_signed_in_post_without_multipart_is_a_400() {
    let h = harness().await;
    let response = h
        .app
        .clone()
        .oneshot(
            Request::post("/uploads/track")
                .header(header::AUTHORIZATION, format!("Bearer {}", session_token()))
                .body(Body::from("not a form"))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let body: serde_json::Value =
        serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(body["error"], "INVALID_FORM");
}

#[tokio::test]
async fn a_revoked_access_token_is_refused_but_a_live_one_works() {
    let h = harness().await;
    let claims = Claims {
        did: Some(DID.into()),
        jti: Some("jti_1".into()),
        token_type: Some(ACCESS_TOKEN_TYPE.into()),
        ..Default::default()
    };
    let token = auth::mint(SECRET, &claims);
    let (status, body) = post_upload(&h.app, Some(&token), &[("other", None, b"x")]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["message"], "Access token revoked");

    h.store.add_token("jti_1");
    let (status, body) = post_upload(&h.app, Some(&token), &[("other", None, b"x")]).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
    assert_eq!(body["error"], "NO_FILE");
}

#[tokio::test]
async fn an_unknown_account_cannot_upload() {
    let h = harness().await;
    let token = auth::mint(
        SECRET,
        &Claims {
            did: Some("did:plc:stranger".into()),
            ..Default::default()
        },
    );
    let (status, _) = post_upload(&h.app, Some(&token), &[("file", Some("a.mp3"), b"ID3")]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn a_request_with_no_file_is_rejected() {
    let h = harness().await;
    let (status, body) =
        post_upload(&h.app, Some(&session_token()), &[("other", None, b"x")]).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"], "NO_FILE");
    assert_eq!(body["message"], "No file provided");
}

#[tokio::test]
async fn a_non_audio_file_is_refused_whatever_its_name() {
    let h = harness().await;
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[(
            "file",
            Some("song.mp3"),
            &[0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10],
        )],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"], "INVALID_FORMAT");
    assert!(body["message"].as_str().unwrap().contains("MP3"));
    assert!(h.objects.puts().is_empty());
}

#[tokio::test]
async fn audio_shaped_rubbish_reports_a_parse_failure() {
    let h = harness().await;
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[(
            "file",
            Some("song.mp3"),
            b"ID3\x04\x00\x00\x00\x00\x00\x00rubbish",
        )],
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(
        matches!(
            body["error"].as_str(),
            Some("METADATA_PARSE_FAILED") | Some("NO_TAGS") | Some("INCOMPLETE_METADATA")
        ),
        "{body}"
    );
    assert!(h.store.uploads().is_empty());
}

#[tokio::test]
async fn an_untagged_file_is_told_to_tag_first() {
    let h = harness().await;
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("untagged.mp3"), &fixture("untagged.mp3"))],
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    assert_eq!(body["error"], "NO_TAGS");
    assert!(
        h.catalogue.calls().is_empty(),
        "nothing reached the catalogue"
    );
}

#[tokio::test]
async fn a_partially_tagged_file_names_the_missing_fields() {
    let h = harness().await;
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("partial.mp3"), &fixture("partial.mp3"))],
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    assert_eq!(body["error"], "INCOMPLETE_METADATA");
    let missing = body["missingFields"].as_array().expect("missingFields");
    assert!(!missing.is_empty());
    assert!(body["message"]
        .as_str()
        .unwrap()
        .starts_with("Missing required tags: "));
}

#[tokio::test]
async fn a_tagged_file_is_stored_catalogued_and_indexed() {
    let h = harness().await;
    let file = fixture("tagged.mp3");
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[
            ("file", Some("Fixture Song.mp3"), &file),
            ("storage_provider_id", None, b""),
        ],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["uploadId"], "upload_1");
    assert_eq!(body["trackId"], "track_1");
    assert_eq!(body["track"]["title"], "Fixture Song");
    assert_eq!(body["track"]["duration"], 1000);
    assert_eq!(body["track"]["genre"], "Test");

    // The catalogue was asked with the uploader's own token and the cover URL.
    let calls = h.catalogue.calls();
    assert_eq!(calls.len(), 1);
    let (bearer, input) = &calls[0];
    assert_eq!(bearer, &session_token());
    assert_eq!(input.title, "Fixture Song");
    assert_eq!(input.album_artist, "Fixture Album Artist");
    assert!(input
        .album_art
        .as_deref()
        .unwrap()
        .starts_with("https://cdn.test/covers/"));

    // Cover then audio, under a user-scoped content hash, with the API's
    // object metadata.
    let puts = h.objects.puts();
    assert_eq!(puts.len(), 2, "{puts:?}");
    assert_eq!(puts[0].bucket, "covers");
    assert!(puts[0].key.starts_with("covers/"));
    assert_eq!(puts[1].bucket, "managed");
    assert!(puts[1].key.starts_with(&format!("music/{USER}/")));
    assert!(puts[1].key.ends_with(".mp3"));
    assert_eq!(puts[1].mime, "audio/mpeg");
    assert!(puts[1]
        .metadata
        .contains(&("userId".to_string(), USER.to_string())));
    assert!(puts[1].metadata.contains(&(
        "originalFilename".to_string(),
        "Fixture%20Song.mp3".to_string()
    )));

    let uploads = h.store.uploads();
    assert_eq!(uploads.len(), 1);
    let (id, row) = &uploads[0];
    assert_eq!(id, "upload_1");
    assert_eq!(row.track_id, "track_1");
    assert_eq!(row.r2_key, puts[1].key);
    assert_eq!(row.file_size as usize, puts[1].size);
    assert_eq!(row.original_filename, "Fixture Song.mp3");
    assert_eq!(row.storage_provider_id, None);

    // The search document is written off the response path.
    for _ in 0..50 {
        if !h.index.documents().is_empty() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    let docs = h.index.documents();
    assert_eq!(docs.len(), 1);
    assert_eq!(docs[0].id, "upload_1");
    assert_eq!(docs[0].r2_key, puts[1].key);
    assert_eq!(docs[0].album_artist, "Fixture Album Artist");
}

#[tokio::test]
async fn the_same_bytes_twice_is_a_conflict_that_names_the_first_upload() {
    let h = harness().await;
    let file = fixture("tagged.mp3");
    let (first, _) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("a.mp3"), &file)],
    )
    .await;
    assert_eq!(first, StatusCode::OK);
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("b.mp3"), &file)],
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"], "DUPLICATE_FILE");
    assert_eq!(body["uploadId"], "upload_1");
    assert_eq!(h.store.uploads().len(), 1);
    assert_eq!(
        h.catalogue.calls().len(),
        1,
        "the duplicate never reached the catalogue"
    );
}

#[tokio::test]
async fn a_bring_your_own_bucket_is_used_when_named() {
    let h = harness().await;
    h.store.add_provider(
        USER,
        ProviderRow {
            id: "prov_1".into(),
            endpoint: "https://s3.example".into(),
            region: "auto".into(),
            bucket: "mine".into(),
            access_key: "enc".into(),
            secret_key: "enc".into(),
        },
    );
    let file = fixture("tagged.mp3");
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[
            ("file", Some("a.mp3"), &file),
            ("storage_provider_id", None, b"prov_1"),
        ],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let puts = h.objects.puts();
    assert_eq!(puts[1].bucket, "provider:prov_1");
    assert_eq!(
        h.store.uploads()[0].1.storage_provider_id.as_deref(),
        Some("prov_1")
    );
}

#[tokio::test]
async fn an_unknown_provider_fails_before_anything_is_written() {
    let h = harness().await;
    let file = fixture("tagged.mp3");
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[
            ("file", Some("a.mp3"), &file),
            ("storage_provider_id", None, b"nope"),
        ],
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "{body}");
    assert!(h.catalogue.calls().is_empty());
    assert!(h.objects.puts().is_empty());
    assert!(h.store.uploads().is_empty());
}

#[tokio::test]
async fn a_storage_failure_is_reported_and_leaves_no_row() {
    let h = harness().await;
    *h.objects.fail_audio.lock().unwrap() = Some("Storage unavailable".into());
    let file = fixture("tagged.mp3");
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("a.mp3"), &file)],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_GATEWAY, "{body}");
    assert_eq!(body["error"], "UPSTREAM_FAILURE");
    assert_eq!(body["message"], "Storage unavailable");
    assert_eq!(body["attempts"], 2);
    assert_eq!(h.catalogue.calls().len(), 1);
    assert!(h.store.uploads().is_empty());
}

#[tokio::test]
async fn a_catalogue_rejection_is_passed_through() {
    let h = harness().await;
    *h.catalogue.fail.lock().unwrap() =
        Some(rocksky_uploads::catalogue::CatalogueError::Rejected {
            status: 422,
            body: r#"{"error":"PdsSessionExpired","message":"Please sign in again"}"#.into(),
        });
    let file = fixture("tagged.mp3");
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("a.mp3"), &file)],
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    assert_eq!(body["attempts"], 1);
    assert_eq!(body["error"], "PdsSessionExpired");
    assert_eq!(body["message"], "Please sign in again");
    assert_eq!(h.objects.puts().len(), 1, "only the cover was stored");
    assert!(h.store.uploads().is_empty());
}

/// A stand-in for the object store behind a presigned URL: serves a fixed
/// body and honours a single byte range.
async fn object_server(body: &'static [u8]) -> String {
    use axum::extract::Request as AxumRequest;
    use axum::response::IntoResponse;
    use axum::routing::get;

    let app = Router::new().route(
        "/{*key}",
        get(move |request: AxumRequest| async move {
            let range = request
                .headers()
                .get(header::RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.strip_prefix("bytes="))
                .map(str::to_string);
            match range {
                Some(range) => {
                    let (start, end) = range.split_once('-').unwrap();
                    let start: usize = start.parse().unwrap();
                    let end: usize = end.parse().unwrap_or(body.len() - 1);
                    (
                        StatusCode::PARTIAL_CONTENT,
                        [
                            (header::CONTENT_TYPE, "application/octet-stream".to_string()),
                            (
                                header::CONTENT_RANGE,
                                format!("bytes {start}-{end}/{}", body.len()),
                            ),
                        ],
                        body[start..=end].to_vec(),
                    )
                        .into_response()
                }
                None => (
                    StatusCode::OK,
                    [(header::CONTENT_TYPE, "application/octet-stream".to_string())],
                    body.to_vec(),
                )
                    .into_response(),
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    format!("http://{address}")
}

async fn seed_upload(store: &MemoryStore) -> String {
    store
        .insert_upload(&NewUpload {
            user_id: USER.into(),
            track_id: "track_1".into(),
            r2_key: "music/user_alice/abc.flac".into(),
            mime_type: "audio/flac".into(),
            file_size: 10,
            original_filename: "a.flac".into(),
            storage_provider_id: None,
            sample_rate: None,
        })
        .await
        .unwrap()
        .id
}

#[tokio::test]
async fn streaming_proxies_the_object_with_range_support() {
    let h = harness().await;
    let base = object_server(b"0123456789").await;
    *h.objects.presign_base.lock().unwrap() = base;
    let id = seed_upload(&h.store).await;

    let response = h
        .app
        .clone()
        .oneshot(
            Request::get(format!("/uploads/{id}/stream"))
                .header(header::AUTHORIZATION, format!("Bearer {}", session_token()))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "audio/flac");
    assert_eq!(response.headers()[header::ACCEPT_RANGES], "bytes");
    assert_eq!(response.headers()["Access-Control-Allow-Origin"], "*");
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(&bytes[..], b"0123456789");

    let response = h
        .app
        .clone()
        .oneshot(
            Request::get(format!("/uploads/{id}/stream"))
                .header(header::AUTHORIZATION, format!("Bearer {}", session_token()))
                .header(header::RANGE, "bytes=2-5")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(response.headers()[header::CONTENT_RANGE], "bytes 2-5/10");
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(&bytes[..], b"2345");
}

#[tokio::test]
async fn a_stream_token_stands_in_for_the_bearer() {
    let h = harness().await;
    let base = object_server(b"abc").await;
    *h.objects.presign_base.lock().unwrap() = base;
    let id = seed_upload(&h.store).await;

    let response = h
        .app
        .clone()
        .oneshot(
            Request::get("/uploads/stream-token?purpose=cast")
                .header(header::AUTHORIZATION, format!("Bearer {}", session_token()))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body: serde_json::Value =
        serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(body["expiresIn"], 86_400);
    let token = body["token"].as_str().unwrap().to_string();
    assert_eq!(h.tokens.entries.lock().unwrap()[&token].1, USER);

    let response = h
        .app
        .clone()
        .oneshot(
            Request::get(format!("/uploads/{id}/stream?token={token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    let response = h
        .app
        .clone()
        .oneshot(
            Request::get(format!("/uploads/{id}/stream?token=wrong"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn another_users_upload_is_not_found() {
    let h = harness().await;
    let id = seed_upload(&h.store).await;
    let other = auth::mint(
        SECRET,
        &Claims {
            did: Some("did:plc:bob".into()),
            ..Default::default()
        },
    );
    h.store
        .state
        .lock()
        .unwrap()
        .users
        .insert("did:plc:bob".into(), "user_bob".into());
    let response = h
        .app
        .clone()
        .oneshot(
            Request::get(format!("/uploads/{id}/stream"))
                .header(header::AUTHORIZATION, format!("Bearer {other}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn preflight_allows_range_requests() {
    let h = harness().await;
    let response = h
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("OPTIONS")
                .uri("/uploads/any/stream")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        response.headers()["Access-Control-Allow-Methods"],
        "GET, OPTIONS"
    );
    assert!(response.headers()["Access-Control-Allow-Headers"]
        .to_str()
        .unwrap()
        .contains("Range"));
}

#[tokio::test]
async fn an_interrupted_job_resumes_from_disk_and_only_the_owner_can_read_it() {
    let h = harness().await;
    let token = session_token();
    let db = sqlx::SqlitePool::connect_with(
        sqlx::sqlite::SqliteConnectOptions::new().filename(h.dir.path().join("jobs.sqlite3")),
    )
    .await
    .unwrap();
    // Simulate a process exit in the middle of an attempt.
    drop(h.app);
    // Let the previous worker finish its last idle query and release the spool.
    let lock = std::fs::File::open(h.dir.path().join("worker.lock")).unwrap();
    tokio::time::timeout(std::time::Duration::from_secs(3), async {
        while lock.try_lock().is_err() {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    let id = format!("incoming-{}", "a".repeat(32));
    std::fs::write(h.dir.path().join(&id), fixture("tagged.mp3")).unwrap();
    let encrypted =
        rocksky_uploads::crypto::encrypt_credential(&h.state.config.storage_encryption_key, &token)
            .unwrap();
    sqlx::query("INSERT INTO jobs(id,owner,token,filename,status,attempts) VALUES (?,?,?,'song.mp3','processing',1)")
        .bind(&id).bind(USER).bind(encrypted).execute(&db).await.unwrap();
    drop(lock);
    let app = rocksky_uploads::router(h.state.clone()).await.unwrap();
    assert!(rocksky_uploads::router(h.state.clone()).await.is_err());
    let url = format!("/uploads/jobs/{id}");
    let (code, body) = wait_for_job(&app, &token, &url).await;
    assert_eq!(code, StatusCode::OK, "{body}");
    assert_eq!(body["attempts"], 2);
    assert_eq!(body["status"], "completed");
    assert_eq!(h.store.uploads().len(), 1);
    tokio::time::timeout(std::time::Duration::from_secs(3), async {
        while h.dir.path().join(&id).exists() {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    let remaining: i64 = sqlx::query_scalar("SELECT COUNT(token) FROM jobs")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(remaining, 0);
    h.store
        .state
        .lock()
        .unwrap()
        .users
        .insert("did:plc:bob".into(), "bob".into());
    let other = auth::mint(
        SECRET,
        &Claims {
            did: Some("did:plc:bob".into()),
            ..Default::default()
        },
    );
    assert_eq!(get_job(&app, &other, &url).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn brief_database_outages_do_not_drop_or_duplicate_a_track() {
    let h = harness().await;
    h.store.state.lock().unwrap().fail_lookup = true;
    h.store.state.lock().unwrap().lose_insert_reply = true;
    let (status, body) = post_upload(
        &h.app,
        Some(&session_token()),
        &[("file", Some("a.mp3"), &fixture("tagged.mp3"))],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["attempts"], 2);
    assert_eq!(body["uploadId"], "upload_1");
    assert_eq!(h.store.uploads().len(), 1);
    assert_eq!(h.catalogue.calls().len(), 1);
    assert_eq!(h.objects.puts().len(), 2);
}

#[tokio::test]
async fn receipt_precedes_catalogue_recovery() {
    let h = harness().await;
    *h.catalogue.fail.lock().unwrap() = Some(
        rocksky_uploads::catalogue::CatalogueError::Unavailable("offline".into()),
    );
    let token = session_token();
    let (status, receipt) = submit(
        &h.app,
        Some(&token),
        &[("file", Some("a.mp3"), &fixture("tagged.mp3"))],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(receipt.get("uploadId").is_none());
    assert!(h
        .dir
        .path()
        .join(receipt["jobId"].as_str().unwrap())
        .exists());
    let url = receipt["statusUrl"].as_str().unwrap();
    assert_eq!(get_job(&h.app, &token, url).await.0, StatusCode::ACCEPTED);
    let (code, result) = wait_for_job(&h.app, &token, url).await;
    assert_eq!(code, StatusCode::OK, "{result}");
    assert_eq!(result["attempts"], 2);
    assert_eq!(h.store.uploads().len(), 1);
}

#[tokio::test]
async fn concurrent_submissions_and_lost_receipts_share_one_job() {
    let h = harness().await;
    let token = session_token();
    let file = fixture("tagged.mp3");
    let parts: &[(&str, Option<&str>, &[u8])] = &[
        ("request_id", None, b"retry-1"),
        ("file", Some("a.mp3"), &file),
    ];
    let send = || submit(&h.app, Some(&token), parts);
    let (first, second) = tokio::join!(send(), send());
    assert_eq!(first.0, StatusCode::OK);
    assert_eq!(first, second);
    let url = first.1["statusUrl"].as_str().unwrap();
    assert_eq!(wait_for_job(&h.app, &token, url).await.0, StatusCode::OK);
    assert_eq!(first, send().await);
    assert_eq!(h.store.uploads().len(), 1);
    assert_eq!(h.catalogue.calls().len(), 1);

    let other = submit(
        &h.app,
        Some(&token),
        &[
            ("request_id", None, b"retry-1"),
            ("file", Some("a.mp3"), b"ID3\x04"),
        ],
    )
    .await;
    assert_eq!(other.0, StatusCode::OK);
    assert_ne!(first.1["jobId"], other.1["jobId"]);
}
