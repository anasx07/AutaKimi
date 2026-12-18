use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use autakimi_core::{
    download_batch, DiskCache, DownloadTaskItem, DEFAULT_DOWNLOAD_CONCURRENCY, DEFAULT_MAX_RETRIES,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

use crate::AppState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadStartArgs {
    pub manga_id: String,
    pub chapter_id: String,
    pub page_urls: Vec<String>,
    #[serde(rename = "type", default = "default_media_type")]
    pub media_type: String,
    pub headers: Option<HashMap<String, String>>,
}

fn default_media_type() -> String {
    "manga".to_string()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadKeyArgs {
    pub manga_id: String,
    pub chapter_id: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadEventPayload {
    #[serde(rename = "type")]
    event_type: String,
    manga_id: String,
    chapter_id: String,
    cached: usize,
    total: usize,
    media_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

fn chapter_dir(base_dir: &std::path::Path, manga_id: &str, chapter_id: &str) -> PathBuf {
    let m_hash = DiskCache::hash_key(manga_id);
    let c_hash = DiskCache::hash_key(chapter_id);
    base_dir.join("downloads").join(m_hash).join(c_hash)
}

fn make_key(manga_id: &str, chapter_id: &str) -> String {
    format!("{manga_id}::{chapter_id}")
}

#[tauri::command]
pub async fn download_start(
    app: AppHandle,
    state: State<'_, AppState>,
    args: DownloadStartArgs,
) -> Result<Value, String> {
    let key = make_key(&args.manga_id, &args.chapter_id);
    let cancel_flag = Arc::new(AtomicBool::new(false));
    state
        .download_cancels
        .write()
        .unwrap_or_else(|p| p.into_inner())
        .insert(key.clone(), cancel_flag.clone());

    let dest_dir = chapter_dir(&state.core.data_dir, &args.manga_id, &args.chapter_id);
    let headers = args.headers.unwrap_or_default();
    let total = args.page_urls.len();

    let items: Vec<DownloadTaskItem> = args
        .page_urls
        .into_iter()
        .enumerate()
        .map(|(idx, url)| DownloadTaskItem {
            url,
            dest_path: dest_dir.join(format!("{:03}.jpg", idx + 1)),
            headers: headers.clone(),
        })
        .collect();

    let client = state.http.clone();
    let cancels = state.download_cancels.clone();
    let manga_id = args.manga_id.clone();
    let chapter_id = args.chapter_id.clone();
    let media_type = args.media_type.clone();

    let _ = app.emit(
        "download-event",
        DownloadEventPayload {
            event_type: "started".into(),
            manga_id: manga_id.clone(),
            chapter_id: chapter_id.clone(),
            cached: 0,
            total,
            media_type: media_type.clone(),
            error: None,
        },
    );

    tauri::async_runtime::spawn(async move {
        let app_progress = app.clone();
        let m_id = manga_id.clone();
        let c_id = chapter_id.clone();
        let m_type = media_type.clone();

        let res = download_batch(
            client,
            items,
            DEFAULT_DOWNLOAD_CONCURRENCY,
            DEFAULT_MAX_RETRIES,
            cancel_flag,
            move |completed, total_count| {
                let _ = app_progress.emit(
                    "download-event",
                    DownloadEventPayload {
                        event_type: "progress".into(),
                        manga_id: m_id.clone(),
                        chapter_id: c_id.clone(),
                        cached: completed,
                        total: total_count,
                        media_type: m_type.clone(),
                        error: None,
                    },
                );
            },
        )
        .await;

        cancels
            .write()
            .unwrap_or_else(|p| p.into_inner())
            .remove(&key);

        match res {
            Ok(outcome) => {
                let event_type = if outcome.cancelled {
                    "cancelled"
                } else {
                    "completed"
                };
                let _ = app.emit(
                    "download-event",
                    DownloadEventPayload {
                        event_type: event_type.into(),
                        manga_id,
                        chapter_id,
                        cached: outcome.completed,
                        total: outcome.total,
                        media_type,
                        error: None,
                    },
                );
            }
            Err(err) => {
                let _ = app.emit(
                    "download-event",
                    DownloadEventPayload {
                        event_type: "error".into(),
                        manga_id,
                        chapter_id,
                        cached: 0,
                        total,
                        media_type,
                        error: Some(err.to_string()),
                    },
                );
            }
        }
    });

    Ok(json!({ "started": true, "total": total }))
}

#[tauri::command]
pub fn download_cancel(state: State<'_, AppState>, args: DownloadKeyArgs) -> Result<(), String> {
    let key = make_key(&args.manga_id, &args.chapter_id);
    if let Some(flag) = state
        .download_cancels
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .get(&key)
    {
        flag.store(true, Ordering::Release);
    }
    Ok(())
}

#[tauri::command]
pub fn download_remove(state: State<'_, AppState>, args: DownloadKeyArgs) -> Result<(), String> {
    let root = state.core.data_dir.join("downloads");
    let target = chapter_dir(&state.core.data_dir, &args.manga_id, &args.chapter_id);
    if target.exists() {
        let canon_root = std::fs::canonicalize(&root).map_err(|e| e.to_string())?;
        let canon_target = std::fs::canonicalize(&target).map_err(|e| e.to_string())?;
        if !canon_target.starts_with(&canon_root) {
            return Err("Blocked path traversal in download_remove".into());
        }
        std::fs::remove_dir_all(&canon_target).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn download_clear_all(state: State<'_, AppState>) -> Result<(), String> {
    let root = state.core.data_dir.join("downloads");
    if root.exists() {
        std::fs::remove_dir_all(&root).map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    }
    Ok(())
}
