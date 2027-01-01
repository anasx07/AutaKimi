use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use autakimi_core::runtime::WebviewFetchResponse;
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
                        state.proxy_state.set_cf_cookies(snapshot.clone());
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
        state.proxy_state.set_cf_user_agent(Some(ua.clone()));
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

const CF_FETCHER_LABEL: &str = "cf-fetcher";
const CF_WEBVIEW_HOST_TTL: Duration = Duration::from_secs(30 * 60); // 30 minutes
#[cfg(windows)]
const CF_HTML_CACHE_TTL: Duration = Duration::from_secs(15); // 15s dedupe/cache for parallel calls

#[cfg(windows)]
static CF_FETCHER_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
#[cfg(windows)]
static CF_FETCHER_NAV_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

static CF_WEBVIEW_HOSTS: std::sync::LazyLock<
    std::sync::Mutex<HashMap<String, std::time::Instant>>,
> = std::sync::LazyLock::new(|| std::sync::Mutex::new(HashMap::new()));

static CF_HTML_CACHE: std::sync::LazyLock<
    std::sync::Mutex<HashMap<String, (std::time::Instant, String)>>,
> = std::sync::LazyLock::new(|| std::sync::Mutex::new(HashMap::new()));

fn normalize_host(host: &str) -> String {
    let lower = host.trim().to_ascii_lowercase();
    lower.strip_prefix("www.").unwrap_or(&lower).to_string()
}

#[cfg(any(windows, test))]
fn normalize_path(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    if trimmed.is_empty() {
        "/".to_string()
    } else {
        trimmed.to_string()
    }
}

#[cfg(any(windows, test))]
fn normalize_cache_key(url: &Url) -> String {
    let host = url.host_str().map(normalize_host).unwrap_or_default();
    let path = normalize_path(url.path());
    match url.query() {
        Some(q) if !q.is_empty() => format!("{}://{}{}?{}", url.scheme(), host, path, q),
        _ => format!("{}://{}{}", url.scheme(), host, path),
    }
}

#[cfg(any(windows, test))]
pub fn mark_cf_webview_host(url: &str) {
    let Ok(parsed) = Url::parse(url) else { return };
    let Some(host) = parsed.host_str() else { return };
    if let Ok(mut map) = CF_WEBVIEW_HOSTS.lock() {
        map.insert(normalize_host(host), std::time::Instant::now());
    }
}

pub fn is_cf_webview_host(url: &str) -> bool {
    let Ok(parsed) = Url::parse(url) else { return false };
    let Some(host) = parsed.host_str() else { return false };
    let key = normalize_host(host);
    if let Ok(mut map) = CF_WEBVIEW_HOSTS.lock() {
        if let Some(ts) = map.get(&key) {
            if ts.elapsed() < CF_WEBVIEW_HOST_TTL {
                return true;
            }
            map.remove(&key);
        }
    }
    false
}

#[cfg(windows)]
fn get_cf_html_cache(key: &str) -> Option<String> {
    let mut map = CF_HTML_CACHE.lock().ok()?;
    if let Some((ts, html)) = map.get(key) {
        if ts.elapsed() < CF_HTML_CACHE_TTL {
            return Some(html.clone());
        }
        map.remove(key);
    }
    None
}

#[cfg(windows)]
fn put_cf_html_cache(key: String, html: String) {
    if let Ok(mut map) = CF_HTML_CACHE.lock() {
        map.retain(|_, (ts, _)| ts.elapsed() < CF_HTML_CACHE_TTL);
        if map.len() > 32 {
            map.clear();
        }
        map.insert(key, (std::time::Instant::now(), html));
    }
}

pub fn clear_cf_smart_caches() {
    if let Ok(mut map) = CF_WEBVIEW_HOSTS.lock() {
        map.clear();
    }
    if let Ok(mut map) = CF_HTML_CACHE.lock() {
        map.clear();
    }
}

#[cfg(any(windows, test))]
fn current_host_matches_target(current_href: &str, target: &Url) -> bool {
    let Ok(current) = Url::parse(current_href) else {
        return false;
    };
    if current.scheme() != "http" && current.scheme() != "https" {
        return false;
    }
    let (Some(cur_host), Some(target_host)) = (current.host_str(), target.host_str()) else {
        return false;
    };
    normalize_host(cur_host) == normalize_host(target_host)
}

#[cfg(any(windows, test))]
fn current_url_matches_target(current_href: &str, target: &Url) -> bool {
    if !current_host_matches_target(current_href, target) {
        return false;
    }
    let Ok(current) = Url::parse(current_href) else {
        return false;
    };
    normalize_path(current.path()) == normalize_path(target.path())
}

/// Mihon-style WebView2 HTML fetch fallback.
/// Only called when `reqwest` receives a Cloudflare 403/503 challenge on a domain
/// where the user has already completed manual verification in WebView2.
#[cfg(windows)]
pub async fn fetch_html_via_webview(app: AppHandle, url: String) -> Option<String> {
    let validated = validate_public_url(&url).ok()?;
    let cache_key = normalize_cache_key(&validated);

    // 1. Fast cache hit (avoids locking or touching WebView2 at all).
    if let Some(cached) = get_cf_html_cache(&cache_key) {
        return Some(cached);
    }

    let _guard = CF_FETCHER_LOCK.lock().await;

    // 2. Re-check cache after acquiring lock — deduplicates concurrent calls
    //    (e.g. fetchMangaDetails + fetchChapters hitting the same URL together).
    if let Some(cached) = get_cf_html_cache(&cache_key) {
        return Some(cached);
    }

    let nav_token = CF_FETCHER_NAV_SEQ
        .fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        .to_string();

    // 3. Fast same-origin fetch() inside the already-warm WebView2 window (~150-300ms,
    //    skips downloading CSS, JS, fonts, ads, and images). Falls back to navigate() on error/CF.
    let window = if let Some(existing) = app.get_webview_window(CF_FETCHER_LABEL) {
        if let Some(href) = eval_webview2_string(&existing, "window.location.href").await {
            if current_host_matches_target(&href, &validated) {
                let url_json = serde_json::to_string(&validated.to_string()).ok()?;
                let slot = format!("__autakimi_get_{nav_token}");
                let start_script = format!(
                    r#"(function() {{
                        window['{slot}'] = null;
                        fetch({url_json}, {{ method: 'GET', credentials: 'include' }})
                          .then(function(r) {{
                            return r.text().then(function(t) {{
                              window['{slot}'] = JSON.stringify({{ ok: true, status: r.status, body: t }});
                            }});
                          }})
                          .catch(function(e) {{
                            window['{slot}'] = JSON.stringify({{ ok: false, error: String(e) }});
                          }});
                        return 'started';
                    }})()"#
                );
                let _ = eval_webview2_string(&existing, &start_script).await;
                let poll_script = format!("window['{slot}']");
                for _ in 0..25 {
                    tokio::time::sleep(Duration::from_millis(120)).await;
                    if let Some(raw) = eval_webview2_string(&existing, &poll_script).await {
                        if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                            let _ = eval_webview2_string(
                                &existing,
                                &format!("delete window['{slot}'];"),
                            )
                            .await;
                            let ok = parsed.get("ok").and_then(Value::as_bool).unwrap_or(false);
                            let status = parsed.get("status").and_then(Value::as_u64).unwrap_or(0);
                            let body = parsed.get("body").and_then(Value::as_str).unwrap_or("");
                            let is_cf = body.contains("Just a moment")
                                || body.contains("challenges.cloudflare.com")
                                || body.contains("_cf_chl_opt");
                            if ok && (200..300).contains(&status) && !is_cf && body.len() > 200 {
                                let html = body.to_string();
                                mark_cf_webview_host(&url);
                                put_cf_html_cache(cache_key, html.clone());
                                return Some(html);
                            }
                            break;
                        }
                    }
                }
            }
        }

        // Stamp the previous document before navigating so tick 1 cannot return stale HTML,
        // even when re-fetching the exact same URL.
        let mark_script = format!("window.__autakimi_nav_token = '{nav_token}';");
        let _ = eval_webview2_string(&existing, &mark_script).await;
        let _ = existing.navigate(validated.clone());
        existing
    } else {
        WebviewWindowBuilder::new(&app, CF_FETCHER_LABEL, WebviewUrl::External(validated.clone()))
            .title("AutaKimi — Loader")
            .inner_size(980.0, 680.0)
            .visible(false)
            .build()
            .ok()?
    };

    // Poll until the new document finishes loading on the target host and is not a CF challenge.
    let probe_script = format!(
        r#"(function() {{
        var href = window.location ? window.location.href : '';
        var stale = window.__autakimi_nav_token === '{nav_token}';
        var title = document.title || '';
        var html = document.documentElement ? document.documentElement.outerHTML : '';
        var isCf = title.indexOf('Just a moment') !== -1
            || html.indexOf('challenges.cloudflare.com') !== -1
            || html.indexOf('_cf_chl_opt') !== -1;
        return JSON.stringify({{
            href: href,
            stale: stale,
            ready: document.readyState === 'complete',
            isCf: isCf,
            len: html.length,
            html: (!stale && !isCf && document.readyState === 'complete') ? html : ''
        }});
    }})()"#
    );

    const CF_CHALLENGE_GRACE_TICKS: u8 = 10; // ~5s for CF JS auto-check/redirect to finish
    let mut consecutive_cf_ready_ticks: u8 = 0;

    for _ in 0..24 {
        tokio::time::sleep(Duration::from_millis(500)).await;
        if let Some(json_str) = eval_webview2_string(&window, &probe_script).await {
            if let Ok(parsed) = serde_json::from_str::<Value>(&json_str) {
                let stale = parsed.get("stale").and_then(Value::as_bool).unwrap_or(false);
                if stale {
                    consecutive_cf_ready_ticks = 0;
                    continue;
                }
                let href = parsed.get("href").and_then(Value::as_str).unwrap_or("");
                if !current_url_matches_target(href, &validated) {
                    consecutive_cf_ready_ticks = 0;
                    continue;
                }
                let ready = parsed.get("ready").and_then(Value::as_bool).unwrap_or(false);
                let is_cf = parsed.get("isCf").and_then(Value::as_bool).unwrap_or(true);
                let html = parsed.get("html").and_then(Value::as_str).unwrap_or("");
                if ready && !is_cf && html.len() > 200 {
                    let result = html.to_string();
                    mark_cf_webview_host(&url);
                    put_cf_html_cache(cache_key, result.clone());
                    return Some(result);
                }
                if ready && is_cf {
                    consecutive_cf_ready_ticks = consecutive_cf_ready_ticks.saturating_add(1);
                    if consecutive_cf_ready_ticks >= CF_CHALLENGE_GRACE_TICKS {
                        // Persistent interactive challenge; let caller open manual window.
                        return None;
                    }
                } else {
                    consecutive_cf_ready_ticks = 0;
                }
            }
        }
    }

    None
}

#[cfg(any(windows, test))]
fn filter_safe_fetch_headers(headers: &HashMap<String, String>) -> HashMap<String, String> {
    const FORBIDDEN: &[&str] = &[
        "cookie",
        "user-agent",
        "referer",
        "origin",
        "host",
        "content-length",
        "accept-encoding",
        "connection",
    ];
    headers
        .iter()
        .filter(|(k, _)| {
            let lower = k.trim().to_ascii_lowercase();
            !lower.is_empty()
                && !FORBIDDEN.contains(&lower.as_str())
                && !lower.starts_with("sec-")
                && !lower.starts_with("proxy-")
        })
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect()
}

/// Same-origin WebView2 POST fallback for CF-challenged endpoints such as
/// `admin-ajax.php` (`madara_load_more`) or `/api/...`.
#[cfg(windows)]
pub async fn fetch_post_via_webview(
    app: AppHandle,
    url: String,
    body: String,
    headers: HashMap<String, String>,
) -> Option<WebviewFetchResponse> {
    let validated = validate_public_url(&url).ok()?;
    let origin_str = validated.origin().ascii_serialization();
    let origin_url = Url::parse(&origin_str).ok()?;
    let _guard = CF_FETCHER_LOCK.lock().await;

    let window = if let Some(existing) = app.get_webview_window(CF_FETCHER_LABEL) {
        existing
    } else {
        WebviewWindowBuilder::new(&app, CF_FETCHER_LABEL, WebviewUrl::External(origin_url.clone()))
            .title("AutaKimi — Loader")
            .inner_size(980.0, 680.0)
            .visible(false)
            .build()
            .ok()?
    };

    // Ensure the hidden WebView2 document is on the target origin so `fetch` runs same-origin
    // with the Chromium TLS/HTTP2 session and `cf_clearance` cookies.
    let href_now = eval_webview2_string(
        &window,
        "(function(){ return window.location ? window.location.href : ''; })()",
    )
    .await
    .unwrap_or_default();

    if !current_host_matches_target(&href_now, &origin_url) {
        let nav_token = CF_FETCHER_NAV_SEQ
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed)
            .to_string();
        let mark_script = format!("window.__autakimi_nav_token = '{nav_token}';");
        let _ = eval_webview2_string(&window, &mark_script).await;
        let _ = window.navigate(origin_url.clone());

        let ready_probe = format!(
            r#"(function() {{
                var href = window.location ? window.location.href : '';
                var stale = window.__autakimi_nav_token === '{nav_token}';
                var title = document.title || '';
                var html = document.documentElement ? document.documentElement.outerHTML : '';
                var isCf = title.indexOf('Just a moment') !== -1
                    || html.indexOf('challenges.cloudflare.com') !== -1
                    || html.indexOf('_cf_chl_opt') !== -1;
                return JSON.stringify({{ href: href, stale: stale, ready: document.readyState === 'complete', isCf: isCf }});
            }})()"#
        );

        let mut origin_ready = false;
        let mut cf_ticks: u8 = 0;
        for _ in 0..24 {
            tokio::time::sleep(Duration::from_millis(500)).await;
            if let Some(json_str) = eval_webview2_string(&window, &ready_probe).await {
                if let Ok(parsed) = serde_json::from_str::<Value>(&json_str) {
                    let stale = parsed.get("stale").and_then(Value::as_bool).unwrap_or(false);
                    if stale {
                        cf_ticks = 0;
                        continue;
                    }
                    let href = parsed.get("href").and_then(Value::as_str).unwrap_or("");
                    if !current_host_matches_target(href, &origin_url) {
                        cf_ticks = 0;
                        continue;
                    }
                    let ready = parsed.get("ready").and_then(Value::as_bool).unwrap_or(false);
                    let is_cf = parsed.get("isCf").and_then(Value::as_bool).unwrap_or(true);
                    if ready && !is_cf {
                        origin_ready = true;
                        break;
                    }
                    if ready && is_cf {
                        cf_ticks = cf_ticks.saturating_add(1);
                        if cf_ticks >= 10 {
                            return None;
                        }
                    } else {
                        cf_ticks = 0;
                    }
                }
            }
        }
        if !origin_ready {
            return None;
        }
    }

    let safe_headers = filter_safe_fetch_headers(&headers);
    let url_json = serde_json::to_string(&url).ok()?;
    let body_json = serde_json::to_string(&body).ok()?;
    let headers_json = serde_json::to_string(&safe_headers).ok()?;
    let req_key = format!(
        "__autakimi_post_{}",
        CF_FETCHER_NAV_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    );

    let start_script = format!(
        r#"(function() {{
            window['{req_key}'] = null;
            fetch({url_json}, {{
                method: 'POST',
                credentials: 'include',
                headers: {headers_json},
                body: {body_json}
            }}).then(function(r) {{
                var ct = r.headers.get('content-type') || '';
                return r.text().then(function(t) {{
                    window['{req_key}'] = JSON.stringify({{ done: true, status: r.status, contentType: ct, body: t }});
                }});
            }}).catch(function(e) {{
                window['{req_key}'] = JSON.stringify({{ done: true, error: String(e) }});
            }});
            return 'started';
        }})()"#
    );

    let _ = eval_webview2_string(&window, &start_script).await?;

    let poll_script = format!(
        "(function(){{ var v = window['{req_key}']; if (v) {{ delete window['{req_key}']; return v; }} return ''; }})()"
    );

    for _ in 0..24 {
        tokio::time::sleep(Duration::from_millis(400)).await;
        if let Some(raw) = eval_webview2_string(&window, &poll_script).await {
            if raw.is_empty() {
                continue;
            }
            let Ok(parsed) = serde_json::from_str::<Value>(&raw) else {
                return None;
            };
            if parsed.get("error").is_some() {
                return None;
            }
            let status = parsed.get("status").and_then(Value::as_u64).unwrap_or(0) as u16;
            let text = parsed
                .get("body")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let content_type = parsed
                .get("contentType")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(str::to_string);

            if status == 0 {
                return None;
            }
            let mut resp_headers = HashMap::new();
            if let Some(ref ct) = content_type {
                resp_headers.insert("content-type".to_string(), ct.clone());
            }
            if autakimi_core::runtime::is_cloudflare_challenge(status, &resp_headers, &text) {
                return None;
            }
            return Some(WebviewFetchResponse {
                status,
                body: text,
                content_type,
            });
        }
    }

    None
}

#[cfg(not(windows))]
pub async fn fetch_post_via_webview(
    _app: AppHandle,
    _url: String,
    _body: String,
    _headers: HashMap<String, String>,
) -> Option<WebviewFetchResponse> {
    None
}

#[cfg(windows)]
async fn eval_webview2_string(
    window: &tauri::WebviewWindow,
    script: &str,
) -> Option<String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Option<String>>();
    let tx = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));
    let script_owned = script.to_string();

    let scheduled = window.with_webview(move |webview| {
        use webview2_com::ExecuteScriptCompletedHandler;
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2;

        unsafe {
            let core: Result<ICoreWebView2, _> = webview.controller().CoreWebView2();
            let Ok(core) = core else {
                if let Some(sender) = tx.lock().ok().and_then(|mut g| g.take()) {
                    let _ = sender.send(None);
                }
                return;
            };
            let wide: Vec<u16> = script_owned
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let tx_cb = tx.clone();
            let handler = ExecuteScriptCompletedHandler::create(Box::new(move |res, result_str| {
                let value = if res.is_ok() {
                    // WebView2 returns the script result JSON-encoded (so a JS string is quoted).
                    serde_json::from_str::<String>(&result_str).ok()
                } else {
                    None
                };
                if let Some(sender) = tx_cb.lock().ok().and_then(|mut g| g.take()) {
                    let _ = sender.send(value);
                }
                Ok(())
            }));
            let _ = core.ExecuteScript(windows_core::PCWSTR(wide.as_ptr()), &handler);
        }
    });

    if scheduled.is_err() {
        return None;
    }

    tokio::time::timeout(Duration::from_secs(3), rx)
        .await
        .ok()
        .and_then(|r| r.ok())
        .flatten()
}

#[cfg(not(windows))]
pub async fn fetch_html_via_webview(_app: AppHandle, _url: String) -> Option<String> {
    None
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

/// Clears cached CF cookies, captured User-Agent, proxy CF state, and both the
/// `cf-bypass` and hidden `cf-fetcher` WebViews if open.
#[tauri::command]
pub fn cf_clear_cookies(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    {
        let mut guard = state
            .cf_cookies
            .write()
            .unwrap_or_else(|p| p.into_inner());
        guard.clear();
    }
    {
        let mut ua_guard = state
            .cf_user_agent
            .write()
            .unwrap_or_else(|p| p.into_inner());
        *ua_guard = None;
    }
    state.proxy_state.set_cf_cookies(HashMap::new());
    state.proxy_state.set_cf_user_agent(None);
    clear_cf_smart_caches();

    let cookies_path = cf_cookies_path(&state.core.data_dir);
    if cookies_path.exists() {
        let _ = std::fs::remove_file(cookies_path);
    }
    let ua_path = cf_ua_path(&state.core.data_dir);
    if ua_path.exists() {
        let _ = std::fs::remove_file(ua_path);
    }
    if let Some(win) = app.get_webview_window(CF_WINDOW_LABEL) {
        let _ = win.clear_all_browsing_data();
    }
    if let Some(fetcher) = app.get_webview_window(CF_FETCHER_LABEL) {
        let _ = fetcher.clear_all_browsing_data();
        let _ = fetcher.close();
    }
    Ok(json!({ "success": true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_target_host_ignoring_www_and_rejects_stale_urls() {
        let target = Url::parse("https://example.com/manga/demo/").unwrap();
        assert!(current_url_matches_target(
            "https://example.com/manga/demo/",
            &target
        ));
        assert!(current_url_matches_target(
            "https://www.example.com/manga/demo",
            &target
        ));
        // Same host but different manga path must NOT match (prevents cross-manga leakage)
        assert!(!current_url_matches_target(
            "https://example.com/manga/other-manga/",
            &target
        ));
        assert!(current_host_matches_target(
            "https://example.com/manga/other-manga/",
            &target
        ));
        assert!(!current_url_matches_target("about:blank", &target));
        assert!(!current_url_matches_target(
            "https://other-site.com/manga/demo/",
            &target
        ));
        assert!(!current_url_matches_target("not-a-url", &target));
    }

    #[test]
    fn filters_browser_forbidden_headers_for_webview_post() {
        let mut headers = HashMap::new();
        headers.insert("Content-Type".into(), "application/x-www-form-urlencoded".into());
        headers.insert("X-Requested-With".into(), "XMLHttpRequest".into());
        headers.insert("Cookie".into(), "cf_clearance=abc".into());
        headers.insert("User-Agent".into(), "CustomUA".into());
        headers.insert("Referer".into(), "https://example.com/".into());
        headers.insert("Origin".into(), "https://example.com".into());
        headers.insert("Sec-Fetch-Mode".into(), "cors".into());

        let safe = filter_safe_fetch_headers(&headers);
        assert_eq!(
            safe.get("Content-Type").map(String::as_str),
            Some("application/x-www-form-urlencoded")
        );
        assert_eq!(
            safe.get("X-Requested-With").map(String::as_str),
            Some("XMLHttpRequest")
        );
        assert!(!safe.contains_key("Cookie"));
        assert!(!safe.contains_key("User-Agent"));
        assert!(!safe.contains_key("Referer"));
        assert!(!safe.contains_key("Origin"));
        assert!(!safe.contains_key("Sec-Fetch-Mode"));
    }
}
