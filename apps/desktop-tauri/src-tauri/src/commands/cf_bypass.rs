use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use autakimi_core::{lookup_cookie_for_host, validate_public_url};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use url::Url;

use crate::AppState;

const CF_WINDOW_LABEL: &str = "cf-bypass";
const CF_COOKIES_FILE: &str = "cf-cookies.json";
const CF_UA_FILE: &str = "cf-ua.txt";
const CF_POLL_INTERVAL: Duration = Duration::from_millis(1200);
const CF_MAX_POLL_TICKS: usize = 100; // ~2 minutes

pub fn cf_ua_path(data_dir: &Path) -> PathBuf {
    data_dir.join(CF_UA_FILE)
}

pub fn load_cf_user_agent(data_dir: &Path) -> Option<String> {
    std::fs::read_to_string(cf_ua_path(data_dir))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn persist_cf_user_agent(data_dir: &Path, ua: &str) {
    let trimmed = ua.trim();
    if trimmed.is_empty() {
        return;
    }
    let _ = std::fs::create_dir_all(data_dir);
    let _ = std::fs::write(cf_ua_path(data_dir), trimmed);
}

pub fn cf_cookies_path(data_dir: &Path) -> PathBuf {
    data_dir.join(CF_COOKIES_FILE)
}

pub fn load_cf_cookies(data_dir: &Path) -> HashMap<String, String> {
    let path = cf_cookies_path(data_dir);
    let Ok(bytes) = std::fs::read(path) else {
        return HashMap::new();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

pub fn persist_cf_cookies(data_dir: &Path, cookies: &HashMap<String, String>) {
    let _ = std::fs::create_dir_all(data_dir);
    if let Ok(bytes) = serde_json::to_vec_pretty(cookies) {
        let _ = std::fs::write(cf_cookies_path(data_dir), bytes);
    }
}

fn root_domain(host: &str) -> String {
    let trimmed = host.trim_start_matches('.').to_ascii_lowercase();
    let parts: Vec<&str> = trimmed.split('.').collect();
    if parts.len() >= 2 {
        format!("{}.{}", parts[parts.len() - 2], parts[parts.len() - 1])
    } else {
        trimmed
    }
}

fn capture_cookies_for_url(app: &AppHandle, target: &Url) -> Option<(String, String, bool)> {
    let window = app.get_webview_window(CF_WINDOW_LABEL)?;
    let cookies = window.cookies_for_url(target.clone()).ok()?;
    if cookies.is_empty() {
        return None;
    }
    let has_clearance = cookies.iter().any(|c| c.name() == "cf_clearance");
    let header = cookies
        .iter()
        .map(|c| format!("{}={}", c.name(), c.value()))
        .collect::<Vec<_>>()
        .join("; ");
    let host = target.host_str()?;
    Some((root_domain(host), header, has_clearance))
}

fn spawn_cookie_watcher(app: AppHandle, target: Url, auto_close_on_clearance: bool) {
    let host = target.host_str().unwrap_or_default().to_string();
    let domain_fallback = root_domain(&host);
    tauri::async_runtime::spawn(async move {
        let mut last_header: Option<String> = None;
        let mut solved = false;
        for _ in 0..CF_MAX_POLL_TICKS {
            tokio::time::sleep(CF_POLL_INTERVAL).await;
            if app.get_webview_window(CF_WINDOW_LABEL).is_none() {
                break;
            }
            if let Some((domain, header, has_clearance)) = capture_cookies_for_url(&app, &target) {
                let changed = last_header.as_deref() != Some(header.as_str());
                if changed {
                    last_header = Some(header.clone());
                    if let Some(state) = app.try_state::<AppState>() {
                        let snapshot = {
                            let mut guard = state
                                .cf_cookies
                                .write()
                                .unwrap_or_else(|p| p.into_inner());
                            guard.insert(domain.clone(), header.clone());
                            guard.clone()
                        };
                        persist_cf_cookies(&state.core.data_dir, &snapshot);
                    }
                }
                if has_clearance {
                    solved = true;
                    let _ = app.emit(
                        "cf-status",
                        json!({ "status": "solved", "host": host, "domain": domain }),
                    );
                    if auto_close_on_clearance {
                        if let Some(win) = app.get_webview_window(CF_WINDOW_LABEL) {
                            let _ = win.close();
                        }
                    }
                    break;
                }
            }
        }
        if !solved {
            let _ = app.emit(
                "cf-status",
                json!({ "status": "closed", "host": host, "domain": domain_fallback }),
            );
        }
    });
}

/// Opens a secondary Tauri WebviewWindow for interactive/silent Cloudflare verification
/// and automatically captures & persists session cookies (`cf_clearance`) + matching
/// WebView2 `User-Agent` for reuse in `reqwest`.
#[tauri::command]
pub async fn cf_bypass(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    silent: Option<bool>,
    user_agent: Option<String>,
) -> Result<Value, String> {
    let validated = validate_public_url(&url).map_err(|e| e.to_string())?;
    let is_silent = silent.unwrap_or(false);
    let visible = !is_silent;

    if let Some(ua) = user_agent.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        *state
            .cf_user_agent
            .write()
            .unwrap_or_else(|p| p.into_inner()) = Some(ua.clone());
        persist_cf_user_agent(&state.core.data_dir, &ua);
    }

    if let Some(existing) = app.get_webview_window(CF_WINDOW_LABEL) {
        let _ = existing.navigate(validated.clone());
        if visible {
            let _ = existing.show();
            let _ = existing.set_focus();
        }
        spawn_cookie_watcher(app, validated, true);
        return Ok(json!({ "success": true, "reused": true }));
    }

    WebviewWindowBuilder::new(&app, CF_WINDOW_LABEL, WebviewUrl::External(validated.clone()))
        .title("AutaKimi — Verification")
        .inner_size(980.0, 680.0)
        .visible(visible)
        .center()
        .build()
        .map_err(|e| e.to_string())?;

    spawn_cookie_watcher(app, validated, true);

    Ok(json!({ "success": true, "reused": false }))
}

/// Fetches HTML over HTTP with SSRF validation and automatically replays cached CF cookies.
#[tauri::command]
pub async fn cf_fetch_html(
    state: State<'_, AppState>,
    url: String,
    _silent: Option<bool>,
) -> Result<String, String> {
    let validated = validate_public_url(&url).map_err(|e| e.to_string())?;
    let cookie_header = validated.host_str().and_then(|host| {
        let guard = state
            .cf_cookies
            .read()
            .unwrap_or_else(|p| p.into_inner());
        lookup_cookie_for_host(&guard, host).map(str::to_string)
    });

    let mut req = state.http.get(validated);
    if let Some(cookie) = cookie_header {
        req = req.header(reqwest::header::COOKIE, cookie);
    }
    let ua = state
        .cf_user_agent
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();
    if let Some(ua_val) = ua {
        req = req.header(reqwest::header::USER_AGENT, ua_val);
    }

    let resp = req.send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {} fetching {url}", resp.status()));
    }
    resp.text().await.map_err(|e| e.to_string())
}

/// Clears cached CF cookies from memory, disk, and the `cf-bypass` WebView if open.
#[tauri::command]
pub fn cf_clear_cookies(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    {
        let mut guard = state
            .cf_cookies
            .write()
            .unwrap_or_else(|p| p.into_inner());
        guard.clear();
    }
    let path = cf_cookies_path(&state.core.data_dir);
    if path.exists() {
        let _ = std::fs::remove_file(path);
    }
    if let Some(win) = app.get_webview_window(CF_WINDOW_LABEL) {
        let _ = win.clear_all_browsing_data();
    }
    Ok(json!({ "success": true }))
}
