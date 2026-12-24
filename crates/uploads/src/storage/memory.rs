//! Records every put for the route tests.

use super::{Destination, ObjectError, Objects};
use anyhow::Result;
use async_trait::async_trait;
use std::sync::Mutex;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Put {
    pub bucket: String,
    pub key: String,
    pub mime: String,
    pub size: usize,
    pub metadata: Vec<(String, String)>,
}

#[derive(Default)]
pub struct MemoryObjects {
    pub puts: Mutex<Vec<Put>>,
    /// Base URL presigned GETs point at (a test server).
    pub presign_base: Mutex<String>,
    pub fail_audio: Mutex<Option<String>>,
}

impl MemoryObjects {
    pub fn puts(&self) -> Vec<Put> {
        self.puts.lock().unwrap().clone()
    }
}

#[async_trait]
impl Objects for MemoryObjects {
    async fn put_cover(&self, key: &str, bytes: &[u8], mime: &str) -> Result<()> {
        self.puts.lock().unwrap().push(Put {
            bucket: "covers".into(),
            key: key.into(),
            mime: mime.into(),
            size: bytes.len(),
            metadata: Vec::new(),
        });
        Ok(())
    }

    async fn put_audio(
        &self,
        destination: Destination<'_>,
        key: &str,
        bytes: &[u8],
        mime: &str,
        metadata: &[(&str, String)],
    ) -> Result<(), ObjectError> {
        if let Some(message) = self.fail_audio.lock().unwrap().clone() {
            return Err(ObjectError::S3(message));
        }
        let bucket = match destination {
            Destination::Managed => "managed".to_string(),
            Destination::Provider(p) => format!("provider:{}", p.id),
        };
        self.puts.lock().unwrap().push(Put {
            bucket,
            key: key.into(),
            mime: mime.into(),
            size: bytes.len(),
            metadata: metadata
                .iter()
                .map(|(k, v)| (k.to_string(), v.clone()))
                .collect(),
        });
        Ok(())
    }

    async fn presign_managed_get(&self, key: &str, _expires_secs: u32) -> Result<String> {
        Ok(format!("{}/{key}", self.presign_base.lock().unwrap()))
    }
}
