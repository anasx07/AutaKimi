use std::path::Path;
use std::sync::Arc;

use autakimi_core::{
    compare_versions as core_compare_versions,
    compute_challenge_hmac as core_compute_hmac,
    is_private_or_loopback_host as core_is_private_host,
    list_cbz_pages as core_list_cbz_pages,
    verify_challenge_hmac as core_verify_hmac,
    AutaKimiCore,
};

uniffi::setup_scaffolding!();

#[derive(Debug, thiserror::Error, uniffi::Error)]
pub enum MobileCoreError {
    #[error("{message}")]
    Core { message: String },
}

impl From<autakimi_core::CoreError> for MobileCoreError {
    fn from(err: autakimi_core::CoreError) -> Self {
        Self::Core {
            message: err.to_string(),
        }
    }
}

#[derive(uniffi::Object)]
pub struct AutaKimiMobileCore {
    inner: Arc<AutaKimiCore>,
}

#[uniffi::export]
impl AutaKimiMobileCore {
    #[uniffi::constructor]
    pub fn open(data_dir: String, cache_dir: String) -> Result<Self, MobileCoreError> {
        let core = AutaKimiCore::new(data_dir, cache_dir)?;
        Ok(Self {
            inner: Arc::new(core),
        })
    }

    pub fn get_setting(&self, key: String) -> Result<Option<String>, MobileCoreError> {
        Ok(self.inner.db.get_setting(&key)?)
    }

    pub fn set_setting(&self, key: String, value: String) -> Result<(), MobileCoreError> {
        self.inner.db.set_setting(&key, &value)?;
        Ok(())
    }

    pub fn get_settings_json(&self) -> Result<String, MobileCoreError> {
        let map = self.inner.db.get_settings()?;
        serde_json::to_string(&map).map_err(|e| MobileCoreError::Core {
            message: e.to_string(),
        })
    }

    pub fn get_extensions_json(&self) -> Result<String, MobileCoreError> {
        let list = self.inner.db.get_extensions()?;
        serde_json::to_string(&list).map_err(|e| MobileCoreError::Core {
            message: e.to_string(),
        })
    }

    pub fn run_maintenance(&self) -> Result<(), MobileCoreError> {
        self.inner.db.run_light_maintenance()?;
        Ok(())
    }
}

#[uniffi::export]
pub fn is_private_or_loopback_host(hostname: String) -> bool {
    core_is_private_host(&hostname)
}

#[uniffi::export]
pub fn compare_versions(v1: String, v2: String) -> i8 {
    core_compare_versions(&v1, &v2)
}

#[uniffi::export]
pub fn compute_challenge_hmac(secret: String, challenge: String) -> Result<String, MobileCoreError> {
    Ok(core_compute_hmac(&secret, &challenge)?)
}

#[uniffi::export]
pub fn verify_challenge_hmac(secret: String, challenge: String, response_hex: String) -> bool {
    core_verify_hmac(&secret, &challenge, &response_hex)
}

#[uniffi::export]
pub fn list_cbz_pages(archive_path: String) -> Result<Vec<String>, MobileCoreError> {
    Ok(core_list_cbz_pages(Path::new(&archive_path))?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uniffi_exports_work_end_to_end() {
        let dir = std::env::temp_dir().join(format!("autakimi-uniffi-{}", std::process::id()));
        let core = AutaKimiMobileCore::open(
            dir.join("data").to_string_lossy().into_owned(),
            dir.join("cache").to_string_lossy().into_owned(),
        )
        .unwrap();

        core.set_setting("theme".into(), "obsidian".into()).unwrap();
        assert_eq!(core.get_setting("theme".into()).unwrap().as_deref(), Some("obsidian"));
        assert!(is_private_or_loopback_host("[::1]".into()));
        assert_eq!(compare_versions("3.0.0".into(), "2.5.0".into()), 1);

        let sig = compute_challenge_hmac("secret".into(), "nonce123".into()).unwrap();
        assert!(verify_challenge_hmac("secret".into(), "nonce123".into(), sig));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
