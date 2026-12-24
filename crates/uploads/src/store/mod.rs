//! The database side of an upload, behind a trait so the routes are tested
//! without Postgres. Table names are unqualified: the `xata` role's search
//! path covers both the `public` and the `xata` schema, as it does for every
//! other service.

pub mod memory;
pub mod postgres;

use anyhow::Result;
use async_trait::async_trait;
use chrono::{DateTime, Utc};

pub use postgres::PgStore;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProviderRow {
    pub id: String,
    pub endpoint: String,
    pub region: String,
    pub bucket: String,
    pub access_key: String,
    pub secret_key: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewUpload {
    pub user_id: String,
    pub track_id: String,
    pub r2_key: String,
    pub mime_type: String,
    pub file_size: i64,
    pub original_filename: String,
    pub storage_provider_id: Option<String>,
    pub sample_rate: Option<i64>,
}

#[derive(Debug, Clone)]
pub struct UploadRow {
    pub id: String,
    pub uploaded_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredObject {
    pub r2_key: String,
    pub mime_type: String,
}

#[async_trait]
pub trait Store: Send + Sync {
    async fn access_token_exists(&self, jti: &str) -> Result<bool>;
    async fn user_id_by_did(&self, did: &str) -> Result<Option<String>>;
    async fn user_exists(&self, user_id: &str) -> Result<bool>;
    /// The id of an upload this user already made of exactly these bytes.
    async fn duplicate_upload(&self, user_id: &str, r2_key: &str) -> Result<Option<String>>;
    async fn storage_provider(&self, user_id: &str, id: &str) -> Result<Option<ProviderRow>>;
    async fn insert_upload(&self, upload: &NewUpload) -> Result<UploadRow>;
    async fn upload_object(&self, id: &str, user_id: &str) -> Result<Option<StoredObject>>;
    /// Fills key, tempo and fingerprint where they are still NULL.
    async fn store_analysis(
        &self,
        track_id: &str,
        key: Option<&str>,
        bpm: Option<f32>,
        fingerprint: Option<&str>,
    ) -> Result<()>;
}
