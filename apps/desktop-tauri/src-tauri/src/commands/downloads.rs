use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use autakimi_core::{
    download_batch, lookup_cookie_for_host, DiskCache, DownloadTaskItem,
    DEFAULT_DOWNLOAD_CONCURRENCY, DEFAULT_MAX_RETRIES,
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

const DEFAULT_DOWNLOAD_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn infer_page_extension(page_url: &str) -> &'static str {
    let lower = url::Url::parse(page_url)
        .ok()
        .map(|u| u.path().to_ascii_lowercase())
        .unwrap_or_else(|| page_url.split('?').next().unwrap_or(page_url).to_ascii_lowercase());
    if lower.ends_with(".webp") {
        "webp"
    } else if lower.ends_with(".png") {
        "png"
    } else if lower.ends_with(".gif") {
        "gif"
    } else if lower.ends_with(".avif") {
        "avif"
    } else if lower.ends_with(".jpeg") {
        "jpeg"
    } else {
        "jpg"
    }
}

fn enrich_download_headers(
    base_headers: &HashMap<String, String>,
    cf_cookies: &HashMap<String, String>,
    cf_user_agent: Option<&str>,
    page_url: &str,
) -> HashMap<String, String> {
    let mut out = base_headers.clone();
    let has_ua = out.keys().any(|k| k.eq_ignore_ascii_case("user-agent"));
    if !has_ua {
        let ua = cf_user_agent
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_DOWNLOAD_UA);
        out.insert("User-Agent".to_string(), ua.to_string());
    }
    let has_cookie = out.keys().any(|k| k.eq_ignore_ascii_case("cookie"));
    if !has_cookie {
        if let Ok(parsed) = url::Url::parse(page_url) {
            if let Some(host) = parsed.host_str() {
                if let Some(cookie) = lookup_cookie_for_host(cf_cookies, host) {
                    out.insert("Cookie".to_string(), cookie.to_string());
                }
            }
        }
    }
    out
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

    let _ = std::fs::create_dir_all(&dest_dir);
    let _ = std::fs::write(
        dest_dir.join("meta.json"),
        serde_json::to_vec(&json!({
            "mangaId": args.manga_id,
            "chapterId": args.chapter_id,
            "totalPages": total,
            "mediaType": args.media_type
        }))
        .unwrap_or_default(),
    );

    let cf_cookies_snapshot = state
        .cf_cookies
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();
    let cf_ua_snapshot = state
        .cf_user_agent
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();

    let items: Vec<DownloadTaskItem> = args
        .page_urls
        .into_iter()
        .enumerate()
        .map(|(idx, url)| {
            let ext = infer_page_extension(&url);
            let enriched_headers = enrich_download_headers(
                &headers,
                &cf_cookies_snapshot,
                cf_ua_snapshot.as_deref(),
                &url,
            );
            DownloadTaskItem {
                url,
                dest_path: dest_dir.join(format!("{:03}.{ext}", idx + 1)),
                headers: enriched_headers,
            }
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

fn count_downloaded_pages(dir: &std::path::Path) -> usize {
    std::fs::read_dir(dir)
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| {
                    e.file_name()
                        .to_str()
                        .map(|n| n != "meta.json")
                        .unwrap_or(false)
                })
                .count()
        })
        .unwrap_or(0)
}

fn read_chapter_status(
    state: &AppState,
    manga_id: &str,
    chapter_id: &str,
    dir: &std::path::Path,
) -> Value {
    let key = make_key(manga_id, chapter_id);
    let active = state
        .download_cancels
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .contains_key(&key);

    if !dir.exists() {
        return json!({
            "status": if active { "downloading" } else { "none" },
            "totalPages": 0,
            "cachedPages": 0,
            "progress": 0
        });
    }

    let meta: Value = std::fs::read(dir.join("meta.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_else(|| json!({}));
    let cached = count_downloaded_pages(dir);
    let total = meta
        .get("totalPages")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .unwrap_or(cached);
    let progress = if total > 0 {
        ((cached as f64 / total as f64) * 100.0).min(100.0).round() as u64
    } else {
        0
    };
    let status = if active {
        "downloading"
    } else if total > 0 && cached >= total {
        "completed"
    } else if cached > 0 {
        "partial"
    } else {
        "none"
    };

    json!({
        "mangaId": manga_id,
        "chapterId": chapter_id,
        "status": status,
        "totalPages": total,
        "cachedPages": cached,
        "progress": progress
    })
}

#[tauri::command]
pub fn download_get_status(state: State<'_, AppState>, args: DownloadKeyArgs) -> Value {
    let dir = chapter_dir(&state.core.data_dir, &args.manga_id, &args.chapter_id);
    read_chapter_status(&state, &args.manga_id, &args.chapter_id, &dir)
}

#[tauri::command]
pub fn download_get_manga_downloads(state: State<'_, AppState>, manga_id: String) -> Vec<Value> {
    let m_hash = DiskCache::hash_key(&manga_id);
    let manga_dir = state.core.data_dir.join("downloads").join(m_hash);
    let Ok(rd) = std::fs::read_dir(&manga_dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in rd.flatten() {
        if !entry.path().is_dir() {
            continue;
        }
        let meta: Value = std::fs::read(entry.path().join("meta.json"))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_else(|| json!({}));
        let chapter_id = meta
            .get("chapterId")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        if !chapter_id.is_empty() {
            out.push(read_chapter_status(&state, &manga_id, &chapter_id, &entry.path()));
        }
    }
    out
}

#[tauri::command]
pub fn download_get_all_manga_downloads(state: State<'_, AppState>) -> Vec<Value> {
    let root = state.core.data_dir.join("downloads");
    let Ok(rd) = std::fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for manga_entry in rd.flatten() {
        if !manga_entry.path().is_dir() {
            continue;
        }
        let Ok(ch_rd) = std::fs::read_dir(manga_entry.path()) else {
            continue;
        };
        for ch_entry in ch_rd.flatten() {
            if !ch_entry.path().is_dir() {
                continue;
            }
            let meta: Value = std::fs::read(ch_entry.path().join("meta.json"))
                .ok()
                .and_then(|b| serde_json::from_slice(&b).ok())
                .unwrap_or_else(|| json!({}));
            let manga_id = meta
                .get("mangaId")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let chapter_id = meta
                .get("chapterId")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            if !manga_id.is_empty() && !chapter_id.is_empty() {
                out.push(read_chapter_status(
                    &state,
                    &manga_id,
                    &chapter_id,
                    &ch_entry.path(),
                ));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn infers_real_image_extension_from_page_url() {
        assert_eq!(infer_page_extension("https://cdn.example.com/01.webp?t=1"), "webp");
        assert_eq!(infer_page_extension("https://cdn.example.com/02.PNG"), "png");
        assert_eq!(infer_page_extension("https://cdn.example.com/03.avif"), "avif");
        assert_eq!(infer_page_extension("https://cdn.example.com/04.gif"), "gif");
        assert_eq!(infer_page_extension("https://cdn.example.com/05.jpeg"), "jpeg");
        assert_eq!(infer_page_extension("https://cdn.example.com/page?id=9"), "jpg");
    }

    #[test]
    fn enriches_download_headers_with_cf_cookies_and_default_ua() {
        let base = HashMap::new();
        let mut cf = HashMap::new();
        cf.insert("example.com".to_string(), "cf_clearance=abc".to_string());

        let enriched = enrich_download_headers(
            &base,
            &cf,
            Some("Mozilla/5.0 WebView2/131.0"),
            "https://cdn.example.com/p/1.webp",
        );
        assert_eq!(
            enriched.get("User-Agent").map(String::as_str),
            Some("Mozilla/5.0 WebView2/131.0")
        );
        assert_eq!(enriched.get("Cookie").map(String::as_str), Some("cf_clearance=abc"));

        // Falls back to default UA when no captured WebView2 UA exists
        let fallback = enrich_download_headers(&base, &cf, None, "https://cdn.example.com/p/1.webp");
        assert_eq!(
            fallback.get("User-Agent").map(String::as_str),
            Some(DEFAULT_DOWNLOAD_UA)
        );

        // Explicit Cookie and User-Agent must not be overwritten
        let mut custom = HashMap::new();
        custom.insert("user-agent".to_string(), "CustomUA/1.0".to_string());
        custom.insert("cookie".to_string(), "session=xyz".to_string());
        let kept = enrich_download_headers(
            &custom,
            &cf,
            Some("Mozilla/5.0 WebView2/131.0"),
            "https://cdn.example.com/p/1.webp",
        );
        assert_eq!(kept.get("user-agent").map(String::as_str), Some("CustomUA/1.0"));
        assert_eq!(kept.get("cookie").map(String::as_str), Some("session=xyz"));
        assert!(!kept.contains_key("User-Agent"));
        assert!(!kept.contains_key("Cookie"));
    }
}
