use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{LogicalSize, PhysicalPosition, WebviewWindow};

const STATE_FILE: &str = "window-state.json";
const MIN_WIDTH: u32 = 900;
const MIN_HEIGHT: u32 = 600;

static LAST_SAVED: Mutex<Option<SavedWindowState>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SavedWindowState {
    pub width: u32,
    pub height: u32,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub maximized: bool,
}

fn state_path(data_dir: &Path) -> PathBuf {
    data_dir.join(STATE_FILE)
}

pub fn load_window_state(data_dir: &Path) -> Option<SavedWindowState> {
    let raw = std::fs::read_to_string(state_path(data_dir)).ok()?;
    let mut parsed: SavedWindowState = serde_json::from_str(&raw).ok()?;
    if parsed.width < MIN_WIDTH {
        parsed.width = MIN_WIDTH;
    }
    if parsed.height < MIN_HEIGHT {
        parsed.height = MIN_HEIGHT;
    }
    Some(parsed)
}

pub fn save_window_state(data_dir: &Path, state: &SavedWindowState) {
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let _ = std::fs::create_dir_all(data_dir);
        let _ = std::fs::write(state_path(data_dir), json);
    }
}

pub fn restore_window(window: &WebviewWindow, data_dir: &Path) {
    let Some(saved) = load_window_state(data_dir) else {
        return;
    };
    if let Ok(mut guard) = LAST_SAVED.lock() {
        *guard = Some(saved.clone());
    }
    let _ = window.set_size(LogicalSize::new(saved.width as f64, saved.height as f64));
    if let (Some(x), Some(y)) = (saved.x, saved.y) {
        if x > -4000 && y > -4000 && x < 10_000 && y < 10_000 {
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
    if saved.maximized {
        let _ = window.maximize();
    }
}

pub fn persist_window(window: &tauri::Window, data_dir: &Path) {
    if window.label() != "main" {
        return;
    }
    // Never overwrite saved geometry while minimized or in fullscreen.
    if window.is_minimized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let scale = window.scale_factor().unwrap_or(1.0);
    let size = match window.inner_size() {
        Ok(s) => s,
        Err(_) => return,
    };
    let width = ((size.width as f64) / scale).round() as u32;
    let height = ((size.height as f64) / scale).round() as u32;
    if !maximized && (width < MIN_WIDTH || height < MIN_HEIGHT) {
        return;
    }
    let pos = window.outer_position().ok().filter(|p| {
        p.x > -4000 && p.y > -4000 && p.x < 10_000 && p.y < 10_000
    });
    let existing = LAST_SAVED
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .or_else(|| load_window_state(data_dir));

    let next = if maximized {
        SavedWindowState {
            width: existing.as_ref().map(|e| e.width).unwrap_or(width.max(MIN_WIDTH)),
            height: existing.as_ref().map(|e| e.height).unwrap_or(height.max(MIN_HEIGHT)),
            x: existing.as_ref().and_then(|e| e.x),
            y: existing.as_ref().and_then(|e| e.y),
            maximized: true,
        }
    } else {
        SavedWindowState {
            width,
            height,
            x: pos.map(|p| p.x),
            y: pos.map(|p| p.y),
            maximized: false,
        }
    };

    if let Ok(mut guard) = LAST_SAVED.lock() {
        if guard.as_ref() == Some(&next) {
            return;
        }
        *guard = Some(next.clone());
    }

    save_window_state(data_dir, &next);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_and_clamps_window_state() {
        let dir = std::env::temp_dir().join(format!("autakimi-winstate-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);

        save_window_state(
            &dir,
            &SavedWindowState {
                width: 400,
                height: 300,
                x: Some(120),
                y: Some(80),
                maximized: false,
            },
        );
        let loaded = load_window_state(&dir).unwrap();
        assert_eq!(loaded.width, MIN_WIDTH);
        assert_eq!(loaded.height, MIN_HEIGHT);
        assert_eq!(loaded.x, Some(120));
        assert_eq!(loaded.y, Some(80));
        assert!(!loaded.maximized);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
