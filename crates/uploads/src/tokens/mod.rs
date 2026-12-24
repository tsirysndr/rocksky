//! Short-lived stream tokens, shared with the API through the same Redis so a
//! token minted by either side streams from either side.

pub mod memory;
pub mod redis;

use anyhow::Result;
use async_trait::async_trait;

pub use self::redis::RedisTokens;

#[async_trait]
pub trait Tokens: Send + Sync {
    async fn put(&self, token: &str, ttl_secs: u64, user_id: &str) -> Result<()>;
    async fn get(&self, token: &str) -> Result<Option<String>>;
}

pub fn new_token() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 20];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// A cast session keeps its token for a day; a browser session for an hour.
pub fn ttl_for(purpose: Option<&str>) -> u64 {
    match purpose {
        Some("cast") => 86_400,
        _ => 3_600,
    }
}

pub(crate) fn key(token: &str) -> String {
    format!("stream:{token}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_forty_hex_characters() {
        let token = new_token();
        assert_eq!(token.len(), 40);
        assert!(token.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(token, new_token());
    }

    #[test]
    fn cast_tokens_live_a_day() {
        assert_eq!(ttl_for(Some("cast")), 86_400);
        assert_eq!(ttl_for(Some("web")), 3_600);
        assert_eq!(ttl_for(None), 3_600);
    }

    #[test]
    fn keys_share_the_api_prefix() {
        assert_eq!(key("abc"), "stream:abc");
    }
}
