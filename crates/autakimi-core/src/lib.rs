pub mod cache;
pub mod cbz;
pub mod db;
pub mod download;
pub mod error;
pub mod models;
pub mod proxy;
pub mod repos;
#[cfg(feature = "js-runtime")]
pub mod runtime;
pub mod security;
pub mod sync;
pub mod tracker;

use std::path::{Path, PathBuf};

pub use cache::DiskCache;
pub use cbz::{list_cbz_pages, read_cbz_page, MAX_CBZ_ENTRY_BYTES};
pub use db::Database;
pub use download::{
    download_batch, DownloadBatchResult, DownloadTaskItem, DEFAULT_DOWNLOAD_CONCURRENCY,
    DEFAULT_MAX_RETRIES,
};
pub use error::{CoreError, CoreResult};
pub use models::*;
pub use proxy::{LocalProxyServer, ProxyState};
pub use repos::{
    compare_versions, fetch_manifest, fetch_plugins, verify_plugin_integrity, CatalogIndex,
    PluginCatalog, PluginDefinition, RepositoryManifest, MAX_PLUGIN_CODE_BYTES,
};
#[cfg(feature = "js-runtime")]
pub use runtime::{execute_extension_js, lookup_cookie_for_host, RuntimeOptions};
pub use security::ssrf::{is_private_or_loopback_host, validate_public_url};
pub use sync::{
    compute_challenge_hmac, generate_challenge_nonce, verify_challenge_hmac,
    MAX_SYNC_PAYLOAD_BYTES,
};
pub use tracker::{BoundedCache, EpisodeSkipTimes, SkipInterval, TrackerClient};

const DEFAULT_DISK_CACHE_MAX_BYTES: u64 = 512 * 1024 * 1024; // 512 MB

/// Central shared engine facade for AutaKimi v3.
///
/// Used directly by Desktop (`apps/desktop-tauri`) and exposed via UniFFI
/// to Android & iOS (`apps/mobile`).
pub struct AutaKimiCore {
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub db: Database,
    pub cache: DiskCache,
}

impl AutaKimiCore {
    /// Initialize the core engine, creating data/cache directories and opening
    /// the v2.5-compatible SQLite database (`autakimi.db`).
    pub fn new(data_dir: impl AsRef<Path>, cache_dir: impl AsRef<Path>) -> CoreResult<Self> {
        let data_dir = data_dir.as_ref().to_path_buf();
        let cache_dir = cache_dir.as_ref().to_path_buf();

        std::fs::create_dir_all(&data_dir)?;
        std::fs::create_dir_all(&cache_dir)?;

        let db_path = data_dir.join("autakimi.db");
        let db = Database::open(&db_path)?;
        let cache = DiskCache::new(&cache_dir, DEFAULT_DISK_CACHE_MAX_BYTES)?;

        Ok(Self {
            data_dir,
            cache_dir,
            db,
            cache,
        })
    }

    /// Initialize an in-memory instance for testing.
    pub fn in_memory() -> CoreResult<Self> {
        let db = Database::open_in_memory()?;
        let temp_cache = std::env::temp_dir().join(format!("autakimi-test-{}", uuid::Uuid::new_v4()));
        let cache = DiskCache::new(&temp_cache, DEFAULT_DISK_CACHE_MAX_BYTES)?;
        Ok(Self {
            data_dir: PathBuf::from(":memory:"),
            cache_dir: temp_cache,
            db,
            cache,
        })
    }
}
