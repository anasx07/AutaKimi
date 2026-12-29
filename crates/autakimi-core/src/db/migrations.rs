use rusqlite::Connection;

use crate::error::CoreResult;

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS extensions (
  pkg TEXT PRIMARY KEY,
  installed_at TEXT,
  code TEXT,
  name TEXT,
  baseUrl TEXT,
  lang TEXT,
  icon TEXT,
  version TEXT,
  repo_url TEXT,
  repo_name TEXT,
  repo_color TEXT
);

CREATE TABLE IF NOT EXISTS library (
  id TEXT PRIMARY KEY,
  title TEXT,
  cover_url TEXT,
  status TEXT,
  metadata TEXT,
  type TEXT DEFAULT 'manga'
);
CREATE INDEX IF NOT EXISTS idx_library_type ON library (type);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS reading_progress (
  manga_id TEXT,
  chapter_id TEXT,
  is_read INTEGER DEFAULT 0,
  last_page INTEGER DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (manga_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS idx_progress_manga ON reading_progress (manga_id);

CREATE TABLE IF NOT EXISTS reading_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  manga_id TEXT NOT NULL,
  manga_title TEXT,
  manga_cover TEXT,
  manga_url TEXT,
  chapter_id TEXT NOT NULL,
  chapter_title TEXT,
  started_at TEXT NOT NULL,
  duration_seconds INTEGER DEFAULT 0,
  pkg TEXT,
  type TEXT DEFAULT 'manga'
);
CREATE INDEX IF NOT EXISTS idx_history_manga ON reading_history (manga_id);
CREATE INDEX IF NOT EXISTS idx_history_started ON reading_history (started_at);
CREATE INDEX IF NOT EXISTS idx_history_type_started ON reading_history (type, started_at);

CREATE TABLE IF NOT EXISTS downloads (
  manga_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  total_pages INTEGER DEFAULT 0,
  cached_pages INTEGER DEFAULT 0,
  status TEXT,
  page_urls TEXT,
  error_message TEXT,
  updated_at TEXT,
  type TEXT DEFAULT 'manga',
  PRIMARY KEY (manga_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads (status);

CREATE TABLE IF NOT EXISTS chapters (
  manga_id TEXT NOT NULL,
  id TEXT NOT NULL,
  number TEXT,
  title TEXT,
  date TEXT,
  scanlator TEXT,
  url TEXT,
  PRIMARY KEY (manga_id, id)
);
CREATE INDEX IF NOT EXISTS idx_chapters_manga ON chapters (manga_id);

CREATE TABLE IF NOT EXISTS manga_cache (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  cover_url TEXT,
  description TEXT,
  author TEXT,
  artist TEXT,
  status TEXT,
  genres TEXT,
  url TEXT,
  type TEXT DEFAULT 'manga',
  updated_at TEXT,
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_manga_cache_expires ON manga_cache (expires_at);

CREATE TABLE IF NOT EXISTS trackers (
  manga_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  remote_id TEXT NOT NULL,
  score INTEGER,
  status TEXT,
  last_synced_chapter INTEGER DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (manga_id, provider)
);
CREATE INDEX IF NOT EXISTS idx_trackers_manga ON trackers (manga_id);

CREATE TABLE IF NOT EXISTS anilist_sync_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  manga_id TEXT NOT NULL,
  media_id INTEGER NOT NULL UNIQUE,
  status TEXT,
  progress INTEGER NOT NULL,
  score INTEGER,
  attempts INTEGER DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_anilist_queue_media ON anilist_sync_queue (media_id);
CREATE INDEX IF NOT EXISTS idx_anilist_queue_created ON anilist_sync_queue (created_at);

CREATE TABLE IF NOT EXISTS plugins (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  author TEXT DEFAULT '',
  version TEXT NOT NULL,
  target TEXT DEFAULT '',
  code TEXT DEFAULT '',
  enabled INTEGER DEFAULT 1,
  permissions TEXT DEFAULT '[]',
  settings_json TEXT,
  repo_url TEXT,
  installed_at TEXT
);
"#;

pub fn run_migrations(conn: &Connection) -> CoreResult<()> {
    conn.execute_batch(SCHEMA_SQL)?;

    // Additive multi-repo ownership column migration for older v2.x databases
    let mut stmt = conn.prepare("PRAGMA table_info(extensions);")?;
    let existing_cols: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<Vec<_>, _>>()?;

    for col in ["repo_url", "repo_name", "repo_color"] {
        if !existing_cols.iter().any(|c| c == col) {
            conn.execute_batch(&format!("ALTER TABLE extensions ADD COLUMN {col} TEXT;"))?;
        }
    }

    // Additive permissions/settings column migration for existing v25 databases
    let mut plugin_stmt = conn.prepare("PRAGMA table_info(plugins);")?;
    let plugin_cols: Vec<String> = plugin_stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<Vec<_>, _>>()?;
    if !plugin_cols.iter().any(|c| c == "permissions") {
        conn.execute_batch("ALTER TABLE plugins ADD COLUMN permissions TEXT DEFAULT '[]';")?;
    }
    if !plugin_cols.iter().any(|c| c == "settings_json") {
        conn.execute_batch("ALTER TABLE plugins ADD COLUMN settings_json TEXT;")?;
    }

    let current_version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    if current_version < 26 {
        conn.pragma_update(None, "user_version", 26_i64)?;
    }

    Ok(())
}
