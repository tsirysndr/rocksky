//! Playback of uploaded tracks: a token for players that cannot send headers,
//! and a range-aware proxy of the object in the managed bucket.

use crate::auth;
use crate::error::ApiError;
use crate::state::AppState;
use crate::tokens;
use axum::body::Body;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use serde_json::json;

const CORS: [(&str, &str); 3] = [
    ("Access-Control-Allow-Origin", "*"),
    ("Access-Control-Allow-Headers", "Range, Authorization"),
    (
        "Access-Control-Expose-Headers",
        "Content-Range, Content-Length, Accept-Ranges",
    ),
];

#[derive(Deserialize)]
pub struct TokenQuery {
    pub purpose: Option<String>,
}

pub async fn token(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<TokenQuery>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let caller =
        auth::authenticate(state.store.as_ref(), &state.config.jwt_secret, &headers).await?;
    let token = tokens::new_token();
    let ttl = tokens::ttl_for(query.purpose.as_deref());
    state.tokens.put(&token, ttl, &caller.user_id).await?;
    Ok(Json(json!({ "token": token, "expiresIn": ttl })))
}

pub async fn options() -> Response {
    let mut response = StatusCode::NO_CONTENT.into_response();
    let headers = response.headers_mut();
    for (name, value) in CORS {
        headers.insert(name, HeaderValue::from_static(value));
    }
    headers.insert(
        "Access-Control-Allow-Methods",
        HeaderValue::from_static("GET, OPTIONS"),
    );
    headers.insert("Access-Control-Max-Age", HeaderValue::from_static("86400"));
    response
}

#[derive(Deserialize)]
pub struct StreamQuery {
    pub token: Option<String>,
}

async fn user_id(
    state: &AppState,
    headers: &HeaderMap,
    token: Option<&str>,
) -> Result<String, ApiError> {
    match token.filter(|t| !t.is_empty()) {
        None => Ok(
            auth::authenticate(state.store.as_ref(), &state.config.jwt_secret, headers)
                .await?
                .user_id,
        ),
        Some(token) => {
            let id = state
                .tokens
                .get(token)
                .await?
                .ok_or_else(|| ApiError::unauthorized("Unauthorized"))?;
            if !state.store.user_exists(&id).await? {
                return Err(ApiError::unauthorized("Unauthorized"));
            }
            Ok(id)
        }
    }
}

/// The headers a stream response carries, from what the object store said.
pub fn response_headers(
    mime: &str,
    content_length: Option<&str>,
    content_range: Option<&str>,
) -> HeaderMap {
    let mut headers = HeaderMap::new();
    if let Ok(value) = HeaderValue::from_str(mime) {
        headers.insert(header::CONTENT_TYPE, value);
    }
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, max-age=3600"),
    );
    for (name, value) in CORS {
        headers.insert(name, HeaderValue::from_static(value));
    }
    if let Some(value) = content_length.and_then(|v| HeaderValue::from_str(v).ok()) {
        headers.insert(header::CONTENT_LENGTH, value);
    }
    if let Some(value) = content_range.and_then(|v| HeaderValue::from_str(v).ok()) {
        headers.insert(header::CONTENT_RANGE, value);
    }
    headers
}

/// 206 only when a range was asked for and the store honoured it.
pub fn response_status(requested_range: bool, upstream: u16) -> StatusCode {
    match (requested_range, upstream) {
        (true, 206) => StatusCode::PARTIAL_CONTENT,
        (_, 416) => StatusCode::RANGE_NOT_SATISFIABLE,
        _ => StatusCode::OK,
    }
}

pub async fn stream(
    State(state): State<AppState>,
    Path(id): Path<String>,
    headers: HeaderMap,
    Query(query): Query<StreamQuery>,
) -> Result<Response, ApiError> {
    let user_id = user_id(&state, &headers, query.token.as_deref()).await?;
    let object = state
        .store
        .upload_object(&id, &user_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Upload not found"))?;

    let url = state
        .objects
        .presign_managed_get(&object.r2_key, 300)
        .await?;
    let mut request = state.http.get(url);
    let range = headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .filter(|v| !v.is_empty());
    if let Some(range) = range {
        request = request.header(header::RANGE, range);
    }
    let upstream = request
        .send()
        .await
        .map_err(|err| ApiError::upstream(format!("Stream unavailable: {err}")))?;
    let status = upstream.status().as_u16();
    if status != 200 && status != 206 && status != 416 {
        tracing::warn!(status, key = %object.r2_key, "object store refused the stream");
        return Err(ApiError::upstream("Stream unavailable"));
    }

    let mime = if object.mime_type.is_empty() {
        upstream
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("audio/mpeg")
            .to_string()
    } else {
        object.mime_type.clone()
    };
    let content_length = upstream
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let content_range = upstream
        .headers()
        .get(header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    let mut response = Response::new(Body::from_stream(upstream.bytes_stream()));
    *response.status_mut() = response_status(range.is_some(), status);
    *response.headers_mut() =
        response_headers(&mime, content_length.as_deref(), content_range.as_deref());
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn partial_content_needs_both_a_request_and_an_upstream_range() {
        assert_eq!(response_status(true, 206), StatusCode::PARTIAL_CONTENT);
        assert_eq!(response_status(false, 200), StatusCode::OK);
        assert_eq!(response_status(true, 200), StatusCode::OK);
        assert_eq!(
            response_status(true, 416),
            StatusCode::RANGE_NOT_SATISFIABLE
        );
    }

    #[test]
    fn stream_headers_expose_what_players_need() {
        let headers = response_headers("audio/flac", Some("10"), Some("bytes 0-9/100"));
        assert_eq!(headers[header::CONTENT_TYPE], "audio/flac");
        assert_eq!(headers[header::CONTENT_LENGTH], "10");
        assert_eq!(headers[header::CONTENT_RANGE], "bytes 0-9/100");
        assert_eq!(headers[header::ACCEPT_RANGES], "bytes");
        assert_eq!(headers["Access-Control-Allow-Origin"], "*");
        assert!(headers["Access-Control-Expose-Headers"]
            .to_str()
            .unwrap()
            .contains("Content-Range"));
    }
}
