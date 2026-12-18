use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};

use crate::error::CoreResult;

const EVICTION_WRITE_THRESHOLD: usize = 25;
const EVICTION_COOLDOWN_SECS: u64 = 30;
const STALE_TMP_AGE: Duration = Duration::from_secs(300);

/// High-performance, atomic, throttled LRU disk cache.
///
/// Eviction runs at most once every 25 writes or 30 seconds instead of scanning
/// the entire cache directory on every single write.
#[derive(Clone)]
pub struct DiskCache {
    cache_dir: PathBuf,
    max_size_bytes: u64,
    is_evicting: Arc<AtomicBool>,
    writes_since_eviction: Arc<AtomicUsize>,
    last_eviction_epoch_secs: Arc<AtomicU64>,
}

impl DiskCache {
    pub fn new(cache_dir: impl AsRef<Path>, max_size_bytes: u64) -> CoreResult<Self> {
        let cache_dir = cache_dir.as_ref().to_path_buf();
        std::fs::create_dir_all(&cache_dir)?;
        Ok(Self {
            cache_dir,
            max_size_bytes,
            is_evicting: Arc::new(AtomicBool::new(false)),
            writes_since_eviction: Arc::new(AtomicUsize::new(0)),
            last_eviction_epoch_secs: Arc::new(AtomicU64::new(0)),
        })
    }

    pub fn hash_key(raw: &str) -> String {
        let mut hasher = Sha256::new();
        hasher.update(raw.as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn path_for_key(&self, key: &str) -> PathBuf {
        let safe_name = if key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
            && !key.contains("..")
            && !key.is_empty()
        {
            key.to_string()
        } else {
            Self::hash_key(key)
        };
        self.cache_dir.join(safe_name)
    }

    pub async fn get(&self, key: &str) -> Option<Vec<u8>> {
        let path = self.path_for_key(key);
        tokio::fs::read(path).await.ok()
    }

    pub async fn exists(&self, key: &str) -> bool {
        tokio::fs::try_exists(self.path_for_key(key))
            .await
            .unwrap_or(false)
    }

    pub async fn set(&self, key: &str, bytes: &[u8]) -> CoreResult<()> {
        let path = self.path_for_key(key);
        let tmp_name = format!(
            "{}.{}.tmp",
            path.file_name().and_then(|n| n.to_str()).unwrap_or("entry"),
            uuid::Uuid::new_v4().simple()
        );
        let tmp_path = self.cache_dir.join(tmp_name);

        if let Err(err) = tokio::fs::write(&tmp_path, bytes).await {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(err.into());
        }
        if let Err(err) = tokio::fs::rename(&tmp_path, &path).await {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(err.into());
        }

        self.maybe_spawn_eviction();
        Ok(())
    }

    fn maybe_spawn_eviction(&self) {
        if self.is_evicting.load(Ordering::Acquire) {
            return;
        }
        let writes = self.writes_since_eviction.fetch_add(1, Ordering::AcqRel) + 1;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let last = self.last_eviction_epoch_secs.load(Ordering::Acquire);

        if writes < EVICTION_WRITE_THRESHOLD && now.saturating_sub(last) < EVICTION_COOLDOWN_SECS {
            return;
        }

        self.writes_since_eviction.store(0, Ordering::Release);
        self.last_eviction_epoch_secs.store(now, Ordering::Release);

        let cache = self.clone();
        tokio::spawn(async move {
            let _ = cache.evict().await;
        });
    }

    pub async fn evict(&self) -> CoreResult<()> {
        if self
            .is_evicting
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_err()
        {
            return Ok(());
        }

        let result = self.evict_inner().await;
        self.is_evicting.store(false, Ordering::Release);
        result
    }

    async fn evict_inner(&self) -> CoreResult<()> {
        let mut entries = match tokio::fs::read_dir(&self.cache_dir).await {
            Ok(rd) => rd,
            Err(_) => return Ok(()),
        };

        let now = SystemTime::now();
        let mut files: Vec<(PathBuf, u64, SystemTime)> = Vec::new();
        let mut total_size: u64 = 0;

        while let Ok(Some(entry)) = entries.next_entry().await {
            let path = entry.path();
            let meta = match entry.metadata().await {
                Ok(m) if m.is_file() => m,
                _ => continue,
            };
            let modified = meta.modified().unwrap_or(UNIX_EPOCH);

            if path.extension().and_then(|e| e.to_str()) == Some("tmp") {
                if now.duration_since(modified).unwrap_or_default() > STALE_TMP_AGE {
                    let _ = tokio::fs::remove_file(&path).await;
                }
                continue;
            }

            let len = meta.len();
            total_size = total_size.saturating_add(len);
            files.push((path, len, modified));
        }

        if total_size <= self.max_size_bytes {
            return Ok(());
        }

        // Oldest modified first (LRU)
        files.sort_by_key(|(_, _, modified)| *modified);

        for (path, len, _) in files {
            if total_size <= self.max_size_bytes {
                break;
            }
            if tokio::fs::remove_file(&path).await.is_ok() {
                total_size = total_size.saturating_sub(len);
            }
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn round_trips_and_evicts_oldest_entries() {
        let dir = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(dir.path(), 150).unwrap();

        cache.set("a.bin", &vec![1u8; 60]).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;
        cache.set("b.bin", &vec![2u8; 60]).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;
        cache.set("c.bin", &vec![3u8; 60]).await.unwrap();

        assert_eq!(cache.get("a.bin").await.unwrap().len(), 60);
        cache.evict().await.unwrap();

        // Total was 180 > 150, so oldest ("a.bin") must be evicted.
        assert!(!cache.exists("a.bin").await);
        assert!(cache.exists("b.bin").await);
        assert!(cache.exists("c.bin").await);
    }

    #[test]
    fn hashes_unsafe_keys_safely() {
        let dir = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(dir.path(), 1024).unwrap();
        let p = cache.path_for_key("../../etc/passwd");
        assert!(p.starts_with(dir.path()));
    }
}
