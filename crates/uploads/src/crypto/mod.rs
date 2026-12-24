//! libsodium `crypto_secretbox_easy` compatibility for the bring-your-own
//! storage credentials the API encrypts: XSalsa20-Poly1305, a 24-byte nonce
//! prepended to the ciphertext, base64url without padding. The same format
//! `crates/navidrome` and `crates/appview` read.

use base64::Engine;
use xsalsa20poly1305::aead::{Aead, KeyInit};
use xsalsa20poly1305::{Key, Nonce, XSalsa20Poly1305};

const NONCE_BYTES: usize = 24;
pub const KEY_BYTES: usize = 32;
const BASE64: base64::engine::GeneralPurpose = base64::engine::general_purpose::URL_SAFE_NO_PAD;

#[derive(Debug, thiserror::Error)]
pub enum CryptoError {
    #[error(
        "the storage encryption key must be {KEY_BYTES} bytes as hex, but {0} bytes were given"
    )]
    KeyLength(usize),
    #[error("the storage encryption key is not valid hex: {0}")]
    KeyEncoding(#[from] hex::FromHexError),
    #[error("the stored value is not valid base64: {0}")]
    Base64(#[from] base64::DecodeError),
    #[error("the stored value is too short to contain a nonce")]
    Truncated,
    #[error("decryption failed: wrong key, or the value was tampered with")]
    Decrypt,
    #[error("encryption failed")]
    Encrypt,
}

fn parse_key(hex_key: &str) -> Result<Key, CryptoError> {
    let bytes = hex::decode(hex_key.trim())?;
    if bytes.len() != KEY_BYTES {
        return Err(CryptoError::KeyLength(bytes.len()));
    }
    Ok(*Key::from_slice(&bytes))
}

pub fn encrypt_credential(hex_key: &str, plaintext: &str) -> Result<String, CryptoError> {
    use rand::RngCore;
    let cipher = XSalsa20Poly1305::new(&parse_key(hex_key)?);
    let mut nonce = [0u8; NONCE_BYTES];
    rand::thread_rng().fill_bytes(&mut nonce);
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce), plaintext.as_bytes())
        .map_err(|_| CryptoError::Encrypt)?;
    let mut combined = Vec::with_capacity(NONCE_BYTES + ciphertext.len());
    combined.extend_from_slice(&nonce);
    combined.extend_from_slice(&ciphertext);
    Ok(BASE64.encode(combined))
}

pub fn decrypt_credential(hex_key: &str, encoded: &str) -> Result<String, CryptoError> {
    let cipher = XSalsa20Poly1305::new(&parse_key(hex_key)?);
    let combined = decode_base64_permissive(encoded.trim())?;
    if combined.len() <= NONCE_BYTES {
        return Err(CryptoError::Truncated);
    }
    let (nonce, ciphertext) = combined.split_at(NONCE_BYTES);
    let plaintext = cipher
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| CryptoError::Decrypt)?;
    String::from_utf8(plaintext).map_err(|_| CryptoError::Decrypt)
}

/// libsodium writes URL-safe unpadded; values from other tooling may not.
fn decode_base64_permissive(encoded: &str) -> Result<Vec<u8>, CryptoError> {
    use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD, URL_SAFE, URL_SAFE_NO_PAD};
    for engine in [&URL_SAFE_NO_PAD, &URL_SAFE, &STANDARD_NO_PAD, &STANDARD] {
        if let Ok(bytes) = engine.decode(encoded) {
            return Ok(bytes);
        }
    }
    Err(CryptoError::Base64(
        URL_SAFE_NO_PAD.decode(encoded).unwrap_err(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";

    #[test]
    fn round_trips_and_uses_url_safe_unpadded_base64() {
        let encoded = encrypt_credential(KEY, "AKIA-secret/with+chars").unwrap();
        assert!(!encoded.contains('='));
        assert!(!encoded.contains('+') && !encoded.contains('/'));
        assert_eq!(
            decrypt_credential(KEY, &encoded).unwrap(),
            "AKIA-secret/with+chars"
        );
    }

    #[test]
    fn standard_base64_is_also_accepted() {
        let encoded = encrypt_credential(KEY, "value").unwrap();
        let raw = BASE64.decode(&encoded).unwrap();
        let standard = base64::engine::general_purpose::STANDARD.encode(raw);
        assert_eq!(decrypt_credential(KEY, &standard).unwrap(), "value");
    }

    #[test]
    fn the_wrong_key_fails_closed() {
        let other = "ff0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";
        let encoded = encrypt_credential(KEY, "value").unwrap();
        assert!(matches!(
            decrypt_credential(other, &encoded),
            Err(CryptoError::Decrypt)
        ));
    }

    #[test]
    fn short_keys_and_truncated_values_are_rejected() {
        assert!(matches!(
            decrypt_credential("abcd", "AAAA"),
            Err(CryptoError::KeyLength(2))
        ));
        assert!(matches!(
            decrypt_credential(KEY, "AAAA"),
            Err(CryptoError::Truncated)
        ));
    }
}
