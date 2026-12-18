use autakimi_core::validate_public_url;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

use crate::AppState;

const CF_WINDOW_LABEL: &str = "cf-bypass";

/// Opens a secondary Tauri WebviewWindow for interactive Cloudflare verification.
#[tauri::command]
pub async fn cf_bypass(
    app: AppHandle,
    url: String,
    silent: Option<bool>,
) -> Result<Value, String> {
    let validated = validate_public_url(&url).map_err(|e| e.to_string())?;
    let visible = !silent.unwrap_or(false);

    if let Some(existing) = app.get_webview_window(CF_WINDOW_LABEL) {
        let _ = existing.navigate(validated);
        if visible {
            let _ = existing.show();
            let _ = existing.set_focus();
        }
        return Ok(json!({ "success": true, "reused": true }));
    }

    WebviewWindowBuilder::new(&app, CF_WINDOW_LABEL, WebviewUrl::External(validated))
        .title("AutaKimi — Verification")
        .inner_size(980.0, 680.0)
        .visible(visible)
        .center()
        .build()
        .map_err(|e| e.to_string())?;

    Ok(json!({ "success": true, "reused": false }))
}

/// Fetches HTML over HTTP with SSRF validation.
#[tauri::command]
pub async fn cf_fetch_html(
    state: State<'_, AppState>,
    url: String,
    _silent: Option<bool>,
) -> Result<String, String> {
    let validated = validate_public_url(&url).map_err(|e| e.to_string())?;
    let resp = state
        .http
        .get(validated)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {} fetching {url}", resp.status()));
    }
    resp.text().await.map_err(|e| e.to_string())
}
