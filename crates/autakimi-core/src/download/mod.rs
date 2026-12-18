use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use tokio::sync::Semaphore;

use crate::error::{CoreError, CoreResult};
use crate::security::ssrf::validate_public_url;

pub const DEFAULT_DOWNLOAD_CONCURRENCY: usize = 4;
pub const DEFAULT_MAX_RETRIES: usize = 2;

#[derive(Debug, Clone)]
pub struct DownloadTaskItem {
    pub url: String,
    pub dest_path: PathBuf,
    pub headers: HashMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadBatchResult {
    pub total: usize,
    pub completed: usize,
    pub cancelled: bool,
}

pub fn build_header_map(headers: &HashMap<String, String>) -> HeaderMap {
    let mut map = HeaderMap::new();
    for (k, v) in headers {
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.trim().as_bytes()),
            HeaderValue::from_str(v.trim()),
        ) {
            map.insert(name, val);
        }
    }
    map
}

/// Downloads a batch of files (manga pages or HLS segments) concurrently using
/// a bounded `Semaphore` pool with exponential backoff retries and SSRF validation.
pub async fn download_batch<F>(
    client: reqwest::Client,
    items: Vec<DownloadTaskItem>,
    concurrency: usize,
    max_retries: usize,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> CoreResult<DownloadBatchResult>
where
    F: Fn(usize, usize) + Send + Sync + 'static,
{
    let total = items.len();
    if total == 0 {
        return Ok(DownloadBatchResult {
            total: 0,
            completed: 0,
            cancelled: false,
        });
    }

    let pool_size = concurrency.max(1).min(total);
    let semaphore = Arc::new(Semaphore::new(pool_size));
    let completed = Arc::new(AtomicUsize::new(0));
    let progress_cb = Arc::new(on_progress);
    let mut handles = Vec::with_capacity(total);

    for item in items {
        let permit_sem = semaphore.clone();
        let client = client.clone();
        let cancel = cancel_flag.clone();
        let done = completed.clone();
        let cb = progress_cb.clone();

        handles.push(tokio::spawn(async move {
            let _permit = permit_sem
                .acquire_owned()
                .await
                .map_err(|_| CoreError::InvalidInput("Download semaphore closed".into()))?;

            if cancel.load(Ordering::Acquire) {
                return Ok(());
            }

            download_single_with_retry(&client, &item, max_retries, &cancel).await?;

            let count = done.fetch_add(1, Ordering::AcqRel) + 1;
            cb(count, total);
            Ok::<(), CoreError>(())
        }));
    }

    for handle in handles {
        match handle.await {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                cancel_flag.store(true, Ordering::Release);
                return Err(e);
            }
            Err(join_err) => {
                cancel_flag.store(true, Ordering::Release);
                return Err(CoreError::InvalidInput(format!(
                    "Download worker panicked: {join_err}"
                )));
            }
        }
    }

    Ok(DownloadBatchResult {
        total,
        completed: completed.load(Ordering::Acquire),
        cancelled: cancel_flag.load(Ordering::Acquire),
    })
}

async fn download_single_with_retry(
    client: &reqwest::Client,
    item: &DownloadTaskItem,
    max_retries: usize,
    cancel_flag: &AtomicBool,
) -> CoreResult<()> {
    let validated = validate_public_url(&item.url)?;
    let headers = build_header_map(&item.headers);

    if let Some(parent) = item.dest_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let mut last_err: Option<CoreError> = None;

    for attempt in 0..=max_retries {
        if cancel_flag.load(Ordering::Acquire) {
            return Ok(());
        }

        match client
            .get(validated.clone())
            .headers(headers.clone())
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                let bytes = resp
                    .bytes()
                    .await
                    .map_err(|e| CoreError::InvalidInput(format!("Failed reading body: {e}")))?;
                let tmp_path = item
                    .dest_path
                    .with_extension(format!("{}.tmp", uuid::Uuid::new_v4().simple()));
                if let Err(e) = tokio::fs::write(&tmp_path, &bytes).await {
                    let _ = tokio::fs::remove_file(&tmp_path).await;
                    return Err(e.into());
                }
                if let Err(e) = tokio::fs::rename(&tmp_path, &item.dest_path).await {
                    let _ = tokio::fs::remove_file(&tmp_path).await;
                    return Err(e.into());
                }
                return Ok(());
            }
            Ok(resp) => {
                last_err = Some(CoreError::InvalidInput(format!(
                    "HTTP {} downloading {}",
                    resp.status(),
                    item.url
                )));
            }
            Err(e) => {
                last_err = Some(CoreError::InvalidInput(format!(
                    "Network error downloading {}: {e}",
                    item.url
                )));
            }
        }

        if attempt < max_retries && !cancel_flag.load(Ordering::Acquire) {
            tokio::time::sleep(Duration::from_millis(400 * (attempt as u64 + 1))).await;
        }
    }

    Err(last_err.unwrap_or_else(|| CoreError::InvalidInput("Download failed".into())))
}
