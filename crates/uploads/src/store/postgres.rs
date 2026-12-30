use super::{NewUpload, ProviderRow, Store, StoredObject, UploadRow};
use anyhow::{Context, Result};
use async_trait::async_trait;
use chrono::NaiveDateTime;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::PgPool;
use std::str::FromStr;

pub struct PgStore {
    pool: PgPool,
}

impl PgStore {
    pub fn connect(url: &str) -> Result<Self> {
        let options = PgConnectOptions::from_str(url)
            .context("database URL")?
            .application_name("rocksky-uploads");
        let pool = PgPoolOptions::new()
            .max_connections(8)
            .connect_lazy_with(options);
        Ok(Self { pool })
    }

    pub fn pool(&self) -> &PgPool {
        &self.pool
    }
}

#[async_trait]
impl Store for PgStore {
    async fn access_token_exists(&self, jti: &str) -> Result<bool> {
        let exists: bool =
            sqlx::query_scalar("select exists(select 1 from access_tokens where jti = $1)")
                .bind(jti)
                .fetch_one(&self.pool)
                .await?;
        Ok(exists)
    }

    async fn user_id_by_did(&self, did: &str) -> Result<Option<String>> {
        Ok(
            sqlx::query_scalar("select xata_id from users where did = $1")
                .bind(did)
                .fetch_optional(&self.pool)
                .await?,
        )
    }

    async fn user_exists(&self, user_id: &str) -> Result<bool> {
        let exists: bool =
            sqlx::query_scalar("select exists(select 1 from users where xata_id = $1)")
                .bind(user_id)
                .fetch_one(&self.pool)
                .await?;
        Ok(exists)
    }

    async fn duplicate_upload(&self, user_id: &str, r2_key: &str) -> Result<Option<UploadRow>> {
        let row: Option<(String, NaiveDateTime)> = sqlx::query_as(
            "select xata_id, uploaded_at from user_uploads where user_id = $1 and r2_key = $2 limit 1",
        )
        .bind(user_id)
        .bind(r2_key)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.map(|(id, uploaded_at)| UploadRow {
            id,
            uploaded_at: uploaded_at.and_utc(),
        }))
    }

    async fn storage_provider(&self, user_id: &str, id: &str) -> Result<Option<ProviderRow>> {
        let row: Option<(String, String, String, String, String, String)> = sqlx::query_as(
            "select xata_id, endpoint, region, bucket, access_key, secret_key \
             from user_storage_providers where xata_id = $1 and user_id = $2",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.map(
            |(id, endpoint, region, bucket, access_key, secret_key)| ProviderRow {
                id,
                endpoint,
                region,
                bucket,
                access_key,
                secret_key,
            },
        ))
    }

    async fn insert_upload(&self, upload: &NewUpload) -> Result<UploadRow> {
        // The database xata_id() default can collide during batch uploads.
        let id = format!("rec_{}", xid::new());
        let (id, uploaded_at): (String, NaiveDateTime) = sqlx::query_as(
            "insert into user_uploads \
             (user_id, track_id, r2_key, mime_type, file_size, original_filename, \
              storage_provider_id, sample_rate, xata_id) \
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9) \
             returning xata_id, uploaded_at",
        )
        .bind(&upload.user_id)
        .bind(&upload.track_id)
        .bind(&upload.r2_key)
        .bind(&upload.mime_type)
        .bind(i32::try_from(upload.file_size).unwrap_or(i32::MAX))
        .bind(&upload.original_filename)
        .bind(&upload.storage_provider_id)
        .bind(upload.sample_rate.map(|rate| rate as i32))
        .bind(id)
        .fetch_one(&self.pool)
        .await?;
        Ok(UploadRow {
            id,
            uploaded_at: uploaded_at.and_utc(),
        })
    }

    async fn upload_object(&self, id: &str, user_id: &str) -> Result<Option<StoredObject>> {
        let row: Option<(String, String)> = sqlx::query_as(
            "select r2_key, mime_type from user_uploads where xata_id = $1 and user_id = $2",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.map(|(r2_key, mime_type)| StoredObject { r2_key, mime_type }))
    }

    async fn store_analysis(
        &self,
        track_id: &str,
        key: Option<&str>,
        bpm: Option<f32>,
        fingerprint: Option<&str>,
    ) -> Result<()> {
        sqlx::query(
            "update tracks set key = coalesce(key, $2), bpm = coalesce(bpm, $3), \
             acoustid_fingerprint = coalesce(acoustid_fingerprint, $4), \
             xata_updatedat = now() where xata_id = $1",
        )
        .bind(track_id)
        .bind(key)
        .bind(bpm)
        .bind(fingerprint)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
