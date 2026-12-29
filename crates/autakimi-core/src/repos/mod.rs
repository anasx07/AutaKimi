use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{CoreError, CoreResult};
use crate::security::ssrf::validate_public_url;

pub const MAX_PLUGIN_CODE_BYTES: usize = 512 * 1024; // 512 KB per plugin
pub const MAX_PLUGIN_CATALOG_BYTES: usize = 4 * 1024 * 1024; // 4 MB catalog response cap

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CatalogUrls {
    pub manga: Option<String>,
    pub anime: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryManifest {
    pub name: Option<String>,
    pub base_url: Option<String>,
    pub templates: Option<String>,
    pub plugins: Option<String>,
    pub catalogs: Option<CatalogUrls>,
    pub repo_color: Option<String>,
    #[serde(default)]
    pub is_keiyoushi: bool,
}

fn default_installable() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PluginDefinition {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub target: String,
    #[serde(default)]
    pub code: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(default)]
    pub platforms: Vec<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default = "default_installable")]
    pub installable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PluginCatalog {
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub plugins: Vec<PluginDefinition>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CatalogIndex {
    #[serde(default)]
    pub catalogs: Vec<String>,
}

/// Compares two semver strings (`1` if `v1 > v2`, `-1` if `v1 < v2`, `0` if equal).
pub fn compare_versions(v1: &str, v2: &str) -> i8 {
    let p1: Vec<u64> = v1.split('.').map(|s| s.parse::<u64>().unwrap_or(0)).collect();
    let p2: Vec<u64> = v2.split('.').map(|s| s.parse::<u64>().unwrap_or(0)).collect();
    let max_len = p1.len().max(p2.len());
    for i in 0..max_len {
        let a = p1.get(i).copied().unwrap_or(0);
        let b = p2.get(i).copied().unwrap_or(0);
        if a > b {
            return 1;
        }
        if a < b {
            return -1;
        }
    }
    0
}

/// Fetches and validates a remote repository manifest JSON with SSRF protection.
pub async fn fetch_manifest(client: &reqwest::Client, manifest_url: &str) -> CoreResult<RepositoryManifest> {
    let validated = validate_public_url(manifest_url)?;
    let resp = client
        .get(validated)
        .send()
        .await
        .map_err(|e| CoreError::InvalidInput(format!("Failed fetching manifest: {e}")))?;

    if !resp.status().is_success() {
        return Err(CoreError::InvalidInput(format!(
            "HTTP {} fetching manifest",
            resp.status()
        )));
    }

    let manifest: RepositoryManifest = resp
        .json()
        .await
        .map_err(|e| CoreError::InvalidInput(format!("Invalid manifest JSON: {e}")))?;
    Ok(manifest)
}

/// Verifies a plugin's code size cap and optional SHA-256 hex digest.
pub fn verify_plugin_integrity(code: &str, expected_sha256: Option<&str>) -> CoreResult<()> {
    if code.len() > MAX_PLUGIN_CODE_BYTES {
        return Err(CoreError::InvalidInput(format!(
            "Plugin code exceeds maximum size ({} > {} bytes)",
            code.len(),
            MAX_PLUGIN_CODE_BYTES
        )));
    }
    if let Some(expected) = expected_sha256.map(str::trim).filter(|s| !s.is_empty()) {
        let actual = hex::encode(Sha256::digest(code.as_bytes()));
        if !actual.eq_ignore_ascii_case(expected) {
            return Err(CoreError::InvalidInput(format!(
                "Plugin SHA-256 mismatch (expected {expected}, got {actual})"
            )));
        }
    }
    Ok(())
}

/// Fetches and validates a remote `plugins.json` catalog with SSRF protection,
/// response size cap, per-plugin code size cap, and optional SHA-256 checks.
pub async fn fetch_plugins(
    client: &reqwest::Client,
    plugins_url: &str,
) -> CoreResult<Vec<PluginDefinition>> {
    let validated = validate_public_url(plugins_url)?;
    let resp = client
        .get(validated)
        .send()
        .await
        .map_err(|e| CoreError::InvalidInput(format!("Failed fetching plugins: {e}")))?;

    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(Vec::new());
    }
    if !resp.status().is_success() {
        return Err(CoreError::InvalidInput(format!(
            "HTTP {} fetching plugins",
            resp.status()
        )));
    }

    if let Some(len) = resp.content_length() {
        if len as usize > MAX_PLUGIN_CATALOG_BYTES {
            return Err(CoreError::InvalidInput(format!(
                "Plugins catalog exceeds maximum size ({len} > {MAX_PLUGIN_CATALOG_BYTES} bytes)"
            )));
        }
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| CoreError::InvalidInput(format!("Failed reading plugins body: {e}")))?;
    if bytes.len() > MAX_PLUGIN_CATALOG_BYTES {
        return Err(CoreError::InvalidInput(format!(
            "Plugins catalog exceeds maximum size ({} > {MAX_PLUGIN_CATALOG_BYTES} bytes)",
            bytes.len()
        )));
    }

    let catalog: PluginCatalog = serde_json::from_slice(&bytes)
        .map_err(|e| CoreError::InvalidInput(format!("Invalid plugins JSON: {e}")))?;

    let valid_plugins = catalog
        .plugins
        .into_iter()
        .filter(|p| verify_plugin_integrity(&p.code, p.sha256.as_deref()).is_ok())
        .collect();
    Ok(valid_plugins)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_accurately() {
        assert_eq!(compare_versions("1.0.1", "1.0.0"), 1);
        assert_eq!(compare_versions("1.10.0", "1.2.0"), 1);
        assert_eq!(compare_versions("2.0.0", "2.0.0"), 0);
        assert_eq!(compare_versions("0.9.5", "1.0.0"), -1);
    }

    #[tokio::test]
    async fn blocks_ssrf_manifest_urls() {
        let client = reqwest::Client::new();
        assert!(fetch_manifest(&client, "http://127.0.0.1/manifest.json").await.is_err());
        assert!(fetch_manifest(&client, "http://[::1]/manifest.json").await.is_err());
    }

    #[test]
    fn verifies_plugin_size_cap_and_sha256_integrity() {
        let code = "return async (ctx) => ctx;";
        let digest = hex::encode(Sha256::digest(code.as_bytes()));

        assert!(verify_plugin_integrity(code, None).is_ok());
        assert!(verify_plugin_integrity(code, Some(&digest)).is_ok());
        assert!(verify_plugin_integrity(code, Some(&digest.to_uppercase())).is_ok());
        assert!(verify_plugin_integrity(code, Some("deadbeef")).is_err());

        let oversized = "a".repeat(MAX_PLUGIN_CODE_BYTES + 1);
        assert!(verify_plugin_integrity(&oversized, None).is_err());
    }
}
