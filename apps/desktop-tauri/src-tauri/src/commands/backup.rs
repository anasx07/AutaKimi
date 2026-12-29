use std::collections::HashMap;

use autakimi_core::{Extension, HistoryEntry, InstalledPlugin, LibraryEntry, ListQueryArgs};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

use crate::AppState;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupPayload {
    version: String,
    exported_at: String,
    library: Vec<LibraryEntry>,
    history: Vec<HistoryEntry>,
    settings: HashMap<String, String>,
    extensions: Vec<Extension>,
    #[serde(default)]
    plugins: Vec<InstalledPlugin>,
}

/// Exports Library, History, Settings, Extensions, and Plugins to a JSON backup file
/// inside `<app_data_dir>/backups/autakimi-backup-<timestamp>.json`.
#[tauri::command]
pub fn backup_export(state: State<'_, AppState>) -> Result<Value, String> {
    let library = state
        .core
        .db
        .get_library(&ListQueryArgs {
            limit: Some(100_000),
            offset: Some(0),
            media_type: None,
        })
        .map_err(|e| e.to_string())?;
    let history = state
        .core
        .db
        .get_history(&ListQueryArgs {
            limit: Some(100_000),
            offset: Some(0),
            media_type: None,
        })
        .map_err(|e| e.to_string())?;
    let settings = state.core.db.get_settings().map_err(|e| e.to_string())?;
    let extensions = state.core.db.get_extensions().map_err(|e| e.to_string())?;
    let plugins = state
        .core
        .db
        .get_installed_plugins()
        .map_err(|e| e.to_string())?;

    let now = chrono::Utc::now();
    let payload = BackupPayload {
        version: "3.0.0".to_string(),
        exported_at: now.to_rfc3339(),
        library,
        history,
        settings,
        extensions,
        plugins,
    };

    let backups_dir = state.core.data_dir.join("backups");
    std::fs::create_dir_all(&backups_dir).map_err(|e| e.to_string())?;
    let filename = format!("autakimi-backup-{}.json", now.format("%Y%m%d-%H%M%S"));
    let file_path = backups_dir.join(filename);
    let data = serde_json::to_vec_pretty(&payload).map_err(|e| e.to_string())?;
    std::fs::write(&file_path, data).map_err(|e| e.to_string())?;

    Ok(json!({
        "success": true,
        "filePath": file_path.to_string_lossy(),
        "counts": {
            "library": payload.library.len(),
            "history": payload.history.len(),
            "settings": payload.settings.len(),
            "extensions": payload.extensions.len(),
            "plugins": payload.plugins.len()
        }
    }))
}

/// Imports the latest JSON backup from `<app_data_dir>/backups/` (or an explicit
/// `filePath` if provided) into SQLite.
#[tauri::command]
pub fn backup_import(
    state: State<'_, AppState>,
    file_path: Option<String>,
) -> Result<Value, String> {
    let target = if let Some(p) = file_path.filter(|s| !s.trim().is_empty()) {
        std::path::PathBuf::from(p)
    } else {
        let backups_dir = state.core.data_dir.join("backups");
        let mut entries: Vec<_> = std::fs::read_dir(&backups_dir)
            .map_err(|_| "No backups directory found".to_string())?
            .filter_map(|e| e.ok())
            .filter(|e| {
                e.path()
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .map(|ext| ext.eq_ignore_ascii_case("json"))
                    .unwrap_or(false)
            })
            .collect();
        entries.sort_by_key(|e| e.file_name());
        entries
            .pop()
            .map(|e| e.path())
            .ok_or_else(|| "No backup JSON files found".to_string())?
    };

    let raw = std::fs::read(&target).map_err(|e| e.to_string())?;
    let payload: BackupPayload = serde_json::from_slice(&raw).map_err(|e| e.to_string())?;

    for (k, v) in &payload.settings {
        let _ = state.core.db.set_setting(k, v);
    }
    for ext in &payload.extensions {
        let _ = state.core.db.add_extension(ext);
    }
    for plugin in &payload.plugins {
        if state.core.db.install_plugin(plugin).is_ok() {
            let _ = state.core.db.toggle_plugin(&plugin.id, plugin.enabled);
        }
    }
    for item in &payload.library {
        let _ = state.core.db.toggle_library(item);
    }
    for h in &payload.history {
        let _ = state.core.db.add_history(h);
    }

    Ok(json!({
        "success": true,
        "filePath": target.to_string_lossy(),
        "restored": {
            "library": payload.library.len(),
            "history": payload.history.len(),
            "settings": payload.settings.len(),
            "extensions": payload.extensions.len(),
            "plugins": payload.plugins.len()
        }
    }))
}
