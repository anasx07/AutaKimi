use std::sync::Arc;
use std::time::{Duration, Instant};

use autakimi_core::{
    execute_extension_js, fetch_manifest, validate_public_url, CatalogIndex, Extension,
    RuntimeOptions,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{Emitter, State};
use url::Url;

use crate::AppState;

const REPOS_SETTING_KEY: &str = "source_repositories";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteExtensionArgs {
    pub pkg: String,
    pub code: Option<String>,
    pub context_args: Option<Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeStreamArgs {
    pub url: String,
    pub headers: Option<std::collections::HashMap<String, String>>,
    pub timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeStreamResult {
    pub alive: bool,
    pub status: u16,
    pub ping_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

pub(crate) fn read_repo_urls(state: &AppState) -> Vec<String> {
    let raw = match state.core.db.get_setting(REPOS_SETTING_KEY) {
        Ok(Some(v)) => v,
        _ => return Vec::new(),
    };
    serde_json::from_str::<Vec<String>>(&raw).unwrap_or_default()
}

fn save_repo_urls(state: &AppState, urls: &[String]) -> Result<(), String> {
    let json_str = serde_json::to_string(urls).map_err(|e| e.to_string())?;
    state
        .core
        .db
        .set_setting(REPOS_SETTING_KEY, &json_str)
        .map_err(|e| e.to_string())
}

pub(crate) fn derive_base_url(manifest_url: &str, manifest_base: Option<&str>) -> String {
    if let Some(base) = manifest_base.filter(|b| !b.trim().is_empty()) {
        if base.ends_with('/') {
            return base.to_string();
        }
        return format!("{base}/");
    }
    if let Ok(parsed) = Url::parse(manifest_url) {
        if let Ok(joined) = parsed.join("./") {
            return joined.to_string();
        }
    }
    manifest_url.to_string()
}

#[tauri::command]
pub fn sources_get_repos(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    Ok(read_repo_urls(&state))
}

#[tauri::command]
pub fn sources_add_repo(state: State<'_, AppState>, url: String) -> Result<Value, String> {
    let validated = validate_public_url(&url).map_err(|e| e.to_string())?;
    let clean = validated.to_string();
    let mut repos = read_repo_urls(&state);
    if !repos.iter().any(|r| r == &clean) {
        repos.push(clean);
        save_repo_urls(&state, &repos)?;
        state
            .plugin_cache
            .write()
            .unwrap_or_else(|p| p.into_inner())
            .clear();
        let _ = std::fs::remove_file(crate::commands::plugins::plugin_snapshot_path(
            &state.core.data_dir,
        ));
    }
    Ok(json!({ "success": true, "repos": repos }))
}

#[tauri::command]
pub fn sources_remove_repo(state: State<'_, AppState>, url: String) -> Result<Value, String> {
    let mut repos = read_repo_urls(&state);
    repos.retain(|r| r != &url);
    save_repo_urls(&state, &repos)?;
    state
        .catalog_cache
        .write()
        .unwrap_or_else(|p| p.into_inner())
        .clear();
    state
        .plugin_cache
        .write()
        .unwrap_or_else(|p| p.into_inner())
        .clear();
    let _ = std::fs::remove_file(catalog_snapshot_path(&state));
    let _ = std::fs::remove_file(crate::commands::plugins::plugin_snapshot_path(
        &state.core.data_dir,
    ));
    Ok(json!({ "success": true, "repos": repos }))
}

/// Catalog files may be a JSON array (`[{...}]`) or an object keyed by id
/// (`{ "pkg": {...} }`, the AutaKimi ecosystem format). Normalise both.
fn catalog_items(value: Value) -> Vec<Value> {
    match value {
        Value::Array(items) => items,
        Value::Object(map) => map.into_iter().map(|(_, v)| v).collect(),
        _ => Vec::new(),
    }
}

#[tauri::command]
pub async fn sources_refresh_all(state: State<'_, AppState>) -> Result<Value, String> {
    let count = refresh_catalog(&state).await;
    let plugin_count = crate::commands::plugins::refresh_plugins(&state).await;
    Ok(json!({ "success": true, "count": count, "pluginCount": plugin_count }))
}

pub async fn refresh_catalog(state: &AppState) -> usize {
    let repos = read_repo_urls(state);
    let client = state.http.clone();
    let mut catalog: Vec<Value> = Vec::new();
    let mut seen: std::collections::HashMap<String, usize> = std::collections::HashMap::new();

    for repo_url in repos {
        let manifest = match fetch_manifest(&client, &repo_url).await {
            Ok(m) => m,
            Err(_) => continue,
        };
        let base_url = derive_base_url(&repo_url, manifest.base_url.as_deref());
        let repo_name = manifest.name.clone().unwrap_or_default();
        let repo_color = manifest.repo_color.clone();

        let Some(catalogs) = manifest.catalogs else {
            continue;
        };

        for (media_type, maybe_index_path) in [
            ("manga", catalogs.manga),
            ("anime", catalogs.anime),
        ] {
            let Some(index_path) = maybe_index_path else {
                continue;
            };
            let index_url = format!("{base_url}{index_path}");
            let Ok(validated_idx) = validate_public_url(&index_url) else {
                continue;
            };
            let Ok(resp) = client.get(validated_idx).send().await else {
                continue;
            };
            if !resp.status().is_success() {
                continue;
            }
            let Ok(idx_data) = resp.json::<CatalogIndex>().await else {
                continue;
            };

            let folder = if media_type == "manga" {
                "MangaCatalogs"
            } else {
                "AnimeCatalogs"
            };

            let sem = Arc::new(tokio::sync::Semaphore::new(CATALOG_FETCH_CONCURRENCY));
            let mut set = tokio::task::JoinSet::new();
            for (idx, file) in idx_data.catalogs.into_iter().enumerate() {
                let file_url = format!("{base_url}{folder}/{file}");
                set.spawn(fetch_catalog_file(client.clone(), sem.clone(), idx, file_url));
            }
            let mut results: Vec<(usize, Vec<Value>)> = Vec::new();
            while let Some(joined) = set.join_next().await {
                if let Ok(Some(res)) = joined {
                    results.push(res);
                }
            }
            results.sort_by_key(|(idx, _)| *idx);

            for (_, items) in results {
                for mut item in items {
                    if let Some(obj) = item.as_object_mut() {
                        obj.entry("type".to_string())
                            .or_insert_with(|| json!(media_type));
                        obj.entry("repoUrl".to_string())
                            .or_insert_with(|| json!(repo_url));
                        if !repo_name.is_empty() {
                            obj.entry("repoName".to_string())
                                .or_insert_with(|| json!(repo_name));
                        }
                        if let Some(ref color) = repo_color {
                            obj.entry("repoColor".to_string())
                                .or_insert_with(|| json!(color));
                        }
                    }
                    normalize_catalog_entry(&mut item);

                    let id = item
                        .get("pkg")
                        .or_else(|| item.get("id"))
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();

                    if id.is_empty() {
                        catalog.push(item);
                        continue;
                    }

                    let key = format!("{media_type}:{repo_url}:{id}");
                    if let Some(&existing_idx) = seen.get(&key) {
                        if should_replace_catalog_entry(&catalog[existing_idx], &item) {
                            catalog[existing_idx] = item;
                        }
                    } else {
                        seen.insert(key, catalog.len());
                        catalog.push(item);
                    }
                }
            }
        }
    }

    let count = catalog.len();
    save_catalog_snapshot(state, &catalog);
    *state
        .catalog_cache
        .write()
        .unwrap_or_else(|p| p.into_inner()) = catalog;
    count
}

const CATALOG_FETCH_CONCURRENCY: usize = 8;
const CATALOG_SNAPSHOT_TTL: Duration = Duration::from_secs(15 * 60);

/// Decides whether a newer catalog entry should overwrite an earlier duplicate
/// (e.g. compiled `extensions/Arabic.json` overriding legacy stub `Arabic.json`).
fn should_replace_catalog_entry(existing: &Value, candidate: &Value) -> bool {
    let ver_existing = existing
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("0.0.0");
    let ver_candidate = candidate
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("0.0.0");
    let cmp = autakimi_core::compare_versions(ver_candidate, ver_existing);
    if cmp > 0 {
        return true;
    }
    if cmp < 0 {
        return false;
    }

    // Same version: prefer Native compiled extensions over legacy stubs
    let existing_native = existing
        .get("baseClass")
        .and_then(|v| v.as_str())
        .is_some_and(|b| b.eq_ignore_ascii_case("Native"));
    let candidate_native = candidate
        .get("baseClass")
        .and_then(|v| v.as_str())
        .is_some_and(|b| b.eq_ignore_ascii_case("Native"));
    if candidate_native && !existing_native {
        return true;
    }
    if existing_native && !candidate_native {
        return false;
    }

    // Otherwise prefer entries that explicitly declare a status
    let existing_has_status = existing.get("status").and_then(|v| v.as_str()).is_some();
    let candidate_has_status = candidate.get("status").and_then(|v| v.as_str()).is_some();
    candidate_has_status && !existing_has_status
}

async fn fetch_catalog_file(
    client: reqwest::Client,
    sem: Arc<tokio::sync::Semaphore>,
    idx: usize,
    url: String,
) -> Option<(usize, Vec<Value>)> {
    let _permit = sem.acquire_owned().await.ok()?;
    let validated = validate_public_url(&url).ok()?;
    let resp = client.get(validated).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let raw = resp.json::<Value>().await.ok()?;
    Some((idx, catalog_items(raw)))
}

fn catalog_snapshot_path(state: &AppState) -> std::path::PathBuf {
    state.core.cache_dir.join("catalog-snapshot.json")
}

fn save_catalog_snapshot(state: &AppState, catalog: &[Value]) {
    if catalog.is_empty() {
        return;
    }
    let _ = std::fs::create_dir_all(&state.core.cache_dir);
    if let Ok(json_str) = serde_json::to_vec(catalog) {
        let _ = std::fs::write(catalog_snapshot_path(state), json_str);
    }
}

/// Normalizes catalog entries across manifest formats (`id` <-> `pkg`, `language` -> `lang`, `url` -> `baseUrl`)
/// so the frontend extension catalog never drops valid entries from `MangaCatalogs/*.json` or `manga_sources.json`.
fn normalize_catalog_entry(item: &mut Value) {
    let Some(obj) = item.as_object_mut() else {
        return;
    };

    let pkg_val = obj
        .get("pkg")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string);
    let id_val = obj
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string);

    if pkg_val.is_none() {
        if let Some(id) = id_val.as_ref() {
            obj.insert("pkg".to_string(), json!(id));
        }
    }
    if id_val.is_none() {
        if let Some(pkg) = pkg_val.as_ref() {
            obj.insert("id".to_string(), json!(pkg));
        }
    }

    let lang_val = obj
        .get("lang")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().to_ascii_lowercase())
        .or_else(|| {
            obj.get("language")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .map(|s| s.trim().to_ascii_lowercase())
        });
    if let Some(lang) = lang_val {
        obj.insert("lang".to_string(), json!(lang));
    }

    let has_base_url = obj
        .get("baseUrl")
        .and_then(|v| v.as_str())
        .is_some_and(|s| !s.trim().is_empty());
    if !has_base_url {
        if let Some(url) = obj
            .get("url")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
        {
            obj.insert("baseUrl".to_string(), json!(url));
        }
    }
}

/// Loads a fresh-enough on-disk catalog snapshot (instant startup).
fn load_catalog_snapshot(state: &AppState) -> Option<Vec<Value>> {
    let path = catalog_snapshot_path(state);
    let age = std::fs::metadata(&path).ok()?.modified().ok()?.elapsed().ok()?;
    if age > CATALOG_SNAPSHOT_TTL {
        return None;
    }
    let mut items: Vec<Value> = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    for item in &mut items {
        normalize_catalog_entry(item);
    }
    (!items.is_empty()).then_some(items)
}

static CATALOG_LOAD_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

async fn ensure_catalog_loaded(state: &AppState) {
    let is_empty = |s: &AppState| {
        s.catalog_cache
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .is_empty()
    };
    if !is_empty(state) || read_repo_urls(state).is_empty() {
        return;
    }
    // Single-flight: concurrent callers (manga/anime/sources) wait for one refresh.
    let _guard = CATALOG_LOAD_LOCK.lock().await;
    if !is_empty(state) {
        return;
    }
    if let Some(snapshot) = load_catalog_snapshot(state) {
        *state
            .catalog_cache
            .write()
            .unwrap_or_else(|p| p.into_inner()) = snapshot;
        return;
    }
    refresh_catalog(state).await;
}

#[tauri::command]
pub async fn sources_get_all(state: State<'_, AppState>) -> Result<Vec<Value>, String> {
    ensure_catalog_loaded(&state).await;
    let cached = state
        .catalog_cache
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();
    Ok(cached)
}

#[tauri::command]
pub async fn sources_get_catalog_extensions(
    state: State<'_, AppState>,
    lang: Option<String>,
) -> Result<Vec<Value>, String> {
    ensure_catalog_loaded(&state).await;
    let cached = state
        .catalog_cache
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();

    if let Some(target_lang) = lang.filter(|l| !l.trim().is_empty() && l != "all") {
        let lc = target_lang.to_ascii_lowercase();
        let filtered = cached
            .into_iter()
            .filter(|item| {
                item.get("lang")
                    .and_then(|v| v.as_str())
                    .map(|l| l.to_ascii_lowercase() == lc)
                    .unwrap_or(false)
            })
            .collect();
        return Ok(filtered);
    }

    Ok(cached)
}

/// Resolves an extension icon (`<repo>/icons/<pkg>.png`) for the
/// `autakimi-cache://local-icon/<pkg>.png` custom protocol. Icons are fetched
/// from the configured repositories (SSRF-guarded) and cached on disk.
pub async fn load_extension_icon(state: &AppState, pkg: &str) -> Option<Vec<u8>> {
    const MAX_ICON_BYTES: usize = 2 * 1024 * 1024;
    if pkg.is_empty()
        || !pkg
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return None;
    }

    let dir = state.core.cache_dir.join("icons");
    let path = dir.join(format!("{pkg}.png"));
    if let Ok(bytes) = std::fs::read(&path) {
        return Some(bytes);
    }

    for repo in read_repo_urls(state) {
        let url = format!("{}icons/{pkg}.png", derive_base_url(&repo, None));
        let Ok(validated) = validate_public_url(&url) else {
            continue;
        };
        let Ok(resp) = state.http.get(validated).send().await else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(bytes) = resp.bytes().await else {
            continue;
        };
        if bytes.is_empty() || bytes.len() > MAX_ICON_BYTES {
            continue;
        }
        let _ = std::fs::create_dir_all(&dir);
        let _ = std::fs::write(&path, &bytes);
        return Some(bytes.to_vec());
    }
    None
}

fn is_http_url(value: &str) -> bool {
    value.starts_with("https://") || value.starts_with("http://")
}

fn pkg_variants(pkg: &str) -> Vec<String> {
    let mut out = vec![pkg.to_string()];
    if let Some(stripped) = pkg.strip_prefix("ma.autakimi.extension.") {
        out.push(stripped.to_string());
    } else {
        out.push(format!("ma.autakimi.extension.{pkg}"));
    }
    out
}

#[tauri::command]
pub async fn extension_install(
    state: State<'_, AppState>,
    ext: Extension,
    repo_url: Option<String>,
) -> Result<Value, String> {
    let mut to_save = ext;

    // Drop placeholder repo markers ("remote", "local") in favor of real URLs
    if to_save
        .repo_url
        .as_deref()
        .map(|r| !is_http_url(r))
        .unwrap_or(true)
    {
        to_save.repo_url = repo_url.filter(|r| is_http_url(r));
    }

    // Enrich missing metadata (baseUrl, repoUrl, name, version, lang) from catalog cache
    let variants = pkg_variants(&to_save.pkg);
    if to_save.base_url.as_deref().unwrap_or("").trim().is_empty()
        || to_save.repo_url.is_none()
    {
        ensure_catalog_loaded(&state).await;
        let catalog_hit = {
            let guard = state
                .catalog_cache
                .read()
                .unwrap_or_else(|p| p.into_inner());
            guard
                .iter()
                .find(|item| {
                    let id = item
                        .get("id")
                        .or_else(|| item.get("pkg"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    variants.iter().any(|v| v == id)
                })
                .cloned()
        };
        if let Some(meta) = catalog_hit {
            if to_save.base_url.as_deref().unwrap_or("").trim().is_empty() {
                to_save.base_url = meta
                    .get("baseUrl")
                    .or_else(|| meta.get("url"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
            }
            if to_save.repo_url.is_none() {
                to_save.repo_url = meta
                    .get("repoUrl")
                    .and_then(|v| v.as_str())
                    .filter(|r| is_http_url(r))
                    .map(str::to_string);
            }
            if to_save.name.as_deref().unwrap_or("").trim().is_empty() {
                to_save.name = meta.get("name").and_then(|v| v.as_str()).map(str::to_string);
            }
            if to_save.lang.as_deref().unwrap_or("").trim().is_empty() {
                to_save.lang = meta.get("lang").and_then(|v| v.as_str()).map(str::to_string);
            }
            let existing_ver = to_save.version.as_deref().unwrap_or("").trim();
            if existing_ver.is_empty() || existing_ver == "0.0.0" {
                to_save.version = meta
                    .get("version")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
            }
            if to_save.repo_name.is_none() {
                to_save.repo_name = meta
                    .get("repoName")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
            }
            if to_save.repo_color.is_none() {
                to_save.repo_color = meta
                    .get("repoColor")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
            }
        }
    }

    // If code wasn't embedded in the payload, fetch js/<pkg>.js from the repo (falling back to all configured repos)
    if to_save.code.as_deref().unwrap_or("").trim().is_empty() {
        let mut candidate_repos: Vec<String> = Vec::new();
        if let Some(ref repo) = to_save.repo_url {
            if is_http_url(repo) {
                candidate_repos.push(repo.clone());
            }
        }
        for repo in read_repo_urls(&state) {
            if is_http_url(&repo) && !candidate_repos.contains(&repo) {
                candidate_repos.push(repo);
            }
        }

        'repo_search: for repo in candidate_repos {
            let manifest_base = fetch_manifest(&state.http, &repo)
                .await
                .ok()
                .and_then(|m| m.base_url);
            let base_url = derive_base_url(&repo, manifest_base.as_deref());
            for pkg_name in &variants {
                let candidate = format!("{base_url}js/{pkg_name}.js");
                let Ok(validated) = validate_public_url(&candidate) else {
                    continue;
                };
                let Ok(resp) = state.http.get(validated).send().await else {
                    continue;
                };
                if !resp.status().is_success() {
                    continue;
                }
                if let Ok(js) = resp.text().await {
                    if !js.trim().is_empty() {
                        to_save.code = Some(js);
                        to_save.repo_url = Some(repo);
                        break 'repo_search;
                    }
                }
            }
        }
    }

    state
        .core
        .db
        .add_extension(&to_save)
        .map_err(|e| e.to_string())?;

    Ok(json!({ "success": true, "extension": to_save }))
}

static CF_PROMPT_COOLDOWN: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, Instant>>,
> = std::sync::OnceLock::new();
const CF_PROMPT_COOLDOWN_SECS: u64 = 60;

fn should_emit_cf_prompt(host: &str) -> bool {
    let map = CF_PROMPT_COOLDOWN.get_or_init(|| std::sync::Mutex::new(Default::default()));
    let mut guard = map.lock().unwrap_or_else(|p| p.into_inner());
    let key = host.to_ascii_lowercase();
    if let Some(last) = guard.get(&key) {
        if last.elapsed() < Duration::from_secs(CF_PROMPT_COOLDOWN_SECS) {
            return false;
        }
    }
    guard.insert(key, Instant::now());
    true
}

#[tauri::command]
pub async fn extension_execute(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    args: ExecuteExtensionArgs,
) -> Result<Value, String> {
    let mut stored = None;
    for candidate_pkg in pkg_variants(&args.pkg) {
        if let Some(found) = state
            .core
            .db
            .get_extension(&candidate_pkg)
            .map_err(|e| e.to_string())?
        {
            stored = Some(found);
            break;
        }
    }

    let code = args
        .code
        .filter(|c| !c.trim().is_empty())
        .or_else(|| stored.as_ref().and_then(|e| e.code.clone()))
        .ok_or_else(|| format!("Extension code not found for {}", args.pkg))?;

    // Full SSRF protection via `validate_public_url` is enforced on every request
    // and redirect hop inside QuickJS (matching Electron's WORKER_FETCH).
    // Automatically replay cached Cloudflare session cookies captured via WebView bypass.
    let cookies = state
        .cf_cookies
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();
    let cancel_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    {
        let mut guard = state
            .extension_cancel_flags
            .write()
            .unwrap_or_else(|p| p.into_inner());
        guard.push(cancel_flag.clone());
    }

    let user_agent = state
        .cf_user_agent
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .clone();
    let cf_challenges = Arc::new(std::sync::Mutex::new(Vec::new()));
    let app_for_fallback = app.clone();
    let cookies_for_fallback = cookies.clone();
    let cf_html_fallback: Option<autakimi_core::runtime::HtmlFallbackFn> = Some(Arc::new(
        move |target_url: String| {
            let app_inner = app_for_fallback.clone();
            let cookies_inner = cookies_for_fallback.clone();
            Box::pin(async move {
                // Only engage WebView2 fallback for domains where the user already has a saved CF cookie
                // (never affects extensions that work without Cloudflare).
                let host = Url::parse(&target_url).ok()?.host_str()?.to_string();
                autakimi_core::lookup_cookie_for_host(&cookies_inner, &host)?;
                crate::commands::cf_bypass::fetch_html_via_webview(app_inner, target_url).await
            })
        },
    ));
    let app_for_direct = app.clone();
    let cookies_for_direct = cookies.clone();
    let cf_html_direct: Option<autakimi_core::runtime::HtmlFallbackFn> = Some(Arc::new(
        move |target_url: String| {
            let app_inner = app_for_direct.clone();
            let cookies_inner = cookies_for_direct.clone();
            Box::pin(async move {
                // Only skip reqwest for hosts already proven to require WebView2 (30-min TTL).
                if !crate::commands::cf_bypass::is_cf_webview_host(&target_url) {
                    return None;
                }
                let host = Url::parse(&target_url).ok()?.host_str()?.to_string();
                autakimi_core::lookup_cookie_for_host(&cookies_inner, &host)?;
                crate::commands::cf_bypass::fetch_html_via_webview(app_inner, target_url).await
            })
        },
    ));
    let app_for_post_fallback = app.clone();
    let cookies_for_post_fallback = cookies.clone();
    let cf_post_fallback: Option<autakimi_core::runtime::PostFallbackFn> = Some(Arc::new(
        move |target_url: String, body: String, headers: std::collections::HashMap<String, String>| {
            let app_inner = app_for_post_fallback.clone();
            let cookies_inner = cookies_for_post_fallback.clone();
            Box::pin(async move {
                let host = Url::parse(&target_url).ok()?.host_str()?.to_string();
                autakimi_core::lookup_cookie_for_host(&cookies_inner, &host)?;
                crate::commands::cf_bypass::fetch_post_via_webview(
                    app_inner,
                    target_url,
                    body,
                    headers,
                )
                .await
            })
        },
    ));
    let options = RuntimeOptions {
        cookies,
        user_agent,
        cancel_flag: Some(cancel_flag.clone()),
        cf_challenges: Some(cf_challenges.clone()),
        cf_html_fallback,
        cf_html_direct,
        cf_post_fallback,
        ..RuntimeOptions::default()
    };

    let result = execute_extension_js(code, args.context_args.unwrap_or_else(|| json!({})), options)
        .await
        .map_err(|e| e.to_string());

    // Emit throttled manual CF challenge prompt if sandbox-fetch hit a 403/503 challenge
    let detected: Vec<String> = cf_challenges
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    if let Some(first_url) = detected.first() {
        if let Ok(parsed) = Url::parse(first_url) {
            if let Some(host) = parsed.host_str() {
                if should_emit_cf_prompt(host) {
                    let _ = app.emit(
                        "cf-challenge",
                        json!({ "url": first_url, "host": host }),
                    );
                }
            }
        }
    }

    {
        let mut guard = state
            .extension_cancel_flags
            .write()
            .unwrap_or_else(|p| p.into_inner());
        guard.retain(|f| !std::sync::Arc::ptr_eq(f, &cancel_flag));
    }

    result
}

#[tauri::command]
pub fn extension_cancel_execution(state: State<'_, AppState>) -> Result<(), String> {
    let guard = state
        .extension_cancel_flags
        .read()
        .unwrap_or_else(|p| p.into_inner());
    for flag in guard.iter() {
        flag.store(true, std::sync::atomic::Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub async fn net_fetch_text(state: State<'_, AppState>, url: String) -> Result<String, String> {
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

#[tauri::command]
pub async fn net_fetch_repo(state: State<'_, AppState>, url: String) -> Result<Value, String> {
    let manifest = fetch_manifest(&state.http, &url)
        .await
        .map_err(|e| e.to_string())?;
    serde_json::to_value(manifest).map_err(|e| e.to_string())
}

fn is_placeholder_mp4_probe(url: &str, content_type: Option<&str>, content_length: Option<u64>) -> bool {
    let lower = url.to_ascii_lowercase();
    let is_sendvid = lower.contains("sendvid.com");
    let has_placeholder_token = lower.contains("unavailable")
        || lower.contains("not_available")
        || lower.contains("placeholder")
        || lower.contains("error.mp4")
        || lower.contains("deleted.mp4")
        || lower.contains("removed.mp4");

    if has_placeholder_token {
        return true;
    }

    // Sendvid serves a ~5s "temporarily unavailable" MP4 (< 1 MB) with HTTP 200.
    let is_mp4 = lower.contains(".mp4")
        || content_type
            .map(|ct| ct.to_ascii_lowercase().contains("video/mp4"))
            .unwrap_or(false);
    if is_sendvid && is_mp4 {
        if let Some(len) = content_length {
            if len > 0 && len < 1_000_000 {
                return true;
            }
        }
    }

    false
}

#[tauri::command]
pub async fn net_probe_stream(
    state: State<'_, AppState>,
    args: ProbeStreamArgs,
) -> Result<ProbeStreamResult, String> {
    let validated = match validate_public_url(&args.url) {
        Ok(u) => u,
        Err(e) => {
            return Ok(ProbeStreamResult {
                alive: false,
                status: 0,
                ping_ms: 0,
                error: Some(e.to_string()),
            });
        }
    };

    let timeout = Duration::from_millis(args.timeout_ms.unwrap_or(3000).clamp(500, 15_000));
    let start = Instant::now();
    let mut req = state.http.head(validated).timeout(timeout);

    if let Some(headers) = args.headers {
        for (k, v) in headers {
            if let (Ok(name), Ok(val)) = (
                reqwest::header::HeaderName::from_bytes(k.as_bytes()),
                reqwest::header::HeaderValue::from_str(&v),
            ) {
                req = req.header(name, val);
            }
        }
    }

    match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let content_type = resp
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok());
            let content_length = resp
                .headers()
                .get(reqwest::header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok());
            let is_placeholder =
                is_placeholder_mp4_probe(resp.url().as_str(), content_type, content_length);
            let alive = !is_placeholder
                && (resp.status().is_success() || status == 206 || status == 302 || status == 405);
            Ok(ProbeStreamResult {
                alive,
                status,
                ping_ms: start.elapsed().as_millis() as u64,
                error: if is_placeholder {
                    Some("Detected placeholder/unavailable video stream".to_string())
                } else {
                    None
                },
            })
        }
        Err(e) => Ok(ProbeStreamResult {
            alive: false,
            status: 0,
            ping_ms: start.elapsed().as_millis() as u64,
            error: Some(e.to_string()),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_sendvid_placeholder_and_tiny_mp4_streams() {
        assert!(is_placeholder_mp4_probe(
            "https://videos2.sendvid.com/abc/def.mp4",
            Some("video/mp4"),
            Some(285_000)
        ));
        assert!(is_placeholder_mp4_probe(
            "https://videos2.sendvid.com/error/unavailable.mp4",
            Some("video/mp4"),
            Some(5_000_000)
        ));
        assert!(!is_placeholder_mp4_probe(
            "https://videos2.sendvid.com/abc/episode1.mp4",
            Some("video/mp4"),
            Some(45_000_000)
        ));
        assert!(!is_placeholder_mp4_probe(
            "https://cdn.example.com/stream/playlist.m3u8",
            Some("application/vnd.apple.mpegurl"),
            Some(1200)
        ));
    }

    #[test]
    fn catalog_items_accepts_arrays_and_id_keyed_objects() {
        let arr = catalog_items(json!([{ "id": "a" }, { "id": "b" }]));
        assert_eq!(arr.len(), 2);

        let obj = catalog_items(json!({
            "ma.x.en.a": { "id": "ma.x.en.a", "lang": "en" },
            "ma.x.en.b": { "id": "ma.x.en.b", "lang": "en" }
        }));
        assert_eq!(obj.len(), 2);

        assert!(catalog_items(json!("nope")).is_empty());
    }
}
