use super::{Catalogue, CatalogueError, CatalogueTrack, TrackInput};
use async_trait::async_trait;

pub struct ApiCatalogue {
    http: reqwest::Client,
    base_url: String,
}

impl ApiCatalogue {
    pub fn new(http: reqwest::Client, base_url: &str) -> Self {
        Self {
            http,
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }
}

#[async_trait]
impl Catalogue for ApiCatalogue {
    async fn ensure(
        &self,
        bearer: &str,
        input: &TrackInput,
    ) -> Result<CatalogueTrack, CatalogueError> {
        let response = self
            .http
            .post(format!("{}/uploads/catalogue", self.base_url))
            .bearer_auth(bearer)
            .json(input)
            // The API publishes the records and then waits for its indexer.
            .timeout(std::time::Duration::from_secs(60))
            .send()
            .await
            .map_err(|e| CatalogueError::Unavailable(e.to_string()))?;
        let status = response.status();
        if status == reqwest::StatusCode::UNAUTHORIZED {
            return Err(CatalogueError::Unauthorized);
        }
        if status.is_client_error() {
            let body = response.text().await.unwrap_or_default();
            return Err(CatalogueError::Rejected {
                status: status.as_u16(),
                body,
            });
        }
        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();
            return Err(CatalogueError::Unavailable(format!("{status}: {body}")));
        }
        response
            .json::<CatalogueTrack>()
            .await
            .map_err(|e| CatalogueError::Unavailable(format!("unexpected catalogue reply: {e}")))
    }
}
