use super::{Index, LibraryTrackDocument};
use anyhow::Result;
use async_trait::async_trait;
use std::sync::Mutex;

#[derive(Default)]
pub struct MemoryIndex {
    pub documents: Mutex<Vec<LibraryTrackDocument>>,
}

impl MemoryIndex {
    pub fn documents(&self) -> Vec<LibraryTrackDocument> {
        self.documents.lock().unwrap().clone()
    }
}

#[async_trait]
impl Index for MemoryIndex {
    async fn upsert(&self, document: &LibraryTrackDocument) -> Result<()> {
        self.documents.lock().unwrap().push(document.clone());
        Ok(())
    }
}
