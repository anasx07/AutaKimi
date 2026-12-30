#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod migration;
mod window_state;

use std::collections::HashMap;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use autakimi_core::{
    AutaKimiCore, Chapter, Extension, HistoryEntry, LibraryEntry, ListQueryArgs, LocalProxyServer,
    MangaCacheEntry, ProxyState, ReadingProgress, ToggleLibraryResult, Tracker, TrackerClient,
};
use serde::Deserialize;
use serde_json::Value;
use tauri::{Emitter, Manager, State};

pub struct AppState {
    pub core: Arc<AutaKimiCore>,
    pub http: reqwest::Client,
    pub catalog_cache: Arc<RwLock<Vec<Value>>>,
    pub plugin_cache: Arc<RwLock<commands::plugins::PluginCacheState>>,
    pub cf_cookies: Arc<RwLock<HashMap<String, String>>>,
    pub cf_user_agent: Arc<RwLock<Option<String>>>,
    pub proxy_base_url: String,
    pub proxy_state: ProxyState,
    pub download_cancels: Arc<RwLock<HashMap<String, Arc<AtomicBool>>>>,
    pub extension_cancel_flags: Arc<RwLock<Vec<Arc<AtomicBool>>>>,
    pub tracker: TrackerClient,
    pub discord: Arc<Mutex<commands::discord::DiscordRpcState>>,
    pub sync: Arc<Mutex<commands::sync::SyncServerState>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressArgs {
    manga_id: String,
    chapter_id: String,
    is_read: bool,
    #[serde(default)]
    last_page: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressBatchArgs {
    manga_id: String,
    chapter_ids: Vec<String>,
    is_read: bool,
    #[serde(default)]
    last_page: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveChaptersArgs {
    manga_id: String,
    chapters: Vec<Chapter>,
}

fn map_err(e: autakimi_core::CoreError) -> String {
    e.to_string()
}

#[tauri::command]
fn core_init(state: State<'_, AppState>) -> Result<(), String> {
    state.core.db.run_light_maintenance().map_err(map_err)
}

#[tauri::command]
fn db_get_extensions(state: State<'_, AppState>) -> Result<Vec<Extension>, String> {
    state.core.db.get_extensions().map_err(map_err)
}

#[tauri::command]
fn db_get_extension(state: State<'_, AppState>, pkg: String) -> Result<Option<Extension>, String> {
    state.core.db.get_extension(&pkg).map_err(map_err)
}

#[tauri::command]
fn db_add_extension(state: State<'_, AppState>, ext: Extension) -> Result<(), String> {
    state.core.db.add_extension(&ext).map_err(map_err)
}

#[tauri::command]
fn db_remove_extension(state: State<'_, AppState>, pkg: String) -> Result<(), String> {
    state.core.db.remove_extension(&pkg).map_err(map_err)
}

#[tauri::command]
fn db_get_library(
    state: State<'_, AppState>,
    args: ListQueryArgs,
) -> Result<Vec<LibraryEntry>, String> {
    state.core.db.get_library(&args).map_err(map_err)
}

#[tauri::command]
fn db_toggle_library(
    state: State<'_, AppState>,
    entry: LibraryEntry,
) -> Result<ToggleLibraryResult, String> {
    state.core.db.toggle_library(&entry).map_err(map_err)
}

#[tauri::command]
fn db_clear_library(
    state: State<'_, AppState>,
    media_type: Option<String>,
) -> Result<(), String> {
    state
        .core
        .db
        .clear_library(media_type.as_deref())
        .map_err(map_err)
}

#[tauri::command]
fn db_get_setting(state: State<'_, AppState>, key: String) -> Result<Option<String>, String> {
    state.core.db.get_setting(&key).map_err(map_err)
}

#[tauri::command]
fn db_get_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    state.core.db.get_settings().map_err(map_err)
}

#[tauri::command]
fn db_set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    state.core.db.set_setting(&key, &value).map_err(map_err)
}

#[tauri::command]
fn db_get_progress(
    state: State<'_, AppState>,
    manga_id: String,
) -> Result<Vec<ReadingProgress>, String> {
    state.core.db.get_progress(&manga_id).map_err(map_err)
}

#[tauri::command]
fn db_update_progress(state: State<'_, AppState>, data: UpdateProgressArgs) -> Result<(), String> {
    state
        .core
        .db
        .update_progress(&data.manga_id, &data.chapter_id, data.is_read, data.last_page)
        .map_err(map_err)
}

#[tauri::command]
fn db_update_progress_batch(
    state: State<'_, AppState>,
    data: UpdateProgressBatchArgs,
) -> Result<(), String> {
    state
        .core
        .db
        .update_progress_batch(&data.manga_id, &data.chapter_ids, data.is_read, data.last_page)
        .map_err(map_err)
}

#[tauri::command]
fn db_get_chapters(state: State<'_, AppState>, manga_id: String) -> Result<Vec<Chapter>, String> {
    state.core.db.get_chapters(&manga_id).map_err(map_err)
}

#[tauri::command]
fn db_save_chapters(state: State<'_, AppState>, args: SaveChaptersArgs) -> Result<(), String> {
    state
        .core
        .db
        .save_chapters(&args.manga_id, &args.chapters)
        .map_err(map_err)
}

#[tauri::command]
fn db_get_history(
    state: State<'_, AppState>,
    args: ListQueryArgs,
) -> Result<Vec<HistoryEntry>, String> {
    state.core.db.get_history(&args).map_err(map_err)
}

#[tauri::command]
fn db_add_history(state: State<'_, AppState>, entry: HistoryEntry) -> Result<i64, String> {
    state.core.db.add_history(&entry).map_err(map_err)
}

#[tauri::command]
fn db_delete_history_entry(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.core.db.delete_history_entry(id).map_err(map_err)
}

#[tauri::command]
fn db_update_history_duration(
    state: State<'_, AppState>,
    id: i64,
    duration_seconds: i64,
) -> Result<(), String> {
    state
        .core
        .db
        .update_history_duration(id, duration_seconds)
        .map_err(map_err)
}

#[tauri::command]
fn db_delete_history_by_manga(state: State<'_, AppState>, manga_id: String) -> Result<(), String> {
    state
        .core
        .db
        .delete_history_by_manga(&manga_id)
        .map_err(map_err)
}

#[tauri::command]
fn db_get_manga_cache(
    state: State<'_, AppState>,
    id: String,
) -> Result<Option<MangaCacheEntry>, String> {
    state.core.db.get_manga_cache(&id).map_err(map_err)
}

#[tauri::command]
fn db_save_manga_cache(state: State<'_, AppState>, entry: MangaCacheEntry) -> Result<(), String> {
    state.core.db.save_manga_cache(&entry).map_err(map_err)
}

#[tauri::command]
fn core_clear_cache(state: State<'_, AppState>) -> Result<Value, String> {
    let cache_dir = &state.core.cache_dir;
    if cache_dir.exists() {
        if let Ok(rd) = std::fs::read_dir(cache_dir) {
            for entry in rd.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    let _ = std::fs::remove_dir_all(&p);
                } else {
                    let _ = std::fs::remove_file(&p);
                }
            }
        }
    }
    state
        .catalog_cache
        .write()
        .unwrap_or_else(|p| p.into_inner())
        .clear();
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
fn db_clear_history(
    state: State<'_, AppState>,
    media_type: Option<String>,
) -> Result<(), String> {
    state
        .core
        .db
        .clear_history(media_type.as_deref())
        .map_err(map_err)
}

#[tauri::command]
fn db_get_trackers(state: State<'_, AppState>, manga_id: String) -> Result<Vec<Tracker>, String> {
    state
        .core
        .db
        .get_trackers_by_manga(&manga_id)
        .map_err(map_err)
}

#[tauri::command]
fn db_save_tracker(state: State<'_, AppState>, tracker: Tracker) -> Result<(), String> {
    state.core.db.save_tracker(&tracker).map_err(map_err)
}

#[tauri::command]
fn db_delete_tracker(
    state: State<'_, AppState>,
    manga_id: String,
    provider: String,
) -> Result<(), String> {
    state
        .core
        .db
        .delete_tracker(&manga_id, &provider)
        .map_err(map_err)
}

#[tauri::command]
fn window_minimize(window: tauri::Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_maximize(window: tauri::Window) -> Result<(), String> {
    if window.is_maximized().unwrap_or(false) {
        window.unmaximize().map_err(|e| e.to_string())
    } else {
        window.maximize().map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn window_restore(window: tauri::Window) -> Result<(), String> {
    window.unmaximize().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_is_maximized(window: tauri::Window) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_close(window: tauri::Window) -> Result<(), String> {
    if window.label() == "main" {
        if let Some(state) = window.try_state::<AppState>() {
            window_state::persist_window(&window, &state.core.data_dir);
        }
    }
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_set_fullscreen(window: tauri::Window, fullscreen: bool) -> Result<(), String> {
    window.set_fullscreen(fullscreen).map_err(|e| e.to_string())?;
    let _ = window.emit("window-fullscreen-change", fullscreen);
    Ok(())
}

#[tauri::command]
fn get_system_state(state: State<'_, AppState>) -> Value {
    let active_keys: Vec<String> = state
        .download_cancels
        .read()
        .unwrap_or_else(|p| p.into_inner())
        .keys()
        .cloned()
        .collect();
    let sync_running = state
        .sync
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .is_running();

    let mut active_downloads = serde_json::Map::new();
    for key in active_keys {
        active_downloads.insert(
            key.clone(),
            serde_json::json!({
                "key": key,
                "status": "downloading"
            }),
        );
    }

    serde_json::json!({
        "activeDownloads": active_downloads,
        "downloads": {},
        "sync": {
            "status": if sync_running { "running" } else { "idle" }
        }
    })
}

#[tauri::command]
fn window_is_fullscreen(window: tauri::Window) -> Result<bool, String> {
    window.is_fullscreen().map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let parsed = url::Url::parse(url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    match parsed.scheme() {
        "http" | "https" => {}
        other => return Err(format!("Blocked unsupported URL scheme: {other}")),
    }
    let target = parsed.as_str();

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", target])
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
    }

    Ok(())
}

fn main() {
    tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("autakimi-cache", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let path = request.uri().path().to_string();
            tauri::async_runtime::spawn(async move {
                let pkg = path
                    .strip_prefix("/local-icon/")
                    .and_then(|p| p.strip_suffix(".png"))
                    .map(str::to_string);
                let bytes = match pkg {
                    Some(pkg) => {
                        let state = app.state::<AppState>();
                        commands::sources::load_extension_icon(&state, &pkg).await
                    }
                    None => None,
                };
                let response = match bytes {
                    Some(b) => tauri::http::Response::builder()
                        .status(200)
                        .header("Content-Type", "image/png")
                        .header("Cache-Control", "public, max-age=86400")
                        .header("Access-Control-Allow-Origin", "*")
                        .body(b),
                    None => tauri::http::Response::builder().status(404).body(Vec::new()),
                };
                if let Ok(resp) = response {
                    responder.respond(resp);
                }
            });
        })
        .setup(|app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())
                .expect("failed to initialize tauri-plugin-updater");
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app_data_dir");
            let cache_dir = app
                .path()
                .app_cache_dir()
                .expect("failed to resolve app_cache_dir");
            if let Some(imported_from) = migration::import_legacy_electron_db_if_needed(&data_dir) {
                println!(
                    "[AutaKimi v3] Imported legacy v2.5 database from {}",
                    imported_from.display()
                );
            }
            let core = Arc::new(
                AutaKimiCore::new(data_dir.clone(), cache_dir)
                    .expect("failed to initialize AutaKimiCore"),
            );
            let downloads_root = core.data_dir.join("downloads");
            std::fs::create_dir_all(&downloads_root).ok();
            let proxy_server = tauri::async_runtime::block_on(LocalProxyServer::start(
                core.cache.clone(),
                downloads_root,
            ))
            .expect("failed to start LocalProxyServer");
            let proxy_base_url = proxy_server.base_url();
            let proxy_state = proxy_server.state().clone();
            let http = reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(30))
                .build()
                .expect("failed to initialize HTTP client");
            let tracker = TrackerClient::new(http.clone());
            let discord = commands::discord::new_discord_state();
            let sync = commands::sync::new_sync_state();
            let cf_cookies = commands::cf_bypass::load_cf_cookies(&data_dir);
            let cf_user_agent = commands::cf_bypass::load_cf_user_agent(&data_dir);
            proxy_state.set_cf_cookies(cf_cookies.clone());
            proxy_state.set_cf_user_agent(cf_user_agent.clone());
            let plugin_cache = commands::plugins::load_plugin_snapshot(&data_dir);
            app.manage(AppState {
                core: core.clone(),
                http,
                catalog_cache: Arc::new(RwLock::new(Vec::new())),
                plugin_cache: Arc::new(RwLock::new(plugin_cache)),
                cf_cookies: Arc::new(RwLock::new(cf_cookies)),
                cf_user_agent: Arc::new(RwLock::new(cf_user_agent)),
                proxy_base_url,
                proxy_state,
                download_cancels: Arc::new(RwLock::new(HashMap::new())),
                extension_cancel_flags: Arc::new(RwLock::new(Vec::new())),
                tracker,
                discord,
                sync,
            });
            if let Some(main_win) = app.get_webview_window("main") {
                window_state::restore_window(&main_win, &data_dir);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if matches!(
                event,
                tauri::WindowEvent::CloseRequested { .. }
                    | tauri::WindowEvent::Destroyed
                    | tauri::WindowEvent::Resized(_)
                    | tauri::WindowEvent::Moved(_)
            ) {
                if let Some(state) = window.try_state::<AppState>() {
                    window_state::persist_window(window, &state.core.data_dir);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            core_init,
            db_get_extensions,
            db_get_extension,
            db_add_extension,
            db_remove_extension,
            db_get_library,
            db_toggle_library,
            db_clear_library,
            db_get_setting,
            db_get_settings,
            db_set_setting,
            db_get_progress,
            db_update_progress,
            db_update_progress_batch,
            db_get_chapters,
            db_save_chapters,
            db_get_history,
            db_add_history,
            db_delete_history_entry,
            db_update_history_duration,
            db_delete_history_by_manga,
            db_get_manga_cache,
            db_save_manga_cache,
            core_clear_cache,
            db_clear_history,
            db_get_trackers,
            db_save_tracker,
            db_delete_tracker,
            window_minimize,
            window_maximize,
            window_restore,
            window_is_maximized,
            window_close,
            window_set_fullscreen,
            window_is_fullscreen,
            get_system_state,
            open_external,
            commands::sources::sources_get_repos,
            commands::sources::sources_add_repo,
            commands::sources::sources_remove_repo,
            commands::sources::sources_refresh_all,
            commands::sources::sources_get_all,
            commands::sources::sources_get_catalog_extensions,
            commands::sources::extension_install,
            commands::sources::extension_execute,
            commands::sources::extension_cancel_execution,
            commands::sources::net_fetch_text,
            commands::sources::net_fetch_repo,
            commands::sources::net_probe_stream,
            commands::proxy::proxy_get_base_url,
            commands::proxy::proxy_set_stream_headers,
            commands::plugins::plugins_get_all,
            commands::plugins::plugins_install,
            commands::plugins::plugins_uninstall,
            commands::plugins::plugins_toggle,
            commands::plugins::plugins_execute,
            commands::plugins::plugins_get_settings,
            commands::plugins::plugins_set_settings,
            commands::downloads::download_start,
            commands::downloads::download_cancel,
            commands::downloads::download_remove,
            commands::downloads::download_clear_all,
            commands::downloads::download_get_status,
            commands::downloads::download_get_manga_downloads,
            commands::downloads::download_get_all_manga_downloads,
            commands::backup::backup_export,
            commands::backup::backup_import,
            commands::trackers::tracker_set_token_anilist,
            commands::trackers::tracker_logout_anilist,
            commands::trackers::tracker_get_user_anilist,
            commands::trackers::tracker_search_anilist,
            commands::trackers::tracker_get_media_anilist,
            commands::trackers::tracker_update_anilist,
            commands::trackers::tracker_process_queue,
            commands::trackers::tracker_get_skip_times,
            commands::cf_bypass::cf_bypass,
            commands::cf_bypass::cf_fetch_html,
            commands::cf_bypass::cf_clear_cookies,
            commands::discord::discord_set_activity,
            commands::discord::discord_clear,
            commands::discord::discord_get_status,
            commands::sync::sync_start_server,
            commands::sync::sync_stop_server,
            commands::sync::sync_get_status,
            commands::sync::sync_get_pairing_payload,
            commands::updater::updater_check_for_updates,
            commands::updater::updater_download_and_install,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AutaKimi Tauri v2 application");
}
