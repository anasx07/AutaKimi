use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use autakimi_core::{
    compare_versions, execute_extension_js, fetch_manifest, fetch_plugins, verify_plugin_integrity,
    InstalledPlugin, PluginDefinition, RepositoryManifest, RuntimeOptions,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

use crate::commands::sources::{derive_base_url, read_repo_urls};
use crate::AppState;

const PLUGIN_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const PLUGIN_SNAPSHOT_FILENAME: &str = "plugin_snapshot.json";

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginSnapshotFile {
    fetched_at: u64,
    items: Vec<PluginDefinition>,
}

pub fn plugin_snapshot_path(data_dir: &Path) -> PathBuf {
    data_dir.join(PLUGIN_SNAPSHOT_FILENAME)
}

pub fn save_plugin_snapshot(data_dir: &Path, items: &[PluginDefinition]) {
    let fetched_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let payload = PluginSnapshotFile {
        fetched_at,
        items: items.to_vec(),
    };
    if let Ok(bytes) = serde_json::to_vec(&payload) {
        let _ = std::fs::write(plugin_snapshot_path(data_dir), bytes);
    }
}

pub fn load_plugin_snapshot(data_dir: &Path) -> PluginCacheState {
    let raw = match std::fs::read(plugin_snapshot_path(data_dir)) {
        Ok(b) => b,
        Err(_) => return PluginCacheState::default(),
    };
    let parsed: PluginSnapshotFile = match serde_json::from_slice(&raw) {
        Ok(p) => p,
        Err(_) => return PluginCacheState::default(),
    };
    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let age_secs = now_secs.saturating_sub(parsed.fetched_at);
    let last_fetched = Instant::now().checked_sub(Duration::from_secs(age_secs));
    PluginCacheState {
        items: parsed.items,
        last_fetched,
    }
}

#[derive(Default)]
pub struct PluginCacheState {
    pub items: Vec<PluginDefinition>,
    pub last_fetched: Option<Instant>,
}

impl PluginCacheState {
    pub fn is_fresh(&self, ttl: Duration) -> bool {
        self.last_fetched
            .is_some_and(|t| t.elapsed() < ttl)
    }

    pub fn set(&mut self, items: Vec<PluginDefinition>) {
        self.items = items;
        self.last_fetched = Some(Instant::now());
    }

    pub fn clear(&mut self) {
        self.items.clear();
        self.last_fetched = None;
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PluginView {
    pub id: String,
    pub name: String,
    pub description: String,
    pub author: String,
    pub version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub installed_version: Option<String>,
    pub target: String,
    #[serde(default)]
    pub platforms: Vec<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
    pub enabled: bool,
    pub installed: bool,
    pub update_available: bool,
    pub installable: bool,
    pub compatible: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compatibility_reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPluginArgs {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub target: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub repo_url: Option<String>,
}

fn is_keiyoushi_manifest(manifest: &RepositoryManifest) -> bool {
    if manifest.is_keiyoushi {
        return true;
    }
    manifest
        .catalogs
        .as_ref()
        .and_then(|c| c.manga.as_deref())
        .is_some_and(|m| m == "index.json" || m == "index.min.json")
}

fn resolve_plugins_url(repo_url: &str, manifest: &RepositoryManifest) -> Option<String> {
    if is_keiyoushi_manifest(manifest) {
        return None;
    }
    let base_url = derive_base_url(repo_url, manifest.base_url.as_deref());
    let plugins_path = manifest
        .plugins
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .unwrap_or("plugins.json");
    if plugins_path.starts_with("http://") || plugins_path.starts_with("https://") {
        Some(plugins_path.to_string())
    } else {
        Some(format!("{base_url}{plugins_path}"))
    }
}

/// Fetches `plugins.json` from every active repository whose manifest declares
/// a `plugins` path (or defaults to `plugins.json` for non-Keiyoushi repos),
/// deduplicating by plugin `id` and keeping the highest semver version.
pub async fn refresh_plugins(state: &AppState) -> usize {
    let repos = read_repo_urls(state);
    let client = state.http.clone();
    let mut discovered: Vec<PluginDefinition> = Vec::new();
    let mut seen: HashMap<String, usize> = HashMap::new();

    for repo_url in repos {
        let manifest = match fetch_manifest(&client, &repo_url).await {
            Ok(m) => m,
            Err(_) => continue,
        };

        let Some(plugins_url) = resolve_plugins_url(&repo_url, &manifest) else {
            continue;
        };

        let Ok(items) = fetch_plugins(&client, &plugins_url).await else {
            continue;
        };

        for mut item in items {
            if item.id.trim().is_empty() {
                continue;
            }
            item.repo_url = Some(repo_url.clone());

            if let Some(&idx) = seen.get(&item.id) {
                if compare_versions(&item.version, &discovered[idx].version) > 0 {
                    discovered[idx] = item;
                }
            } else {
                seen.insert(item.id.clone(), discovered.len());
                discovered.push(item);
            }
        }
    }

    let count = discovered.len();
    save_plugin_snapshot(&state.core.data_dir, &discovered);
    state
        .plugin_cache
        .write()
        .unwrap_or_else(|p| p.into_inner())
        .set(discovered);
    count
}

fn plugin_compatibility(target: &str, code: &str, platforms: &[String]) -> (bool, Option<String>) {
    if !platforms.is_empty()
        && !platforms
            .iter()
            .any(|p| p.eq_ignore_ascii_case("tauri") || p.eq_ignore_ascii_case("all"))
    {
        return (
            false,
            Some(format!(
                "Targets unsupported platform(s): {}",
                platforms.join(", ")
            )),
        );
    }

    if target.eq_ignore_ascii_case("main-cloudflare")
        || code.contains("win.webContents")
        || code.contains("sendInputEvent")
    {
        return (
            false,
            Some("Requires legacy Electron v2 APIs (not compatible with Tauri v3)".into()),
        );
    }

    (true, None)
}

fn merge_plugins(
    remote: &[PluginDefinition],
    installed: &[InstalledPlugin],
) -> Vec<PluginView> {
    let installed_map: HashMap<&str, &InstalledPlugin> =
        installed.iter().map(|p| (p.id.as_str(), p)).collect();
    let mut result: Vec<PluginView> = Vec::new();
    let mut seen_ids: HashMap<String, usize> = HashMap::new();

    for def in remote {
        let inst = installed_map.get(def.id.as_str()).copied();
        let update_available = inst
            .map(|i| compare_versions(&def.version, &i.version) > 0)
            .unwrap_or(false);
        let (compatible, compatibility_reason) =
            plugin_compatibility(&def.target, &def.code, &def.platforms);

        let view = PluginView {
            id: def.id.clone(),
            name: def.name.clone(),
            description: def.description.clone(),
            author: def.author.clone(),
            version: def.version.clone(),
            installed_version: inst.map(|i| i.version.clone()),
            target: def.target.clone(),
            platforms: def.platforms.clone(),
            permissions: def.permissions.clone(),
            enabled: compatible && inst.map(|i| i.enabled).unwrap_or(false),
            installed: inst.is_some(),
            update_available: compatible && update_available,
            installable: def.installable && compatible,
            compatible,
            compatibility_reason,
            repo_url: def
                .repo_url
                .clone()
                .or_else(|| inst.and_then(|i| i.repo_url.clone())),
        };

        seen_ids.insert(def.id.clone(), result.len());
        result.push(view);
    }

    // Preserve installed plugins even if their source repository was removed or offline
    for inst in installed {
        if seen_ids.contains_key(&inst.id) {
            continue;
        }
        let (compatible, compatibility_reason) =
            plugin_compatibility(&inst.target, &inst.code, &[]);
        result.push(PluginView {
            id: inst.id.clone(),
            name: inst.name.clone(),
            description: inst.description.clone(),
            author: inst.author.clone(),
            version: inst.version.clone(),
            installed_version: Some(inst.version.clone()),
            target: inst.target.clone(),
            platforms: Vec::new(),
            permissions: inst.permissions.clone(),
            enabled: compatible && inst.enabled,
            installed: true,
            update_available: false,
            installable: compatible,
            compatible,
            compatibility_reason,
            repo_url: inst.repo_url.clone(),
        });
    }

    result.sort_by_key(|a| a.name.to_lowercase());
    result
}

#[tauri::command]
pub async fn plugins_get_all(state: State<'_, AppState>) -> Result<Vec<PluginView>, String> {
    let is_fresh = state
        .plugin_cache
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .is_fresh(PLUGIN_CACHE_TTL);
    if !is_fresh && !read_repo_urls(&state).is_empty() {
        refresh_plugins(&state).await;
    }

    let remote = state
        .plugin_cache
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .items
        .clone();
    let installed = state
        .core
        .db
        .get_installed_plugins()
        .map_err(|e| e.to_string())?;

    Ok(merge_plugins(&remote, &installed))
}

#[tauri::command]
pub fn plugins_install(
    state: State<'_, AppState>,
    plugin: InstallPluginArgs,
) -> Result<Value, String> {
    if plugin.id.trim().is_empty() {
        return Err("Plugin id is required".into());
    }

    // If caller passed a slim manifest without code, hydrate from cached remote definition
    let cached = state
        .plugin_cache
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .items
        .iter()
        .find(|p| p.id == plugin.id)
        .cloned();

    let code = if plugin.code.is_empty() {
        cached.as_ref().map(|c| c.code.clone()).unwrap_or_default()
    } else {
        plugin.code
    };
    let expected_sha256 = cached.as_ref().and_then(|c| c.sha256.as_deref());
    verify_plugin_integrity(&code, expected_sha256).map_err(|e| e.to_string())?;
    let platforms = cached
        .as_ref()
        .map(|c| c.platforms.as_slice())
        .unwrap_or(&[]);
    let (compatible, reason) = plugin_compatibility(&plugin.target, &code, platforms);
    if !compatible {
        return Err(reason.unwrap_or_else(|| {
            format!("Plugin '{}' is not compatible with Tauri v3", plugin.id)
        }));
    }
    let version = if plugin.version.is_empty() {
        cached
            .as_ref()
            .map(|c| c.version.clone())
            .unwrap_or_else(|| "0.0.0".into())
    } else {
        plugin.version
    };

    let permissions = if plugin.permissions.is_empty() {
        cached
            .as_ref()
            .map(|c| c.permissions.clone())
            .unwrap_or_default()
    } else {
        plugin.permissions
    };

    let record = InstalledPlugin {
        id: plugin.id,
        name: plugin.name,
        description: plugin.description,
        author: plugin.author,
        version,
        target: plugin.target,
        code,
        enabled: true,
        permissions,
        settings_json: None,
        repo_url: plugin
            .repo_url
            .or_else(|| cached.and_then(|c| c.repo_url)),
        installed_at: None,
    };

    state
        .core
        .db
        .install_plugin(&record)
        .map_err(|e| e.to_string())?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn plugins_uninstall(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    state
        .core
        .db
        .uninstall_plugin(&id)
        .map_err(|e| e.to_string())?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn plugins_toggle(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<Value, String> {
    state
        .core
        .db
        .toggle_plugin(&id, enabled)
        .map_err(|e| e.to_string())?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn plugins_get_settings(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    let installed = state
        .core
        .db
        .get_installed_plugins()
        .map_err(|e| e.to_string())?;
    let plugin = installed
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("Plugin '{id}' is not installed"))?;
    let parsed = plugin
        .settings_json
        .as_deref()
        .and_then(|raw| serde_json::from_str::<Value>(raw).ok())
        .unwrap_or_else(|| json!({}));
    Ok(parsed)
}

#[tauri::command]
pub fn plugins_set_settings(
    state: State<'_, AppState>,
    id: String,
    settings: Value,
) -> Result<Value, String> {
    let serialized = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
    state
        .core
        .db
        .update_plugin_settings(&id, &serialized)
        .map_err(|e| e.to_string())?;
    Ok(json!({ "success": true }))
}

const PLUGIN_TIMEOUT_SECS: u64 = 15;
const PLUGIN_MEMORY_LIMIT_BYTES: usize = 32 * 1024 * 1024; // 32 MB

fn is_legacy_electron_plugin(plugin: &InstalledPlugin) -> bool {
    !plugin_compatibility(&plugin.target, &plugin.code, &[]).0
}

fn build_plugin_harness(code: &str) -> String {
    format!(
        r#"return (async function() {{
  var __pluginDef = (function() {{
{code}
  }})();
  if (typeof __pluginDef === 'function') {{
    return await __pluginDef(params);
  }}
  if (__pluginDef && typeof __pluginDef.run === 'function') {{
    return await __pluginDef.run(params);
  }}
  return __pluginDef === undefined ? null : __pluginDef;
}})();"#
    )
}

#[tauri::command]
pub async fn plugins_execute(
    state: State<'_, AppState>,
    id: String,
    context: Option<Value>,
) -> Result<Value, String> {
    let installed = state
        .core
        .db
        .get_installed_plugins()
        .map_err(|e| e.to_string())?;
    let plugin = installed
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("Plugin '{id}' is not installed"))?;

    if !plugin.enabled {
        return Err(format!("Plugin '{id}' is disabled"));
    }

    if is_legacy_electron_plugin(&plugin) {
        return Err(format!(
            "Plugin '{id}' targets legacy Electron APIs and cannot run in the Tauri QuickJS sandbox"
        ));
    }

    if plugin.code.trim().is_empty() {
        return Err(format!("Plugin '{id}' has no executable code"));
    }

    let mut params = match context {
        Some(Value::Object(map)) => map,
        _ => serde_json::Map::new(),
    };
    params
        .entry("pluginId".to_string())
        .or_insert_with(|| json!(plugin.id));
    params
        .entry("target".to_string())
        .or_insert_with(|| json!(plugin.target));
    params
        .entry("version".to_string())
        .or_insert_with(|| json!(plugin.version));

    let cancel_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let wrapped = build_plugin_harness(&plugin.code);
    let options = RuntimeOptions {
        memory_limit_bytes: PLUGIN_MEMORY_LIMIT_BYTES,
        timeout: Duration::from_secs(PLUGIN_TIMEOUT_SECS),
        allowed_hosts: Vec::new(),
        cookies: state
            .cf_cookies
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone(),
        user_agent: state
            .cf_user_agent
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone(),
        cancel_flag: Some(cancel_flag),
        cf_challenges: None,
        cf_html_fallback: None,
        cf_html_direct: None,
        cf_post_fallback: None,
    };

    let result = execute_extension_js(wrapped, Value::Object(params), options)
        .await
        .map_err(|e| format!("Plugin '{id}' execution error: {e}"))?;

    Ok(json!({ "ok": true, "pluginId": plugin.id, "result": result }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_plugins_url_with_default_fallback_and_skips_keiyoushi() {
        let repo_url = "https://example.com/repo/manifest.json";

        // Default fallback when manifest.plugins is omitted
        let default_manifest = RepositoryManifest {
            name: Some("Demo".into()),
            base_url: None,
            templates: None,
            plugins: None,
            catalogs: None,
            repo_color: None,
            is_keiyoushi: false,
        };
        assert_eq!(
            resolve_plugins_url(repo_url, &default_manifest).as_deref(),
            Some("https://example.com/repo/plugins.json")
        );

        // Explicit absolute URL
        let abs_manifest = RepositoryManifest {
            plugins: Some("https://cdn.example.com/custom-plugins.json".into()),
            ..default_manifest.clone()
        };
        assert_eq!(
            resolve_plugins_url(repo_url, &abs_manifest).as_deref(),
            Some("https://cdn.example.com/custom-plugins.json")
        );

        // Skips Keiyoushi by flag or catalog shape
        let keiyoushi_flag = RepositoryManifest {
            is_keiyoushi: true,
            ..default_manifest.clone()
        };
        assert!(resolve_plugins_url(repo_url, &keiyoushi_flag).is_none());

        let keiyoushi_catalog = RepositoryManifest {
            catalogs: Some(autakimi_core::repos::CatalogUrls {
                manga: Some("index.min.json".into()),
                anime: None,
            }),
            ..default_manifest
        };
        assert!(resolve_plugins_url(repo_url, &keiyoushi_catalog).is_none());
    }

    #[test]
    fn persists_and_loads_plugin_snapshot_roundtrip() {
        let dir = std::env::temp_dir().join(format!(
            "autakimi-plugin-snapshot-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        let items = vec![PluginDefinition {
            id: "reader-zoom".into(),
            name: "Reader Zoom".into(),
            description: "Zoom presets".into(),
            author: "Community".into(),
            version: "1.0.0".into(),
            target: "renderer-reader".into(),
            code: "return () => {}".into(),
            sha256: None,
            platforms: vec!["tauri".into()],
            permissions: vec![],
            installable: true,
            repo_url: Some("https://repo.example.com/manifest.json".into()),
        }];

        save_plugin_snapshot(&dir, &items);
        let loaded = load_plugin_snapshot(&dir);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(loaded.items.len(), 1);
        assert_eq!(loaded.items[0].id, "reader-zoom");
        assert!(loaded.is_fresh(PLUGIN_CACHE_TTL));
    }

    #[test]
    fn plugin_cache_supports_ttl_negative_caching_and_clear() {
        let mut cache = PluginCacheState::default();
        assert!(!cache.is_fresh(Duration::from_secs(60)));

        // Negative cache: empty list still counts as fresh after a completed fetch
        cache.set(Vec::new());
        assert!(cache.is_fresh(Duration::from_secs(60)));
        assert!(!cache.is_fresh(Duration::from_nanos(0)));

        cache.clear();
        assert!(!cache.is_fresh(Duration::from_secs(60)));
    }

    #[tokio::test]
    async fn executes_plugin_function_inside_quickjs_sandbox() {
        let code = r#"return async (context) => {
            return { greeting: "hello " + context.name, target: context.target };
        };"#;
        let wrapped = build_plugin_harness(code);
        let result = execute_extension_js(
            wrapped,
            json!({ "name": "AutaKimi", "target": "renderer-reader" }),
            RuntimeOptions::default(),
        )
        .await
        .expect("sandboxed plugin should execute cleanly");

        assert_eq!(result["greeting"], "hello AutaKimi");
        assert_eq!(result["target"], "renderer-reader");
    }

    #[test]
    fn detects_legacy_electron_plugins() {
        let legacy = InstalledPlugin {
            id: "legacy-cf".into(),
            name: "Legacy".into(),
            description: String::new(),
            author: String::new(),
            version: "1.0.0".into(),
            target: "main-cloudflare".into(),
            code: "win.webContents.executeJavaScript('1')".into(),
            enabled: true,
            permissions: vec![],
            settings_json: None,
            repo_url: None,
            installed_at: None,
        };
        assert!(is_legacy_electron_plugin(&legacy));

        let modern = InstalledPlugin {
            id: "reader-helper".into(),
            name: "Reader Helper".into(),
            description: String::new(),
            author: String::new(),
            version: "1.0.0".into(),
            target: "renderer-reader".into(),
            code: "return async (ctx) => ctx".into(),
            enabled: true,
            permissions: vec![],
            settings_json: None,
            repo_url: None,
            installed_at: None,
        };
        assert!(!is_legacy_electron_plugin(&modern));
    }

    #[test]
    fn merges_remote_and_installed_plugins_with_update_detection() {
        let remote = vec![
            PluginDefinition {
                id: "reader-zoom".into(),
                name: "Reader Zoom".into(),
                description: "Zoom presets".into(),
                author: "Community".into(),
                version: "1.2.0".into(),
                target: "renderer-reader".into(),
                code: "return () => {}".into(),
                sha256: None,
                platforms: vec![],
                permissions: vec![],
                installable: true,
                repo_url: Some("https://repo.example.com/manifest.json".into()),
            },
            PluginDefinition {
                id: "ambient-glow".into(),
                name: "Ambient Glow".into(),
                description: "Dynamic glow".into(),
                author: "Community".into(),
                version: "1.0.0".into(),
                target: "renderer-reader".into(),
                code: "return () => {}".into(),
                sha256: None,
                platforms: vec!["tauri".into()],
                permissions: vec![],
                installable: true,
                repo_url: Some("https://repo.example.com/manifest.json".into()),
            },
            PluginDefinition {
                id: "legacy-cf".into(),
                name: "Legacy Electron Plugin".into(),
                description: "Electron only".into(),
                author: "Community".into(),
                version: "1.0.0".into(),
                target: "main-cloudflare".into(),
                code: "win.webContents.executeJavaScript('1')".into(),
                sha256: None,
                platforms: vec![],
                permissions: vec![],
                installable: true,
                repo_url: Some("https://repo.example.com/manifest.json".into()),
            },
        ];

        let installed = vec![
            InstalledPlugin {
                id: "reader-zoom".into(),
                name: "Reader Zoom".into(),
                description: "Zoom presets".into(),
                author: "Community".into(),
                version: "1.0.0".into(),
                target: "renderer-reader".into(),
                code: "return () => {}".into(),
                enabled: true,
                permissions: vec![],
                settings_json: None,
                repo_url: Some("https://repo.example.com/manifest.json".into()),
                installed_at: Some("2026-12-29T00:00:00Z".into()),
            },
            InstalledPlugin {
                id: "local-only".into(),
                name: "Local Theme Tweaks".into(),
                description: "Custom CSS tweaks".into(),
                author: "User".into(),
                version: "0.1.0".into(),
                target: "renderer-ui".into(),
                code: "return () => {}".into(),
                enabled: false,
                permissions: vec![],
                settings_json: None,
                repo_url: None,
                installed_at: Some("2026-12-29T00:00:00Z".into()),
            },
        ];

        let merged = merge_plugins(&remote, &installed);
        assert_eq!(merged.len(), 4);

        let legacy = merged.iter().find(|p| p.id == "legacy-cf").unwrap();
        assert!(!legacy.compatible);
        assert!(!legacy.installable);
        assert!(!legacy.enabled);
        assert!(legacy.compatibility_reason.is_some());

        let glow = merged.iter().find(|p| p.id == "ambient-glow").unwrap();
        assert!(!glow.installed);
        assert!(!glow.enabled);
        assert!(!glow.update_available);

        let zoom = merged.iter().find(|p| p.id == "reader-zoom").unwrap();
        assert!(zoom.installed);
        assert!(zoom.enabled);
        assert!(zoom.update_available);
        assert_eq!(zoom.installed_version.as_deref(), Some("1.0.0"));
        assert_eq!(zoom.version, "1.2.0");

        let local = merged.iter().find(|p| p.id == "local-only").unwrap();
        assert!(local.installed);
        assert!(!local.enabled);
        assert!(!local.update_available);
    }
}
