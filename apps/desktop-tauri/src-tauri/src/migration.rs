use std::path::{Path, PathBuf};

const DB_FILENAME: &str = "autakimi.db";

/// Attempts to copy an existing v2.5 Electron `autakimi.db` into the v3 Tauri
/// `data_dir` on first launch (only when the target DB does not yet exist).
///
/// The original Electron database is strictly copied, never moved or deleted.
pub fn import_legacy_electron_db_if_needed(target_data_dir: &Path) -> Option<PathBuf> {
    let target_db = target_data_dir.join(DB_FILENAME);
    if target_db.exists() {
        return None;
    }

    let parent = target_data_dir.parent()?;
    let candidates = [
        parent.join("AutaKimi").join(DB_FILENAME),
        parent.join("@autakimi").join("desktop").join(DB_FILENAME),
        parent.join("autakimi").join(DB_FILENAME),
    ];

    for source_db in candidates {
        if source_db == target_db || !source_db.is_file() {
            continue;
        }
        if std::fs::create_dir_all(target_data_dir).is_err() {
            return None;
        }
        if std::fs::copy(&source_db, &target_db).is_ok() {
            // Copy WAL/SHM sidecar files if present so recent writes are preserved
            for suffix in ["-wal", "-shm"] {
                let src_sidecar = PathBuf::from(format!("{}{suffix}", source_db.display()));
                let dst_sidecar = PathBuf::from(format!("{}{suffix}", target_db.display()));
                if src_sidecar.is_file() {
                    let _ = std::fs::copy(&src_sidecar, &dst_sidecar);
                }
            }
            return Some(source_db);
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_legacy_electron_db_only_on_first_launch() {
        let base = std::env::temp_dir().join(format!("autakimi-import-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);

        let legacy_dir = base.join("AutaKimi");
        let target_dir = base.join("ma.autakimi.desktop");
        std::fs::create_dir_all(&legacy_dir).unwrap();
        std::fs::write(legacy_dir.join(DB_FILENAME), b"LEGACY_SQLITE_BYTES").unwrap();

        // First launch copies the DB and preserves the original
        let imported = import_legacy_electron_db_if_needed(&target_dir);
        assert_eq!(imported, Some(legacy_dir.join(DB_FILENAME)));
        assert_eq!(
            std::fs::read(target_dir.join(DB_FILENAME)).unwrap(),
            b"LEGACY_SQLITE_BYTES"
        );
        assert!(legacy_dir.join(DB_FILENAME).is_file());

        // Second launch is a no-op because target DB already exists
        assert_eq!(import_legacy_electron_db_if_needed(&target_dir), None);

        let _ = std::fs::remove_dir_all(&base);
    }
}
