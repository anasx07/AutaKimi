import type * as SQLite from "expo-sqlite";

export async function migrateMobileDatabase(
  connection: SQLite.SQLiteDatabase,
): Promise<void> {
  const res = await connection.getFirstAsync<{ user_version: number }>(
    "PRAGMA user_version;",
  );
  let currentVersion = res?.user_version || 0;

  // V1: Initial Core Schema
  if (currentVersion < 1) {
    await connection.execAsync(`
      CREATE TABLE IF NOT EXISTS extensions (
        pkg TEXT PRIMARY KEY,
        installed_at TEXT,
        name TEXT,
        baseUrl TEXT,
        lang TEXT,
        icon TEXT,
        version TEXT,
        code TEXT,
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
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );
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
        updated_at TEXT,
        type TEXT DEFAULT 'manga',
        expires_at TEXT
      );
      CREATE TABLE IF NOT EXISTS reading_progress (
        manga_id TEXT,
        chapter_id TEXT,
        is_read INTEGER DEFAULT 0,
        last_page INTEGER DEFAULT 0,
        updated_at TEXT,
        PRIMARY KEY (manga_id, chapter_id)
      );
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
        manga_title TEXT,
        chapter_title TEXT,
        PRIMARY KEY (manga_id, chapter_id)
      );
    `);

    await connection.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_progress_manga ON reading_progress(manga_id);
      CREATE INDEX IF NOT EXISTS idx_history_manga ON reading_history(manga_id);
      CREATE INDEX IF NOT EXISTS idx_history_started ON reading_history(started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_chapters_manga ON chapters(manga_id);
      CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status);
      CREATE INDEX IF NOT EXISTS idx_downloads_type ON downloads(type);
    `);

    currentVersion = 21;
    await connection.execAsync(`PRAGMA user_version = ${currentVersion};`);
  }

  if (currentVersion < 21) {
    await connection.execAsync(`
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
        manga_title TEXT,
        chapter_title TEXT,
        PRIMARY KEY (manga_id, chapter_id)
      );
      CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status);
      CREATE INDEX IF NOT EXISTS idx_downloads_type ON downloads(type);
    `);

    try {
      const legacySettings = await connection.getAllAsync<{
        key: string;
        value: string;
      }>("SELECT key, value FROM settings WHERE key LIKE 'dl_meta_%';");
      for (const item of legacySettings || []) {
        try {
          const raw = item.key.slice("dl_meta_".length);
          const statusRow = await connection.getFirstAsync<{ value: string }>(
            "SELECT value FROM settings WHERE key = ?;",
            [`dl_status_${raw}`],
          );
          const meta = JSON.parse(item.value || "{}");
          const lastColon = raw.lastIndexOf(":");
          if (lastColon > 0) {
            const mangaId = raw.slice(0, lastColon);
            const chapterId = raw.slice(lastColon + 1);
            await connection.runAsync(
              `INSERT OR IGNORE INTO downloads 
                (manga_id, chapter_id, total_pages, cached_pages, status, page_urls, updated_at, type, manga_title, chapter_title)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
              [
                mangaId,
                chapterId,
                meta.totalPages || 0,
                meta.totalPages || 0,
                statusRow?.value || "completed",
                meta.pageUrls ? JSON.stringify(meta.pageUrls) : null,
                meta.downloadedAt || new Date().toISOString(),
                meta.type || "manga",
                meta.mangaTitle || null,
                meta.chapterTitle || null,
              ],
            );
          }
        } catch {}
      }
    } catch (e) {
      console.warn(
        "[MobileDB] Legacy downloads migration skipped/failed:",
        e,
      );
    }

    currentVersion = 21;
    await connection.execAsync(`PRAGMA user_version = ${currentVersion};`);
  }

  if (currentVersion < 22) {
    await connection.execAsync(`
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
    `);
    currentVersion = 22;
    await connection.execAsync(`PRAGMA user_version = ${currentVersion};`);
  }

  if (currentVersion < 23) {
    const extCols = await connection.getAllAsync<{ name: string }>(
      "PRAGMA table_info(extensions);",
    );
    const names = new Set((extCols || []).map((c) => c.name));
    if (!names.has("repo_url")) {
      await connection.execAsync(
        "ALTER TABLE extensions ADD COLUMN repo_url TEXT;",
      );
    }
    if (!names.has("repo_name")) {
      await connection.execAsync(
        "ALTER TABLE extensions ADD COLUMN repo_name TEXT;",
      );
    }
    if (!names.has("repo_color")) {
      await connection.execAsync(
        "ALTER TABLE extensions ADD COLUMN repo_color TEXT;",
      );
    }
    currentVersion = 23;
    await connection.execAsync(`PRAGMA user_version = ${currentVersion};`);
  }

  if (currentVersion < 24) {
    await connection.execAsync(`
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
      CREATE INDEX IF NOT EXISTS idx_library_type ON library (type);
      CREATE INDEX IF NOT EXISTS idx_history_type_started ON reading_history (type, started_at);
      CREATE INDEX IF NOT EXISTS idx_manga_cache_expires ON manga_cache (expires_at);
    `);
    currentVersion = 24;
    await connection.execAsync(`PRAGMA user_version = ${currentVersion};`);
  }
}
