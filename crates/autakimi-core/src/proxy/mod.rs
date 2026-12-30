use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use axum::body::Body;
use axum::extract::{Path as AxumPath, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use reqwest::header::{HeaderName, HeaderValue as ReqHeaderValue};
use serde::Deserialize;
use tokio::net::TcpListener;
use tokio::task::JoinHandle;
use url::Url;

use crate::cache::DiskCache;
use crate::error::{CoreError, CoreResult};
use crate::security::ssrf::validate_public_url;

#[cfg(feature = "js-runtime")]
use crate::runtime::lookup_cookie_for_host;

#[cfg(not(feature = "js-runtime"))]
fn lookup_cookie_for_host<'a>(
    cookies: &'a HashMap<String, String>,
    host: &str,
) -> Option<&'a str> {
    if cookies.is_empty() {
        return None;
    }
    let lc = host.to_ascii_lowercase();
    let trimmed = lc.trim_start_matches('.');
    cookies.get(trimmed).map(String::as_str)
}

const RULE_TTL: Duration = Duration::from_secs(6 * 3600);
const MAX_STREAM_RULES: usize = 100;
const MAX_REDIRECTS: usize = 5;
const DEFAULT_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

fn percent_encode_query(value: &str) -> String {
    url::form_urlencoded::byte_serialize(value.as_bytes()).collect()
}

fn is_hls_playlist(url: &Url, content_type: Option<&str>) -> bool {
    if let Some(ct) = content_type {
        let lower = ct.to_ascii_lowercase();
        if lower.contains("mpegurl") || lower.contains("x-mpegurl") {
            return true;
        }
    }
    url.path().to_ascii_lowercase().ends_with(".m3u8")
}

fn resolve_and_proxy_uri(
    token: &str,
    base_url: &Url,
    raw_uri: &str,
    referer: Option<&str>,
    discovered_urls: &mut Vec<Url>,
) -> String {
    let trimmed = raw_uri.trim();
    if trimmed.is_empty() || trimmed.starts_with("data:") {
        return raw_uri.to_string();
    }
    let resolved = match base_url.join(trimmed) {
        Ok(u) if u.scheme() == "http" || u.scheme() == "https" => u,
        _ => return raw_uri.to_string(),
    };
    discovered_urls.push(resolved.clone());
    let encoded_url = percent_encode_query(resolved.as_str());
    match referer {
        Some(r) if !r.trim().is_empty() => {
            format!(
                "/{token}/stream?url={encoded_url}&referer={}",
                percent_encode_query(r)
            )
        }
        _ => format!("/{token}/stream?url={encoded_url}"),
    }
}

fn rewrite_uri_attributes(
    line: &str,
    token: &str,
    base_url: &Url,
    referer: Option<&str>,
    discovered_urls: &mut Vec<Url>,
) -> String {
    let mut out = String::with_capacity(line.len() + 64);
    let mut rest = line;
    while let Some(pos) = rest.find("URI=\"") {
        let (before, after_marker) = rest.split_at(pos + 5);
        out.push_str(before);
        if let Some(end_quote) = after_marker.find('"') {
            let uri = &after_marker[..end_quote];
            out.push_str(&resolve_and_proxy_uri(
                token,
                base_url,
                uri,
                referer,
                discovered_urls,
            ));
            out.push('"');
            rest = &after_marker[end_quote + 1..];
        } else {
            out.push_str(after_marker);
            rest = "";
            break;
        }
    }
    out.push_str(rest);
    out
}

fn rewrite_m3u8_playlist_collecting(
    body: &str,
    token: &str,
    base_url: &Url,
    referer: Option<&str>,
) -> (String, Vec<Url>) {
    let mut out = String::with_capacity(body.len() + 512);
    let mut discovered_urls = Vec::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out.push('\n');
        } else if trimmed.starts_with('#') {
            if trimmed.contains("URI=\"") {
                out.push_str(&rewrite_uri_attributes(
                    line,
                    token,
                    base_url,
                    referer,
                    &mut discovered_urls,
                ));
            } else {
                out.push_str(line);
            }
            out.push('\n');
        } else {
            out.push_str(&resolve_and_proxy_uri(
                token,
                base_url,
                trimmed,
                referer,
                &mut discovered_urls,
            ));
            out.push('\n');
        }
    }
    (out, discovered_urls)
}

#[cfg(test)]
fn rewrite_m3u8_playlist(
    body: &str,
    token: &str,
    base_url: &Url,
    referer: Option<&str>,
) -> String {
    rewrite_m3u8_playlist_collecting(body, token, base_url, referer).0
}

#[derive(Debug, Clone)]
struct StreamHeaderRule {
    headers: HashMap<String, String>,
    expires_at: Instant,
}

#[derive(Clone)]
pub struct ProxyState {
    session_token: String,
    client: reqwest::Client,
    cache: DiskCache,
    allowed_local_root: PathBuf,
    stream_rules: Arc<RwLock<HashMap<String, StreamHeaderRule>>>,
    cf_cookies: Arc<RwLock<HashMap<String, String>>>,
    cf_user_agent: Arc<RwLock<Option<String>>>,
}

impl ProxyState {
    pub fn set_cf_cookies(&self, cookies: HashMap<String, String>) {
        *self.cf_cookies.write().unwrap_or_else(|p| p.into_inner()) = cookies;
    }

    pub fn set_cf_user_agent(&self, user_agent: Option<String>) {
        *self.cf_user_agent.write().unwrap_or_else(|p| p.into_inner()) = user_agent;
    }

    fn effective_user_agent(&self) -> String {
        self.cf_user_agent
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_UA.to_string())
    }

    fn cookie_for_url(&self, parsed: &Url) -> Option<String> {
        let host = parsed.host_str()?;
        let guard = self.cf_cookies.read().unwrap_or_else(|p| p.into_inner());
        lookup_cookie_for_host(&guard, host).map(str::to_string)
    }
    pub fn register_stream_headers(&self, raw_url: &str, headers: HashMap<String, String>) {
        let Ok(parsed) = Url::parse(raw_url) else {
            return;
        };
        let origin = parsed.origin().ascii_serialization().to_ascii_lowercase();
        let mut guard = self
            .stream_rules
            .write()
            .unwrap_or_else(|p| p.into_inner());
        let now = Instant::now();
        guard.retain(|_, rule| rule.expires_at > now);
        if guard.len() >= MAX_STREAM_RULES && !guard.contains_key(&origin) {
            if let Some(first_key) = guard.keys().next().cloned() {
                guard.remove(&first_key);
            }
        }
        guard.insert(
            origin,
            StreamHeaderRule {
                headers,
                expires_at: now + RULE_TTL,
            },
        );
    }

    pub fn register_stream_headers_if_absent(
        &self,
        raw_url: &str,
        headers: &HashMap<String, String>,
    ) {
        if headers.is_empty() {
            return;
        }
        let Ok(parsed) = Url::parse(raw_url) else {
            return;
        };
        let origin = parsed.origin().ascii_serialization().to_ascii_lowercase();
        let mut guard = self
            .stream_rules
            .write()
            .unwrap_or_else(|p| p.into_inner());
        let now = Instant::now();
        if let Some(existing) = guard.get(&origin) {
            if existing.expires_at > now {
                return;
            }
        }
        guard.retain(|_, rule| rule.expires_at > now);
        if guard.len() >= MAX_STREAM_RULES && !guard.contains_key(&origin) {
            if let Some(first_key) = guard.keys().next().cloned() {
                guard.remove(&first_key);
            }
        }
        guard.insert(
            origin,
            StreamHeaderRule {
                headers: headers.clone(),
                expires_at: now + RULE_TTL,
            },
        );
    }

    fn get_stream_headers(&self, parsed: &Url) -> Option<HashMap<String, String>> {
        let origin = parsed.origin().ascii_serialization().to_ascii_lowercase();
        let guard = self
            .stream_rules
            .read()
            .unwrap_or_else(|p| p.into_inner());
        let rule = guard.get(&origin)?;
        if rule.expires_at <= Instant::now() {
            return None;
        }
        Some(rule.headers.clone())
    }
}

/// Ephemeral local HTTP proxy bound strictly to `127.0.0.1:0` with a random
/// per-session token prefix so external websites cannot probe it.
pub struct LocalProxyServer {
    addr: SocketAddr,
    token: String,
    state: ProxyState,
    task: JoinHandle<()>,
}

impl LocalProxyServer {
    pub async fn start(cache: DiskCache, allowed_local_root: PathBuf) -> CoreResult<Self> {
        let token = uuid::Uuid::new_v4().simple().to_string();
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .read_timeout(Duration::from_secs(30))
            .build()
            .map_err(|e| CoreError::InvalidInput(format!("Failed building HTTP client: {e}")))?;

        let state = ProxyState {
            session_token: token.clone(),
            client,
            cache,
            allowed_local_root,
            stream_rules: Arc::new(RwLock::new(HashMap::new())),
            cf_cookies: Arc::new(RwLock::new(HashMap::new())),
            cf_user_agent: Arc::new(RwLock::new(None)),
        };

        let app = Router::new()
            .route("/{token}/health", get(health_handler))
            .route("/{token}/img", get(image_proxy_handler))
            .route("/{token}/stream", get(stream_proxy_handler))
            .route("/{token}/local", get(local_file_handler))
            .with_state(state.clone());

        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let addr = listener.local_addr()?;

        let task = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        Ok(Self {
            addr,
            token,
            state,
            task,
        })
    }

    pub fn base_url(&self) -> String {
        format!("http://{}/{}", self.addr, self.token)
    }

    pub fn state(&self) -> &ProxyState {
        &self.state
    }

    pub fn stop(self) {
        self.task.abort();
    }
}

#[derive(Deserialize)]
struct UrlQuery {
    url: String,
    referer: Option<String>,
}

#[derive(Deserialize)]
struct LocalPathQuery {
    path: String,
}

fn check_token(provided: &str, expected: &str) -> bool {
    provided == expected
}

async fn health_handler(
    AxumPath(token): AxumPath<String>,
    State(state): State<ProxyState>,
) -> Response {
    if !check_token(&token, &state.session_token) {
        return StatusCode::FORBIDDEN.into_response();
    }
    (StatusCode::OK, "ok").into_response()
}

async fn image_proxy_handler(
    AxumPath(token): AxumPath<String>,
    Query(q): Query<UrlQuery>,
    State(state): State<ProxyState>,
) -> Response {
    if !check_token(&token, &state.session_token) {
        return StatusCode::FORBIDDEN.into_response();
    }

    let parsed = match validate_public_url(&q.url) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, e.to_string()).into_response(),
    };

    let cache_key = DiskCache::hash_key(&q.url);
    if let Some(cached) = state.cache.get(&cache_key).await {
        let mut resp = Response::new(Body::from(cached));
        resp.headers_mut()
            .insert(header::CONTENT_TYPE, HeaderValue::from_static("image/jpeg"));
        resp.headers_mut()
            .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
        return resp;
    }

    let mut req = state.client.get(parsed.clone());
    if let Some(referer) = q.referer.as_deref() {
        if let Ok(val) = ReqHeaderValue::from_str(referer) {
            req = req.header(reqwest::header::REFERER, val);
        }
    }
    if let Ok(val) = ReqHeaderValue::from_str(&state.effective_user_agent()) {
        req = req.header(reqwest::header::USER_AGENT, val);
    }
    if let Some(cookie) = state.cookie_for_url(&parsed) {
        if let Ok(val) = ReqHeaderValue::from_str(&cookie) {
            req = req.header(reqwest::header::COOKIE, val);
        }
    }

    match req.send().await {
        Ok(upstream) if upstream.status().is_success() => {
            let content_type = upstream
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("image/jpeg")
                .to_string();

            let Ok(bytes) = upstream.bytes().await else {
                return (StatusCode::BAD_GATEWAY, "Failed reading upstream image").into_response();
            };

            let _ = state.cache.set(&cache_key, &bytes).await;

            let mut resp = Response::new(Body::from(bytes));
            if let Ok(ct) = HeaderValue::from_str(&content_type) {
                resp.headers_mut().insert(header::CONTENT_TYPE, ct);
            }
            resp.headers_mut()
                .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
            resp
        }
        Ok(upstream) => (
            StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY),
            "Upstream image error",
        )
            .into_response(),
        Err(e) => (StatusCode::BAD_GATEWAY, e.to_string()).into_response(),
    }
}

async fn stream_proxy_handler(
    AxumPath(token): AxumPath<String>,
    Query(q): Query<UrlQuery>,
    req_headers: HeaderMap,
    State(state): State<ProxyState>,
) -> Response {
    if !check_token(&token, &state.session_token) {
        return StatusCode::FORBIDDEN.into_response();
    }

    let mut current_url = match validate_public_url(&q.url) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, e.to_string()).into_response(),
    };

    let range_header = req_headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    let manifest_headers = state.get_stream_headers(&current_url);
    let effective_referer = manifest_headers
        .as_ref()
        .and_then(|h| {
            h.iter()
                .find(|(k, _)| k.eq_ignore_ascii_case("referer"))
                .map(|(_, v)| v.clone())
        })
        .or_else(|| q.referer.clone());

    let mut upstream_opt = None;
    for _ in 0..=MAX_REDIRECTS {
        let mut req = state.client.get(current_url.clone());

        if let Some(range) = range_header.as_deref() {
            if let Ok(val) = ReqHeaderValue::from_str(range) {
                req = req.header(reqwest::header::RANGE, val);
            }
        }

        let mut has_ua = false;
        let mut has_referer = false;
        let mut has_cookie = false;
        if let Some(custom) = state.get_stream_headers(&current_url) {
            for (k, v) in custom {
                if k.eq_ignore_ascii_case("user-agent") {
                    has_ua = true;
                }
                if k.eq_ignore_ascii_case("referer") {
                    has_referer = true;
                }
                if k.eq_ignore_ascii_case("cookie") {
                    has_cookie = true;
                }
                if let (Ok(name), Ok(val)) = (
                    HeaderName::from_bytes(k.as_bytes()),
                    ReqHeaderValue::from_str(&v),
                ) {
                    req = req.header(name, val);
                }
            }
        }
        if !has_referer {
            if let Some(referer) = effective_referer.as_deref() {
                if let Ok(val) = ReqHeaderValue::from_str(referer) {
                    req = req.header(reqwest::header::REFERER, val);
                }
            }
        }
        if !has_cookie {
            if let Some(cookie) = state.cookie_for_url(&current_url) {
                if let Ok(val) = ReqHeaderValue::from_str(&cookie) {
                    req = req.header(reqwest::header::COOKIE, val);
                }
            }
        }
        if !has_ua {
            if let Ok(val) = ReqHeaderValue::from_str(&state.effective_user_agent()) {
                req = req.header(reqwest::header::USER_AGENT, val);
            }
        }

        let upstream = match req.send().await {
            Ok(resp) => resp,
            Err(e) => return (StatusCode::BAD_GATEWAY, e.to_string()).into_response(),
        };

        if upstream.status().is_redirection() {
            if let Some(loc) = upstream
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
            {
                let next_raw = match current_url.join(loc) {
                    Ok(u) => u.to_string(),
                    Err(_) => {
                        return (StatusCode::BAD_GATEWAY, "Invalid redirect URL").into_response()
                    }
                };
                current_url = match validate_public_url(&next_raw) {
                    Ok(u) => u,
                    Err(e) => return (StatusCode::BAD_REQUEST, e.to_string()).into_response(),
                };
                continue;
            }
        }

        upstream_opt = Some(upstream);
        break;
    }

    let Some(upstream) = upstream_opt else {
        return (StatusCode::BAD_GATEWAY, "Too many redirects").into_response();
    };

    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let content_type = upstream
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let content_range = upstream
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let content_length = upstream
        .headers()
        .get(reqwest::header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let accept_ranges = upstream
        .headers()
        .get(reqwest::header::ACCEPT_RANGES)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    if status.is_success() && is_hls_playlist(&current_url, content_type.as_deref()) {
        let Ok(body_text) = upstream.text().await else {
            return (StatusCode::BAD_GATEWAY, "Failed reading HLS playlist").into_response();
        };
        let (rewritten, discovered_urls) = rewrite_m3u8_playlist_collecting(
            &body_text,
            &token,
            &current_url,
            effective_referer.as_deref(),
        );
        if let Some(ref headers) = manifest_headers {
            for child_url in &discovered_urls {
                state.register_stream_headers_if_absent(child_url.as_str(), headers);
            }
        }
        let mut resp = Response::new(Body::from(rewritten));
        *resp.status_mut() = status;
        resp.headers_mut().insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static("application/vnd.apple.mpegurl"),
        );
        resp.headers_mut()
            .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
        return resp;
    }

    let stream = upstream.bytes_stream();
    let mut resp = Response::new(Body::from_stream(stream));
    *resp.status_mut() = status;

    if let Some(ct) = content_type.and_then(|s| HeaderValue::from_str(&s).ok()) {
        resp.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    if let Some(cr) = content_range.and_then(|s| HeaderValue::from_str(&s).ok()) {
        resp.headers_mut().insert(header::CONTENT_RANGE, cr);
    }
    if let Some(cl) = content_length.and_then(|s| HeaderValue::from_str(&s).ok()) {
        resp.headers_mut().insert(header::CONTENT_LENGTH, cl);
    }
    if let Some(ar) = accept_ranges.and_then(|s| HeaderValue::from_str(&s).ok()) {
        resp.headers_mut().insert(header::ACCEPT_RANGES, ar);
    }
    resp.headers_mut()
        .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    resp
}

async fn local_file_handler(
    AxumPath(token): AxumPath<String>,
    Query(q): Query<LocalPathQuery>,
    State(state): State<ProxyState>,
) -> Response {
    if !check_token(&token, &state.session_token) {
        return StatusCode::FORBIDDEN.into_response();
    }

    let root = match std::fs::canonicalize(&state.allowed_local_root) {
        Ok(r) => r,
        Err(_) => return StatusCode::FORBIDDEN.into_response(),
    };

    let candidate = root.join(q.path.trim_start_matches(['/', '\\']));
    let canonical = match std::fs::canonicalize(&candidate) {
        Ok(c) => c,
        Err(_) => return StatusCode::NOT_FOUND.into_response(),
    };

    // Strict canonical path traversal / symlink escape guard
    if !canonical.starts_with(&root) {
        return StatusCode::FORBIDDEN.into_response();
    }

    match tokio::fs::read(&canonical).await {
        Ok(bytes) => Response::new(Body::from(bytes)),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn proxy_enforces_token_ssrf_and_local_path_traversal() {
        let dir = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(dir.path().join("cache"), 1024 * 1024).unwrap();
        let local_root = dir.path().join("downloads");
        std::fs::create_dir_all(&local_root).unwrap();
        std::fs::write(local_root.join("page.jpg"), b"JPEGDATA").unwrap();

        let server = LocalProxyServer::start(cache, local_root).await.unwrap();
        let client = reqwest::Client::new();

        // Wrong token rejected
        let bad = client
            .get(format!("http://{}/wrong/health", server.addr))
            .send()
            .await
            .unwrap();
        assert_eq!(bad.status(), StatusCode::FORBIDDEN);

        // Correct token succeeds
        let ok = client
            .get(format!("{}/health", server.base_url()))
            .send()
            .await
            .unwrap();
        assert_eq!(ok.status(), StatusCode::OK);

        // SSRF blocked on /img
        let ssrf = client
            .get(format!("{}/img?url=http://[::1]:8080/secret", server.base_url()))
            .send()
            .await
            .unwrap();
        assert_eq!(ssrf.status(), StatusCode::BAD_REQUEST);

        // Valid local file allowed
        let local_ok = client
            .get(format!("{}/local?path=page.jpg", server.base_url()))
            .send()
            .await
            .unwrap();
        assert_eq!(local_ok.status(), StatusCode::OK);
        assert_eq!(local_ok.bytes().await.unwrap().as_ref(), b"JPEGDATA");

        // Path traversal blocked
        let traversal = client
            .get(format!(
                "{}/local?path=../../windows/win.ini",
                server.base_url()
            ))
            .send()
            .await
            .unwrap();
        assert!(
            traversal.status() == StatusCode::FORBIDDEN
                || traversal.status() == StatusCode::NOT_FOUND
        );

        server.stop();
    }

    #[test]
    fn rewrites_hls_master_and_media_playlists_with_referer() {
        let base = Url::parse("https://strm4.uqload.vc/hls2/04/master.m3u8?t=abc").unwrap();
        let raw = "\
#EXTM3U
#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"
#EXT-X-STREAM-INF:BANDWIDTH=3000000
index-v1-a1.m3u8?t=abc
https://cdn.example.com/seg-1.ts?x=1
#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=100000,URI=\"https://strm4.uqload.vc/hls2/04/iframes.m3u8\"
";
        let out = rewrite_m3u8_playlist(raw, "tok123", &base, Some("https://uqload.vc/"));
        assert!(out.contains("URI=\"/tok123/stream?url=https%3A%2F%2Fstrm4.uqload.vc%2Fhls2%2F04%2Fkey.bin&referer=https%3A%2F%2Fuqload.vc%2F\""));
        assert!(out.contains("\n/tok123/stream?url=https%3A%2F%2Fstrm4.uqload.vc%2Fhls2%2F04%2Findex-v1-a1.m3u8%3Ft%3Dabc&referer=https%3A%2F%2Fuqload.vc%2F\n"));
        assert!(out.contains("\n/tok123/stream?url=https%3A%2F%2Fcdn.example.com%2Fseg-1.ts%3Fx%3D1&referer=https%3A%2F%2Fuqload.vc%2F\n"));
        assert!(out.contains("URI=\"/tok123/stream?url=https%3A%2F%2Fstrm4.uqload.vc%2Fhls2%2F04%2Fiframes.m3u8&referer=https%3A%2F%2Fuqload.vc%2F\""));
    }

    #[tokio::test]
    async fn propagates_custom_headers_to_cross_origin_hls_segments() {
        let dir = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(dir.path().to_path_buf(), 1024 * 1024).unwrap();
        let server = LocalProxyServer::start(cache, dir.path().to_path_buf())
            .await
            .unwrap();

        let mut headers = HashMap::new();
        headers.insert("Origin".to_string(), "https://player.example.com".to_string());
        headers.insert("Cookie".to_string(), "cf_clearance=secret123".to_string());
        headers.insert("User-Agent".to_string(), "CustomAgent/1.0".to_string());
        server
            .state()
            .register_stream_headers("https://manifest.example.com/master.m3u8", headers.clone());

        let base = Url::parse("https://manifest.example.com/master.m3u8").unwrap();
        let playlist = "\
#EXTM3U
#EXT-X-KEY:METHOD=AES-128,URI=\"https://keys.cdn.net/k.bin\"
https://segments.cdn.net/seg-1.ts
";
        let (_, discovered) = rewrite_m3u8_playlist_collecting(playlist, "tok", &base, None);
        for url in &discovered {
            server
                .state()
                .register_stream_headers_if_absent(url.as_str(), &headers);
        }

        let seg_headers = server
            .state()
            .get_stream_headers(&Url::parse("https://segments.cdn.net/seg-2.ts").unwrap())
            .expect("segment CDN origin should inherit headers");
        assert_eq!(seg_headers.get("Origin").map(String::as_str), Some("https://player.example.com"));
        assert_eq!(seg_headers.get("Cookie").map(String::as_str), Some("cf_clearance=secret123"));
        assert_eq!(seg_headers.get("User-Agent").map(String::as_str), Some("CustomAgent/1.0"));

        let key_headers = server
            .state()
            .get_stream_headers(&Url::parse("https://keys.cdn.net/k.bin").unwrap())
            .expect("key CDN origin should inherit headers");
        assert_eq!(key_headers.get("Cookie").map(String::as_str), Some("cf_clearance=secret123"));

        server.stop();
    }
}
