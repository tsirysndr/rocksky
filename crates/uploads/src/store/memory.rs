//! An in-memory store for the route tests.

use super::{NewUpload, ProviderRow, Store, StoredObject, UploadRow};
use anyhow::Result;
use async_trait::async_trait;
use chrono::Utc;
use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Debug, Clone)]
pub struct Analysis {
    pub key: Option<String>,
    pub bpm: Option<f32>,
    pub fingerprint: Option<String>,
}

#[derive(Default, Debug)]
pub struct State {
    pub lose_insert_reply: bool,
    pub fail_lookup: bool,
    pub tokens: Vec<String>,
    /// did → user id
    pub users: HashMap<String, String>,
    pub providers: Vec<(String, ProviderRow)>,
    pub uploads: Vec<(String, NewUpload)>,
    pub analyses: Vec<(String, Analysis)>,
}

#[derive(Default)]
pub struct MemoryStore {
    pub state: Mutex<State>,
}

impl MemoryStore {
    pub fn with_user(did: &str, user_id: &str) -> Self {
        let store = Self::default();
        store
            .state
            .lock()
            .unwrap()
            .users
            .insert(did.to_string(), user_id.to_string());
        store
    }

    pub fn add_token(&self, jti: &str) {
        self.state.lock().unwrap().tokens.push(jti.to_string());
    }

    pub fn add_provider(&self, user_id: &str, provider: ProviderRow) {
        self.state
            .lock()
            .unwrap()
            .providers
            .push((user_id.to_string(), provider));
    }

    pub fn uploads(&self) -> Vec<(String, NewUpload)> {
        self.state.lock().unwrap().uploads.clone()
    }

    pub fn analyses(&self) -> Vec<(String, Analysis)> {
        self.state.lock().unwrap().analyses.clone()
    }
}

#[async_trait]
impl Store for MemoryStore {
    async fn access_token_exists(&self, jti: &str) -> Result<bool> {
        Ok(self.state.lock().unwrap().tokens.iter().any(|t| t == jti))
    }

    async fn user_id_by_did(&self, did: &str) -> Result<Option<String>> {
        let mut state = self.state.lock().unwrap();
        if std::mem::take(&mut state.fail_lookup) {
            anyhow::bail!("connection failed");
        }
        Ok(state.users.get(did).cloned())
    }

    async fn user_exists(&self, user_id: &str) -> Result<bool> {
        Ok(self
            .state
            .lock()
            .unwrap()
            .users
            .values()
            .any(|id| id == user_id))
    }

    async fn duplicate_upload(&self, user_id: &str, r2_key: &str) -> Result<Option<UploadRow>> {
        Ok(self
            .state
            .lock()
            .unwrap()
            .uploads
            .iter()
            .find(|(_, u)| u.user_id == user_id && u.r2_key == r2_key)
            .map(|(id, _)| UploadRow {
                id: id.clone(),
                uploaded_at: Utc::now(),
            }))
    }

    async fn storage_provider(&self, user_id: &str, id: &str) -> Result<Option<ProviderRow>> {
        Ok(self
            .state
            .lock()
            .unwrap()
            .providers
            .iter()
            .find(|(owner, p)| owner == user_id && p.id == id)
            .map(|(_, p)| p.clone()))
    }

    async fn insert_upload(&self, upload: &NewUpload) -> Result<UploadRow> {
        let mut state = self.state.lock().unwrap();
        let id = format!("upload_{}", state.uploads.len() + 1);
        state.uploads.push((id.clone(), upload.clone()));
        if std::mem::take(&mut state.lose_insert_reply) {
            anyhow::bail!("connection lost after commit");
        }
        Ok(UploadRow {
            id,
            uploaded_at: Utc::now(),
        })
    }

    async fn upload_object(&self, id: &str, user_id: &str) -> Result<Option<StoredObject>> {
        Ok(self
            .state
            .lock()
            .unwrap()
            .uploads
            .iter()
            .find(|(upload_id, u)| upload_id == id && u.user_id == user_id)
            .map(|(_, u)| StoredObject {
                r2_key: u.r2_key.clone(),
                mime_type: u.mime_type.clone(),
            }))
    }

    async fn store_analysis(
        &self,
        track_id: &str,
        key: Option<&str>,
        bpm: Option<f32>,
        fingerprint: Option<&str>,
    ) -> Result<()> {
        self.state.lock().unwrap().analyses.push((
            track_id.to_string(),
            Analysis {
                key: key.map(str::to_string),
                bpm,
                fingerprint: fingerprint.map(str::to_string),
            },
        ));
        Ok(())
    }
}
