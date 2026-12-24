//! A catalogue for the route tests: answers from a fixed track and records
//! what it was asked.

use super::{Catalogue, CatalogueError, CatalogueTrack, TrackInput};
use async_trait::async_trait;
use std::sync::Mutex;

pub struct MemoryCatalogue {
    pub track: CatalogueTrack,
    pub calls: Mutex<Vec<(String, TrackInput)>>,
    pub fail: Mutex<Option<CatalogueError>>,
}

impl MemoryCatalogue {
    pub fn returning(track: CatalogueTrack) -> Self {
        Self {
            track,
            calls: Mutex::new(Vec::new()),
            fail: Mutex::new(None),
        }
    }

    pub fn calls(&self) -> Vec<(String, TrackInput)> {
        self.calls.lock().unwrap().clone()
    }
}

#[async_trait]
impl Catalogue for MemoryCatalogue {
    async fn ensure(
        &self,
        bearer: &str,
        input: &TrackInput,
    ) -> Result<CatalogueTrack, CatalogueError> {
        self.calls
            .lock()
            .unwrap()
            .push((bearer.to_string(), input.clone()));
        if let Some(err) = self.fail.lock().unwrap().take() {
            return Err(err);
        }
        Ok(self.track.clone())
    }
}
