//! Object storage: the instance's bucket, its covers bucket, and a user's own
//! bucket when the upload names a storage provider.

pub mod memory;
pub mod s3;

use crate::crypto::CryptoError;
use crate::store::ProviderRow;
use anyhow::Result;
use async_trait::async_trait;

pub use s3::S3Objects;

pub enum Destination<'a> {
    Managed,
    Provider(&'a ProviderRow),
}

#[derive(Debug, thiserror::Error)]
pub enum ObjectError {
    #[error("the stored credentials for storage provider {provider} could not be read: {source}")]
    Credentials {
        provider: String,
        #[source]
        source: CryptoError,
    },
    #[error("{0}")]
    S3(String),
    #[error("{0}")]
    Rejected(String),
}

#[async_trait]
pub trait Objects: Send + Sync {
    /// Stores album art in the covers bucket. Best effort for callers.
    async fn put_cover(&self, key: &str, bytes: &[u8], mime: &str) -> Result<()>;
    async fn put_audio(
        &self,
        destination: Destination<'_>,
        key: &str,
        bytes: &[u8],
        mime: &str,
        metadata: &[(&str, String)],
    ) -> Result<(), ObjectError>;
    /// A short-lived GET URL for an object in the managed bucket.
    async fn presign_managed_get(&self, key: &str, expires_secs: u32) -> Result<String>;
}
