use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::UpdaterExt;

use crate::AppState;

const RELEASES_API_URL: &str = "https://api.github.com/repos/anasx07/AutaKimi/releases/latest";

/// SemVer-aware comparison (`3.0.0` > `3.0.0-beta.2` > `3.0.0-beta.1`).
fn is_newer_version(candidate: &str, current: &str) -> bool {
    use std::cmp::Ordering;

    fn split(v: &str) -> (Vec<u64>, Option<Vec<String>>) {
        let v = v.trim().trim_start_matches('v');
        let v = v.split('+').next().unwrap_or(v);
        let (core, pre) = match v.split_once('-') {
            Some((c, p)) => (c, Some(p)),
            None => (v, None),
        };
        let nums = core.split('.').map(|s| s.parse().unwrap_or(0)).collect();
        (nums, pre.map(|p| p.split('.').map(str::to_string).collect()))
    }

    let (a_core, a_pre) = split(candidate);
    let (b_core, b_pre) = split(current);
    let len = a_core.len().max(b_core.len());
    for i in 0..len {
        let a = a_core.get(i).copied().unwrap_or(0);
        let b = b_core.get(i).copied().unwrap_or(0);
        match a.cmp(&b) {
            Ordering::Equal => {}
            o => return o == Ordering::Greater,
        }
    }
    match (a_pre, b_pre) {
        (None, None) | (Some(_), None) => false,
        (None, Some(_)) => true,
        (Some(a), Some(b)) => {
            for i in 0..a.len().max(b.len()) {
                match (a.get(i), b.get(i)) {
                    (None, Some(_)) => return false,
                    (Some(_), None) => return true,
                    (Some(x), Some(y)) => {
                        let ord = match (x.parse::<u64>(), y.parse::<u64>()) {
                            (Ok(n), Ok(m)) => n.cmp(&m),
                            (Ok(_), Err(_)) => Ordering::Less,
                            (Err(_), Ok(_)) => Ordering::Greater,
                            _ => x.cmp(y),
                        };
                        if ord != Ordering::Equal {
                            return ord == Ordering::Greater;
                        }
                    }
                    (None, None) => {}
                }
            }
            false
        }
    }
}

#[tauri::command]
pub async fn updater_check_for_updates(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let current = env!("CARGO_PKG_VERSION");

    // 1. Prefer native signed Tauri updater (`latest.json`) when available
    if let Ok(updater) = app.updater() {
        if let Ok(Some(update)) = updater.check().await {
            return Ok(json!({
                "updateAvailable": true,
                "nativeUpdater": true,
                "currentVersion": current,
                "version": update.version,
                "releaseUrl": "https://github.com/anasx07/AutaKimi/releases/latest",
                "releaseNotes": update.body.unwrap_or_default()
            }));
        }
    }

    // 2. Fallback to GitHub Releases API (handles transition releases without latest.json)
    let resp = state
        .http
        .get(RELEASES_API_URL)
        .header("User-Agent", format!("AutaKimi/{current}"))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Ok(json!({
            "updateAvailable": false,
            "nativeUpdater": false,
            "currentVersion": current
        }));
    }

    let body: Value = resp.json().await.map_err(|e| e.to_string())?;
    let tag = body
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim_start_matches('v');
    let html_url = body
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/anasx07/AutaKimi/releases/latest");
    let notes = body.get("body").and_then(|v| v.as_str()).unwrap_or("");

    let update_available = !tag.is_empty() && is_newer_version(tag, current);
    Ok(json!({
        "updateAvailable": update_available,
        "nativeUpdater": false,
        "currentVersion": current,
        "version": tag,
        "releaseUrl": html_url,
        "releaseNotes": notes
    }))
}

#[tauri::command]
pub async fn updater_download_and_install(app: AppHandle) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No signed update package available".to_string())?;

    let version = update.version.clone();
    let app_for_progress = app.clone();
    let mut downloaded: u64 = 0;

    update
        .download_and_install(
            move |chunk_length, content_length| {
                downloaded += chunk_length as u64;
                let total = content_length.unwrap_or(0);
                let percent = if total > 0 {
                    (downloaded as f64 / total as f64) * 100.0
                } else {
                    0.0
                };
                let _ = app_for_progress.emit(
                    "app-update-progress",
                    json!({
                        "status": "downloading",
                        "version": version,
                        "progress": {
                            "percent": percent,
                            "bytesPerSecond": 0,
                            "total": total,
                            "transferred": downloaded
                        }
                    }),
                );
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;

    let _ = app.emit(
        "app-update-progress",
        json!({ "status": "downloaded" }),
    );
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::is_newer_version;

    #[test]
    fn semver_prerelease_ordering() {
        assert!(is_newer_version("3.0.0-beta.2", "3.0.0-beta.1"));
        assert!(is_newer_version("3.0.0", "3.0.0-beta.1"));
        assert!(is_newer_version("3.0.1", "3.0.0"));
        assert!(is_newer_version("3.0.0-beta.1", "2.5.0"));
        assert!(!is_newer_version("3.0.0-beta.1", "3.0.0-beta.1"));
        assert!(!is_newer_version("3.0.0-beta.1", "3.0.0"));
        assert!(!is_newer_version("2.5.0", "3.0.0-beta.1"));
    }
}
