use super::{Index, LibraryTrackDocument, COLLECTION};
use crate::config::TypesenseConfig;
use anyhow::{anyhow, Result};
use async_trait::async_trait;

pub struct TypesenseIndex {
    http: reqwest::Client,
    config: TypesenseConfig,
}

impl TypesenseIndex {
    pub fn new(http: reqwest::Client, config: TypesenseConfig) -> Self {
        Self { http, config }
    }
}

#[async_trait]
impl Index for TypesenseIndex {
    async fn upsert(&self, document: &LibraryTrackDocument) -> Result<()> {
        let url = self.config.url(&format!(
            "/collections/{COLLECTION}/documents?action=upsert"
        ));
        let response = self
            .http
            .post(url)
            .header("X-TYPESENSE-API-KEY", &self.config.api_key)
            .json(document)
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await?;
        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(anyhow!("typesense upsert failed ({status}): {body}"));
        }
        Ok(())
    }
}
