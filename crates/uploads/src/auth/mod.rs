//! Bearer verification, the same contract as the API's `verify_token`:
//! HS256 over `JWT_SECRET`, expiry deliberately ignored, and an access token
//! (`type: "access_token"`) is only valid while its `jti` row still exists.

use crate::error::ApiError;
use crate::store::Store;
use axum::http::HeaderMap;
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};

pub const ACCESS_TOKEN_TYPE: &str = "access_token";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Claims {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub did: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jti: Option<String>,
    #[serde(rename = "type", default, skip_serializing_if = "Option::is_none")]
    pub token_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub iat: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exp: Option<i64>,
}

impl Claims {
    pub fn is_access_token(&self) -> bool {
        self.token_type.as_deref() == Some(ACCESS_TOKEN_TYPE)
    }
}

/// The token after `Bearer `, ignoring the literal `"null"` some clients send.
pub fn bearer(headers: &HeaderMap) -> Option<String> {
    let value = headers.get("authorization")?.to_str().ok()?;
    let mut parts = value.splitn(2, ' ');
    let _scheme = parts.next()?;
    let token = parts.next()?.trim();
    match token {
        "" | "null" => None,
        token => Some(token.to_string()),
    }
}

fn validation() -> Validation {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.validate_exp = false;
    validation.validate_aud = false;
    validation.required_spec_claims.clear();
    validation
}

pub fn decode(secret: &str, token: &str) -> Result<Claims, jsonwebtoken::errors::Error> {
    jsonwebtoken::decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation(),
    )
    .map(|data| data.claims)
}

/// Signs a token the way the API does. Used by tests and tooling.
pub fn mint(secret: &str, claims: &Claims) -> String {
    jsonwebtoken::encode(
        &Header::new(Algorithm::HS256),
        claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .expect("HS256 signing cannot fail")
}

#[derive(Debug, Clone)]
pub struct Caller {
    pub did: String,
    pub user_id: String,
    /// The raw bearer, forwarded to the API for the catalogue write.
    pub token: String,
}

pub async fn authenticate(
    store: &dyn Store,
    secret: &str,
    headers: &HeaderMap,
) -> Result<Caller, ApiError> {
    let token = bearer(headers).ok_or_else(|| ApiError::unauthorized("Unauthorized"))?;
    authenticate_token(store, secret, token).await
}

pub(crate) async fn authenticate_token(
    store: &dyn Store,
    secret: &str,
    token: String,
) -> Result<Caller, ApiError> {
    let claims = decode(secret, &token).map_err(|err| ApiError::unauthorized(err.to_string()))?;
    if claims.is_access_token() {
        if let Some(jti) = claims.jti.as_deref() {
            if !store.access_token_exists(jti).await? {
                return Err(ApiError::unauthorized("Access token revoked"));
            }
        }
    }
    let did = claims
        .did
        .ok_or_else(|| ApiError::unauthorized("Token has no did"))?;
    let user_id = store
        .user_id_by_did(&did)
        .await?
        .ok_or_else(|| ApiError::unauthorized("Unauthorized"))?;
    Ok(Caller {
        did,
        user_id,
        token,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(value: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("authorization", value.parse().unwrap());
        headers
    }

    #[test]
    fn bearer_parsing_ignores_null_and_blank_tokens() {
        assert_eq!(bearer(&headers("Bearer abc")).as_deref(), Some("abc"));
        assert_eq!(bearer(&headers("Bearer null")), None);
        assert_eq!(bearer(&headers("Bearer ")), None);
        assert_eq!(bearer(&headers("abc")), None);
        assert_eq!(bearer(&HeaderMap::new()), None);
    }

    #[test]
    fn an_expired_session_token_still_decodes() {
        let claims = Claims {
            did: Some("did:plc:alice".into()),
            exp: Some(1),
            ..Default::default()
        };
        let token = mint("secret", &claims);
        let decoded = decode("secret", &token).unwrap();
        assert_eq!(decoded.did.as_deref(), Some("did:plc:alice"));
        assert!(!decoded.is_access_token());
    }

    #[test]
    fn access_tokens_without_exp_decode_and_are_recognised() {
        let claims = Claims {
            did: Some("did:plc:alice".into()),
            jti: Some("j1".into()),
            token_type: Some(ACCESS_TOKEN_TYPE.into()),
            iat: Some(1),
            exp: None,
        };
        let decoded = decode("secret", &mint("secret", &claims)).unwrap();
        assert!(decoded.is_access_token());
        assert_eq!(decoded.jti.as_deref(), Some("j1"));
    }

    #[test]
    fn a_token_signed_with_another_secret_is_rejected() {
        let token = mint(
            "other",
            &Claims {
                did: Some("did:plc:alice".into()),
                ..Default::default()
            },
        );
        assert!(decode("secret", &token).is_err());
    }
}
