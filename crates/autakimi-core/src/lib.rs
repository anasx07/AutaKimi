pub mod db;
pub mod error;
pub mod models;
pub mod security;

use std::path::{Path, PathBuf};

pub use db::Database;
pub use error::{CoreError, CoreResult};
pub use models::*;
pub use security::ssrf::{is_private_or_loopback_host, validate_public_url};

/// Central shared engine facade for AutaKimi v3.
///
/// Used directly by Desktop (`apps/desktop-tauri`) and exposed via UniFFI
/// to Android & iOS (`apps/mobile`).
pub struct AutaKimiCore {
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub db: Database,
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

        Ok(Self {
            data_dir,
            cache_dir,
            db,
        })
    }

    /// Initialize an in-memory instance for testing.
    pub fn in_memory() -> CoreResult<Self> {
        let db = Database::open_in_memory()?;
        Ok(Self {
            data_dir: PathBuf::from(":memory:"),
            cache_dir: PathBuf::from(":memory:"),
            db,
        })
    }
}
