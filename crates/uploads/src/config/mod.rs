//! Configuration from the same environment the Gleam API reads, so one
//! Doppler config serves both.

use anyhow::{anyhow, Context, Result};
use std::net::SocketAddr;

#[derive(Clone, Debug)]
pub struct S3Config {
    pub endpoint: String,
    pub region: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub bucket: String,
    pub covers_bucket: String,
}

#[derive(Clone, Debug)]
pub struct TypesenseConfig {
    pub host: String,
    pub port: u16,
    pub protocol: String,
    pub api_key: String,
}

impl TypesenseConfig {
    pub fn url(&self, path: &str) -> String {
        format!("{}://{}:{}{}", self.protocol, self.host, self.port, path)
    }
}

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: SocketAddr,
    pub database_url: String,
    pub redis_url: String,
    pub jwt_secret: String,
    pub storage_encryption_key: String,
    pub s3: S3Config,
    pub cdn_url: String,
    pub typesense: TypesenseConfig,
    /// Base URL of the Gleam API that owns the catalogue.
    pub api_url: String,
    pub max_attempts: i64,
    pub queue_dir: std::path::PathBuf,
    pub max_file_bytes: usize,
}

pub const DEFAULT_MAX_FILE_BYTES: usize = 512 * 1024 * 1024;

impl Config {
    pub fn from_env() -> Result<Self> {
        Self::from_lookup(|name| std::env::var(name).ok())
    }

    /// Builds the configuration from any name → value lookup, so tests can
    /// drive it without touching the process environment.
    pub fn from_lookup(get: impl Fn(&str) -> Option<String>) -> Result<Self> {
        let var = |name: &str| get(name).filter(|value| !value.trim().is_empty());
        let required = |name: &str| var(name).ok_or_else(|| anyhow!("{name} is not set"));
        let or = |name: &str, default: &str| var(name).unwrap_or_else(|| default.to_string());

        let bind = or("UPLOADS_BIND", "127.0.0.1:18100")
            .parse()
            .context("UPLOADS_BIND is not host:port")?;
        let database_url = var("UPLOADS_DATABASE_URL")
            .or_else(|| var("XATA_WRITE_POSTGRES_URL"))
            .or_else(|| var("XATA_POSTGRES_URL"))
            .ok_or_else(|| anyhow!("XATA_POSTGRES_URL is not set"))?;
        let max_file_bytes = match var("UPLOADS_MAX_BYTES") {
            Some(value) => value.parse().context("UPLOADS_MAX_BYTES is not a number")?,
            None => DEFAULT_MAX_FILE_BYTES,
        };
        let typesense_port = or("TYPESENSE_PORT", "8108")
            .parse()
            .context("TYPESENSE_PORT is not a number")?;

        let max_attempts = or("UPLOADS_MAX_ATTEMPTS", "20")
            .parse()
            .context("UPLOADS_MAX_ATTEMPTS must be a positive integer")?;
        anyhow::ensure!(max_attempts > 0, "UPLOADS_MAX_ATTEMPTS must be positive");
        Ok(Self {
            max_attempts,
            bind,
            database_url,
            redis_url: or("REDIS_URL", "redis://localhost:6379"),
            jwt_secret: required("JWT_SECRET")?,
            storage_encryption_key: required("STORAGE_ENCRYPTION_KEY")?,
            s3: S3Config {
                endpoint: required("S3_ENDPOINT")?,
                region: or("S3_REGION", "auto"),
                access_key_id: required("S3_ACCESS_KEY_ID")?,
                secret_access_key: required("S3_SECRET_ACCESS_KEY")?,
                bucket: or("S3_BUCKET_NAME", "rocksky-library"),
                covers_bucket: or("S3_COVERS_BUCKET_NAME", "rocksky"),
            },
            cdn_url: or("CDN_URL", "https://cdn.rocksky.app")
                .trim_end_matches('/')
                .to_string(),
            typesense: TypesenseConfig {
                host: or("TYPESENSE_HOST", "localhost"),
                port: typesense_port,
                protocol: or("TYPESENSE_PROTOCOL", "http"),
                api_key: required("TYPESENSE_API_KEY")?,
            },
            api_url: or("ROCKSKY_API_URL", "https://api.rocksky.app")
                .trim_end_matches('/')
                .to_string(),
            queue_dir: or("UPLOADS_QUEUE_DIR", "rocksky-upload-queue").into(),
            max_file_bytes,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn minimal() -> HashMap<&'static str, &'static str> {
        HashMap::from([
            ("XATA_POSTGRES_URL", "postgres://x@127.0.0.1:6432/xata"),
            ("JWT_SECRET", "s"),
            ("STORAGE_ENCRYPTION_KEY", "k"),
            ("S3_ENDPOINT", "https://r2.example"),
            ("S3_ACCESS_KEY_ID", "a"),
            ("S3_SECRET_ACCESS_KEY", "b"),
            ("TYPESENSE_API_KEY", "t"),
        ])
    }

    #[test]
    fn defaults_match_the_api() {
        let env = minimal();
        let config = Config::from_lookup(|k| env.get(k).map(|v| v.to_string())).unwrap();
        assert_eq!(config.bind.to_string(), "127.0.0.1:18100");
        assert_eq!(config.s3.bucket, "rocksky-library");
        assert_eq!(config.s3.covers_bucket, "rocksky");
        assert_eq!(config.s3.region, "auto");
        assert_eq!(config.cdn_url, "https://cdn.rocksky.app");
        assert_eq!(config.typesense.url("/x"), "http://localhost:8108/x");
        assert_eq!(config.api_url, "https://api.rocksky.app");
        assert_eq!(config.max_file_bytes, DEFAULT_MAX_FILE_BYTES);
    }

    #[test]
    fn the_write_url_wins_over_the_generic_one() {
        let mut env = minimal();
        env.insert("XATA_WRITE_POSTGRES_URL", "postgres://w@host/xata");
        let config = Config::from_lookup(|k| env.get(k).map(|v| v.to_string())).unwrap();
        assert_eq!(config.database_url, "postgres://w@host/xata");
    }

    #[test]
    fn a_missing_secret_is_named() {
        let mut env = minimal();
        env.remove("JWT_SECRET");
        let err = Config::from_lookup(|k| env.get(k).map(|v| v.to_string())).unwrap_err();
        assert!(err.to_string().contains("JWT_SECRET"), "{err}");
    }

    #[test]
    fn trailing_slashes_are_trimmed() {
        let mut env = minimal();
        env.insert("ROCKSKY_API_URL", "http://100.74.152.41:18000/");
        env.insert("CDN_URL", "https://cdn.example/");
        let config = Config::from_lookup(|k| env.get(k).map(|v| v.to_string())).unwrap();
        assert_eq!(config.api_url, "http://100.74.152.41:18000");
        assert_eq!(config.cdn_url, "https://cdn.example");
    }
}
