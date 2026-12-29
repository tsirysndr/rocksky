//! The upload and streaming routes of the Rocksky API, as a standalone
//! service.
//!
//! `POST /uploads/track` and `GET /uploads/:id/stream` move whole audio files,
//! so they run on the host with the fast link to object storage rather than
//! behind the main API. Route `GET /uploads/jobs/:id` to the same instance.
//!
//! The catalogue (the `tracks`/`albums`/`artists` rows and the records on the
//! user's PDS) is still written by the API: it owns the OAuth sessions, and a
//! DPoP-signed write is not reimplemented here. This service calls its
//! `POST /uploads/catalogue` with the uploader's own bearer token and receives
//! the indexed track back.
//!
//! Every outside dependency sits behind a trait (`Store`, `Objects`,
//! `Catalogue`, `Tokens`, `Index`) so the HTTP contract is tested with
//! in-memory stand-ins and real audio fixtures.

pub mod auth;
pub mod catalogue;
pub mod config;
pub mod crypto;
pub mod error;
pub mod ingest;
mod queue;
pub mod state;
pub mod storage;
pub mod store;
pub mod stream;
pub mod tokens;
pub mod typesense;

use axum::extract::DefaultBodyLimit;
use axum::routing::{get, post};
use axum::Router;
use state::AppState;

pub async fn router(state: AppState) -> anyhow::Result<Router> {
    let queue = queue::Queue::start(state.clone()).await?;
    // Multipart framing and the other form fields need a little room beyond
    // the file itself.
    let body_limit = state.config.max_file_bytes + 1024 * 1024;
    Ok(Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/uploads/track", post(ingest::upload_track))
        .route("/uploads/jobs/{id}", get(queue::status))
        .layer(axum::Extension(queue))
        .route("/uploads/stream-token", get(stream::token))
        .route(
            "/uploads/{id}/stream",
            get(stream::stream).options(stream::options),
        )
        .layer(DefaultBodyLimit::max(body_limit))
        .layer(tower_http::trace::TraceLayer::new_for_http())
        .with_state(state))
}
