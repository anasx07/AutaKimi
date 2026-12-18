use hmac::{Hmac, Mac};
use sha2::Sha256;

use crate::error::{CoreError, CoreResult};

type HmacSha256 = Hmac<Sha256>;

/// Maximum accepted LAN sync WebSocket message size (16 MB).
pub const MAX_SYNC_PAYLOAD_BYTES: usize = 16 * 1024 * 1024;

/// Computes a lowercase hex HMAC-SHA256 challenge signature.
///
/// Never falls back to plaintext secrets.
pub fn compute_challenge_hmac(secret: &str, challenge: &str) -> CoreResult<String> {
    if secret.trim().is_empty() {
        return Err(CoreError::InvalidInput("Sync secret cannot be empty".into()));
    }
    if challenge.trim().is_empty() {
        return Err(CoreError::InvalidInput(
            "Sync challenge cannot be empty".into(),
        ));
    }

    let mut mac = HmacSha256::new_from_slice(secret.as_bytes())
        .map_err(|e| CoreError::InvalidInput(format!("Invalid HMAC key: {e}")))?;
    mac.update(challenge.as_bytes());
    let result = mac.finalize().into_bytes();
    Ok(hex::encode(result))
}

/// Constant-time verification of a client's HMAC-SHA256 challenge response.
pub fn verify_challenge_hmac(secret: &str, challenge: &str, response_hex: &str) -> bool {
    if secret.trim().is_empty() || challenge.trim().is_empty() || response_hex.trim().is_empty() {
        return false;
    }
    let Ok(provided_bytes) = hex::decode(response_hex.trim()) else {
        return false;
    };
    let Ok(mut mac) = HmacSha256::new_from_slice(secret.as_bytes()) else {
        return false;
    };
    mac.update(challenge.as_bytes());
    mac.verify_slice(&provided_bytes).is_ok()
}

/// Generates a fresh 128-bit hex challenge nonce for LAN pairing/auth.
pub fn generate_challenge_nonce() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifies_hmac_challenge_and_rejects_tampering() {
        let secret = "super-secret-sync-key";
        let nonce = generate_challenge_nonce();
        let sig = compute_challenge_hmac(secret, &nonce).unwrap();

        assert!(verify_challenge_hmac(secret, &nonce, &sig));
        assert!(!verify_challenge_hmac("wrong-secret", &nonce, &sig));
        assert!(!verify_challenge_hmac(secret, "other-nonce", &sig));
        assert!(!verify_challenge_hmac(secret, &nonce, "deadbeef"));
        assert!(compute_challenge_hmac("", &nonce).is_err());
    }
}
