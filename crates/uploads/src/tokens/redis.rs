use super::{key, Tokens};
use anyhow::Result;
use async_trait::async_trait;
use redis::aio::ConnectionManager;
use redis::AsyncCommands;

pub struct RedisTokens {
    manager: ConnectionManager,
}

impl RedisTokens {
    pub async fn connect(url: &str) -> Result<Self> {
        let client = redis::Client::open(url)?;
        let manager = ConnectionManager::new(client).await?;
        Ok(Self { manager })
    }
}

#[async_trait]
impl Tokens for RedisTokens {
    async fn put(&self, token: &str, ttl_secs: u64, user_id: &str) -> Result<()> {
        let mut conn = self.manager.clone();
        let _: () = conn.set_ex(key(token), user_id, ttl_secs).await?;
        Ok(())
    }

    async fn get(&self, token: &str) -> Result<Option<String>> {
        let mut conn = self.manager.clone();
        Ok(conn.get(key(token)).await?)
    }
}
