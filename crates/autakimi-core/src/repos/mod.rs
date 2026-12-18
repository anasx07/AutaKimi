use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};
use crate::security::ssrf::validate_public_url;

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
    pub catalogs: Option<CatalogUrls>,
    pub repo_color: Option<String>,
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
}
