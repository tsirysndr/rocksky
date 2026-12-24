use super::Tokens;
use anyhow::Result;
use async_trait::async_trait;
use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Default)]
pub struct MemoryTokens {
    pub entries: Mutex<HashMap<String, (u64, String)>>,
}

#[async_trait]
impl Tokens for MemoryTokens {
    async fn put(&self, token: &str, ttl_secs: u64, user_id: &str) -> Result<()> {
        self.entries
            .lock()
            .unwrap()
            .insert(token.to_string(), (ttl_secs, user_id.to_string()));
        Ok(())
    }

    async fn get(&self, token: &str) -> Result<Option<String>> {
        Ok(self
            .entries
            .lock()
            .unwrap()
            .get(token)
            .map(|(_, user)| user.clone()))
    }
}
