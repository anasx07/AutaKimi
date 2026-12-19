use autakimi_core::compare_versions;
use serde_json::{json, Value};
use tauri::State;

use crate::AppState;

const RELEASES_API_URL: &str = "https://api.github.com/repos/anasx07/AutaKimi/releases/latest";

#[tauri::command]
pub async fn updater_check_for_updates(state: State<'_, AppState>) -> Result<Value, String> {
    let current = env!("CARGO_PKG_VERSION");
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

    let update_available = !tag.is_empty() && compare_versions(tag, current) > 0;
    Ok(json!({
        "updateAvailable": update_available,
        "currentVersion": current,
        "version": tag,
        "releaseUrl": html_url,
        "releaseNotes": notes
    }))
}
