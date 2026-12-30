use std::collections::HashMap;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};

use crate::db::Database;
use crate::error::CoreResult;
use crate::models::{
    Chapter, Extension, HistoryEntry, InstalledPlugin, LibraryEntry, ListQueryArgs,
    MangaCacheEntry, ReadingProgress, ToggleLibraryResult, Tracker,
};

/// Extracts a semver string from compiled extension JS when the stored DB version
/// is missing or poisoned by legacy `"1.0.0"` fallback defaults.
fn extract_version_from_code(code: &str) -> Option<String> {
    fn is_semver(s: &str) -> bool {
        let mut parts = s.split('.');
        let Some(major) = parts.next() else {
            return false;
        };
        let Some(minor) = parts.next() else {
            return false;
        };
        let Some(patch) = parts.next() else {
            return false;
        };
        parts.next().is_none()
            && [major, minor, patch]
                .iter()
                .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
    }

    // 1. Compiled constructor call: super("pkg","Name","0.0.6",...)
    let mut search = code;
    while let Some(pos) = search.find("super(") {
        let after = &search[pos + 6..];
        let mut cursor = after;
        let mut args: Vec<&str> = Vec::with_capacity(3);
        let mut ok = true;
        for _ in 0..3 {
            let trimmed = cursor.trim_start();
            let Some(quote) = trimmed.chars().next().filter(|c| *c == '"' || *c == '\'') else {
                ok = false;
                break;
            };
            let rest = &trimmed[1..];
            let Some(end) = rest.find(quote) else {
                ok = false;
                break;
            };
            args.push(&rest[..end]);
            let after_arg = rest[end + 1..].trim_start();
            if args.len() < 3 {
                let Some(next) = after_arg.strip_prefix(',') else {
                    ok = false;
                    break;
                };
                cursor = next;
            }
        }
        if ok && args.len() == 3 && is_semver(args[2]) {
            return Some(args[2].to_string());
        }
        search = after;
    }

    // 2. Fallback: exported config object `version:"0.0.6"` or `version: '0.0.6'`
    let mut search = code;
    while let Some(pos) = search.find("version") {
        let after_kw = &search[pos + 7..];
        if let Some(after_colon) = after_kw.trim_start().strip_prefix(':') {
            let trimmed = after_colon.trim_start();
            if let Some(quote) = trimmed.chars().next().filter(|c| *c == '"' || *c == '\'') {
                let rest = &trimmed[1..];
                if let Some(end) = rest.find(quote) {
                    let candidate = &rest[..end];
                    if is_semver(candidate) {
                        return Some(candidate.to_string());
                    }
                }
            }
        }
        search = after_kw;
    }

    None
}

impl Database {
    // ── Extensions ──────────────────────────────────────────────────────────

    pub fn get_extensions(&self) -> CoreResult<Vec<Extension>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT pkg, installed_at, code, name, baseUrl, lang, icon, version,
                        repo_url, repo_name, repo_color
                 FROM extensions
                 ORDER BY name COLLATE NOCASE ASC",
            )?;
            let mut rows = stmt
                .query_map([], |r| {
                    Ok(Extension {
                        pkg: r.get(0)?,
                        installed_at: r.get(1)?,
                        code: r.get(2)?,
                        name: r.get(3)?,
                        base_url: r.get(4)?,
                        lang: r.get(5)?,
                        icon: r.get(6)?,
                        version: r.get(7)?,
                        repo_url: r.get(8)?,
                        repo_name: r.get(9)?,
                        repo_color: r.get(10)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            // Self-heal rows poisoned with legacy `"1.0.0"` or `"0.0.0"` fallback (or missing version)
            for ext in &mut rows {
                let stored = ext.version.as_deref().unwrap_or("").trim();
                if stored.is_empty() || stored == "1.0.0" || stored == "0.0.0" {
                    if let Some(code) = ext.code.as_deref() {
                        if let Some(real_ver) = extract_version_from_code(code) {
                            if real_ver != stored {
                                let _ = conn.execute(
                                    "UPDATE extensions SET version = ?1 WHERE pkg = ?2",
                                    params![&real_ver, &ext.pkg],
                                );
                                ext.version = Some(real_ver);
                            }
                        }
                    }
                }
            }

            Ok(rows)
        })
    }

    pub fn get_extension(&self, pkg: &str) -> CoreResult<Option<Extension>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT pkg, installed_at, code, name, baseUrl, lang, icon, version,
                        repo_url, repo_name, repo_color
                 FROM extensions WHERE pkg = ?1",
            )?;
            let ext = stmt
                .query_row(params![pkg], |r| {
                    Ok(Extension {
                        pkg: r.get(0)?,
                        installed_at: r.get(1)?,
                        code: r.get(2)?,
                        name: r.get(3)?,
                        base_url: r.get(4)?,
                        lang: r.get(5)?,
                        icon: r.get(6)?,
                        version: r.get(7)?,
                        repo_url: r.get(8)?,
                        repo_name: r.get(9)?,
                        repo_color: r.get(10)?,
                    })
                })
                .optional()?;
            Ok(ext)
        })
    }

    pub fn add_extension(&self, ext: &Extension) -> CoreResult<()> {
        let installed_at = ext
            .installed_at
            .clone()
            .unwrap_or_else(|| Utc::now().to_rfc3339());
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO extensions
                    (pkg, installed_at, code, name, baseUrl, lang, icon, version, repo_url, repo_name, repo_color)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT(pkg) DO UPDATE SET
                    installed_at = excluded.installed_at,
                    code = excluded.code,
                    name = excluded.name,
                    baseUrl = excluded.baseUrl,
                    lang = excluded.lang,
                    icon = excluded.icon,
                    version = excluded.version,
                    repo_url = excluded.repo_url,
                    repo_name = excluded.repo_name,
                    repo_color = excluded.repo_color",
                params![
                    ext.pkg,
                    installed_at,
                    ext.code,
                    ext.name,
                    ext.base_url,
                    ext.lang,
                    ext.icon,
                    ext.version,
                    ext.repo_url,
                    ext.repo_name,
                    ext.repo_color
                ],
            )?;
            Ok(())
        })
    }

    pub fn remove_extension(&self, pkg: &str) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM extensions WHERE pkg = ?1", params![pkg])?;
            Ok(())
        })
    }

    // ── Settings ────────────────────────────────────────────────────────────

    pub fn get_setting(&self, key: &str) -> CoreResult<Option<String>> {
        self.with_conn(|conn| {
            let val = conn
                .query_row(
                    "SELECT value FROM settings WHERE key = ?1",
                    params![key],
                    |r| r.get::<_, String>(0),
                )
                .optional()?;
            Ok(val)
        })
    }

    pub fn get_settings(&self) -> CoreResult<HashMap<String, String>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
            let mut map = HashMap::new();
            let rows = stmt.query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
            })?;
            for row in rows {
                let (k, v) = row?;
                if let Some(val) = v {
                    map.insert(k, val);
                }
            }
            Ok(map)
        })
    }

    pub fn set_setting(&self, key: &str, value: &str) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )?;
            Ok(())
        })
    }

    // ── Library ─────────────────────────────────────────────────────────────

    pub fn get_library(&self, args: &ListQueryArgs) -> CoreResult<Vec<LibraryEntry>> {
        self.with_conn(|conn| {
            let limit = args.limit.unwrap_or(500);
            let offset = args.offset.unwrap_or(0);
            let (sql, has_type) = if args.media_type.is_some() {
                (
                    "SELECT id, title, cover_url, status, metadata, COALESCE(type, 'manga')
                     FROM library WHERE COALESCE(type, 'manga') = ?1
                     ORDER BY rowid DESC LIMIT ?2 OFFSET ?3",
                    true,
                )
            } else {
                (
                    "SELECT id, title, cover_url, status, metadata, COALESCE(type, 'manga')
                     FROM library
                     ORDER BY rowid DESC LIMIT ?1 OFFSET ?2",
                    false,
                )
            };

            let mut stmt = conn.prepare(sql)?;
            let map_row = |r: &rusqlite::Row<'_>| -> rusqlite::Result<LibraryEntry> {
                let metadata: Option<String> = r.get(4)?;
                let extra = metadata
                    .as_deref()
                    .and_then(|s| serde_json::from_str::<HashMap<String, serde_json::Value>>(s).ok())
                    .unwrap_or_default();
                Ok(LibraryEntry {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    cover_url: r.get(2)?,
                    status: r.get(3)?,
                    metadata,
                    media_type: r.get(5)?,
                    extra,
                })
            };

            let items = if has_type {
                stmt.query_map(
                    params![args.media_type.as_deref().unwrap_or("manga"), limit, offset],
                    map_row,
                )?
                .collect::<Result<Vec<_>, _>>()?
            } else {
                stmt.query_map(params![limit, offset], map_row)?
                    .collect::<Result<Vec<_>, _>>()?
            };
            Ok(items)
        })
    }

    pub fn toggle_library(&self, entry: &LibraryEntry) -> CoreResult<ToggleLibraryResult> {
        self.with_conn(|conn| {
            let exists: bool = conn
                .query_row(
                    "SELECT 1 FROM library WHERE id = ?1",
                    params![entry.id],
                    |_| Ok(true),
                )
                .optional()?
                .unwrap_or(false);

            if exists {
                conn.execute("DELETE FROM library WHERE id = ?1", params![entry.id])?;
                Ok(ToggleLibraryResult { added: false })
            } else {
                let packed_meta = entry.metadata.clone().or_else(|| {
                    if entry.extra.is_empty() {
                        None
                    } else {
                        serde_json::to_string(&entry.extra).ok()
                    }
                });
                conn.execute(
                    "INSERT INTO library (id, title, cover_url, status, metadata, type)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        entry.id,
                        entry.title,
                        entry.cover_url,
                        entry.status,
                        packed_meta,
                        entry.media_type
                    ],
                )?;
                Ok(ToggleLibraryResult { added: true })
            }
        })
    }

    pub fn clear_library(&self, media_type: Option<&str>) -> CoreResult<()> {
        self.with_conn(|conn| {
            if let Some(mt) = media_type {
                conn.execute(
                    "DELETE FROM library WHERE COALESCE(type, 'manga') = ?1",
                    params![mt],
                )?;
            } else {
                conn.execute("DELETE FROM library", [])?;
            }
            Ok(())
        })
    }

    // ── Progress ────────────────────────────────────────────────────────────

    pub fn get_progress(&self, manga_id: &str) -> CoreResult<Vec<ReadingProgress>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT manga_id, chapter_id, is_read, last_page, updated_at
                 FROM reading_progress WHERE manga_id = ?1",
            )?;
            let rows = stmt
                .query_map(params![manga_id], |r| {
                    Ok(ReadingProgress {
                        manga_id: r.get(0)?,
                        chapter_id: r.get(1)?,
                        is_read: r.get::<_, i64>(2)? != 0,
                        last_page: r.get(3)?,
                        updated_at: r.get(4)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn update_progress(
        &self,
        manga_id: &str,
        chapter_id: &str,
        is_read: bool,
        last_page: Option<i64>,
    ) -> CoreResult<()> {
        let now = Utc::now().to_rfc3339();
        let initial_page = last_page.unwrap_or(0);
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO reading_progress (manga_id, chapter_id, is_read, last_page, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(manga_id, chapter_id) DO UPDATE SET
                    is_read = excluded.is_read,
                    last_page = CASE
                        WHEN ?6 IS NOT NULL AND ?6 > 0 THEN ?6
                        ELSE reading_progress.last_page
                    END,
                    updated_at = excluded.updated_at",
                params![
                    manga_id,
                    chapter_id,
                    i64::from(is_read),
                    initial_page,
                    now,
                    last_page
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_progress_batch(
        &self,
        manga_id: &str,
        chapter_ids: &[String],
        is_read: bool,
        last_page: i64,
    ) -> CoreResult<()> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            {
                let mut stmt = tx.prepare(
                    "INSERT INTO reading_progress (manga_id, chapter_id, is_read, last_page, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)
                     ON CONFLICT(manga_id, chapter_id) DO UPDATE SET
                        is_read = excluded.is_read,
                        last_page = excluded.last_page,
                        updated_at = excluded.updated_at",
                )?;
                for ch_id in chapter_ids {
                    stmt.execute(params![manga_id, ch_id, i64::from(is_read), last_page, now])?;
                }
            }
            tx.commit()?;
            Ok(())
        })
    }

    // ── Chapters ────────────────────────────────────────────────────────────

    pub fn save_chapters(&self, manga_id: &str, chapters: &[Chapter]) -> CoreResult<()> {
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            {
                let mut stmt = tx.prepare(
                    "INSERT INTO chapters (manga_id, id, number, title, date, scanlator, url)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                     ON CONFLICT(manga_id, id) DO UPDATE SET
                        number = excluded.number,
                        title = excluded.title,
                        date = excluded.date,
                        scanlator = excluded.scanlator,
                        url = excluded.url",
                )?;
                for ch in chapters {
                    stmt.execute(params![
                        manga_id,
                        ch.id,
                        ch.number,
                        ch.title,
                        ch.date,
                        ch.scanlator,
                        ch.url
                    ])?;
                }
            }
            tx.commit()?;
            Ok(())
        })
    }

    pub fn get_chapters(&self, manga_id: &str) -> CoreResult<Vec<Chapter>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT manga_id, id, number, title, date, scanlator, url
                 FROM chapters WHERE manga_id = ?1",
            )?;
            let rows = stmt
                .query_map(params![manga_id], |r| {
                    Ok(Chapter {
                        manga_id: r.get(0)?,
                        id: r.get(1)?,
                        number: r.get(2)?,
                        title: r.get(3)?,
                        date: r.get(4)?,
                        scanlator: r.get(5)?,
                        url: r.get(6)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ── History ─────────────────────────────────────────────────────────────

    pub fn add_history(&self, entry: &HistoryEntry) -> CoreResult<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO reading_history
                    (manga_id, manga_title, manga_cover, manga_url, chapter_id, chapter_title,
                     started_at, duration_seconds, pkg, type)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    entry.manga_id,
                    entry.manga_title,
                    entry.manga_cover,
                    entry.manga_url,
                    entry.chapter_id,
                    entry.chapter_title,
                    entry.started_at,
                    entry.duration_seconds,
                    entry.pkg,
                    entry.media_type
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_history(&self, args: &ListQueryArgs) -> CoreResult<Vec<HistoryEntry>> {
        self.with_conn(|conn| {
            let limit = args.limit.unwrap_or(100);
            let offset = args.offset.unwrap_or(0);
            let (sql, has_type) = if args.media_type.is_some() {
                (
                    "SELECT id, manga_id, manga_title, manga_cover, manga_url, chapter_id,
                            chapter_title, started_at, COALESCE(duration_seconds, 0), pkg,
                            COALESCE(type, 'manga')
                     FROM reading_history
                     WHERE COALESCE(type, 'manga') = ?1
                     ORDER BY started_at DESC LIMIT ?2 OFFSET ?3",
                    true,
                )
            } else {
                (
                    "SELECT id, manga_id, manga_title, manga_cover, manga_url, chapter_id,
                            chapter_title, started_at, COALESCE(duration_seconds, 0), pkg,
                            COALESCE(type, 'manga')
                     FROM reading_history
                     ORDER BY started_at DESC LIMIT ?1 OFFSET ?2",
                    false,
                )
            };

            let mut stmt = conn.prepare(sql)?;
            let map_row = |r: &rusqlite::Row<'_>| -> rusqlite::Result<HistoryEntry> {
                Ok(HistoryEntry {
                    id: Some(r.get(0)?),
                    manga_id: r.get(1)?,
                    manga_title: r.get(2)?,
                    manga_cover: r.get(3)?,
                    manga_url: r.get(4)?,
                    chapter_id: r.get(5)?,
                    chapter_title: r.get(6)?,
                    started_at: r.get(7)?,
                    duration_seconds: r.get(8)?,
                    pkg: r.get(9)?,
                    media_type: r.get(10)?,
                })
            };

            let rows = if has_type {
                stmt.query_map(
                    params![args.media_type.as_deref().unwrap_or("manga"), limit, offset],
                    map_row,
                )?
                .collect::<Result<Vec<_>, _>>()?
            } else {
                stmt.query_map(params![limit, offset], map_row)?
                    .collect::<Result<Vec<_>, _>>()?
            };
            Ok(rows)
        })
    }

    pub fn delete_history_entry(&self, id: i64) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM reading_history WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    pub fn update_history_duration(&self, id: i64, duration_seconds: i64) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE reading_history SET duration_seconds = ?1 WHERE id = ?2",
                params![duration_seconds, id],
            )?;
            Ok(())
        })
    }

    pub fn delete_history_by_manga(&self, manga_id: &str) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM reading_history WHERE manga_id = ?1",
                params![manga_id],
            )?;
            Ok(())
        })
    }

    // ── Manga Cache ─────────────────────────────────────────────────────────

    pub fn get_manga_cache(&self, id: &str) -> CoreResult<Option<MangaCacheEntry>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, title, cover_url, description, author, artist, status,
                        genres, url, COALESCE(type, 'manga'), updated_at, expires_at
                 FROM manga_cache WHERE id = ?1",
            )?;
            let row = stmt
                .query_row(params![id], |r| {
                    Ok(MangaCacheEntry {
                        id: r.get(0)?,
                        title: r.get(1)?,
                        cover_url: r.get(2)?,
                        description: r.get(3)?,
                        author: r.get(4)?,
                        artist: r.get(5)?,
                        status: r.get(6)?,
                        genres: r.get(7)?,
                        url: r.get(8)?,
                        media_type: r.get(9)?,
                        updated_at: r.get(10)?,
                        expires_at: r.get(11)?,
                    })
                })
                .optional()?;
            Ok(row)
        })
    }

    pub fn save_manga_cache(&self, entry: &MangaCacheEntry) -> CoreResult<()> {
        let now = Utc::now().to_rfc3339();
        let expires = entry
            .expires_at
            .clone()
            .unwrap_or_else(|| (Utc::now() + chrono::Duration::days(7)).to_rfc3339());
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO manga_cache (id, title, cover_url, description, author, artist, status, genres, url, type, updated_at, expires_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    cover_url = excluded.cover_url,
                    description = excluded.description,
                    author = excluded.author,
                    artist = excluded.artist,
                    status = excluded.status,
                    genres = excluded.genres,
                    url = excluded.url,
                    type = excluded.type,
                    updated_at = excluded.updated_at,
                    expires_at = excluded.expires_at",
                params![
                    entry.id,
                    entry.title,
                    entry.cover_url,
                    entry.description,
                    entry.author,
                    entry.artist,
                    entry.status,
                    entry.genres,
                    entry.url,
                    entry.media_type,
                    now,
                    expires,
                ],
            )?;
            Ok(())
        })
    }

    pub fn clear_history(&self, media_type: Option<&str>) -> CoreResult<()> {
        self.with_conn(|conn| {
            if let Some(mt) = media_type {
                conn.execute(
                    "DELETE FROM reading_history WHERE COALESCE(type, 'manga') = ?1",
                    params![mt],
                )?;
            } else {
                conn.execute("DELETE FROM reading_history", [])?;
            }
            Ok(())
        })
    }

    // ── Trackers ────────────────────────────────────────────────────────────

    pub fn get_trackers_by_manga(&self, manga_id: &str) -> CoreResult<Vec<Tracker>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT manga_id, provider, remote_id, score, status,
                        COALESCE(last_synced_chapter, 0), updated_at
                 FROM trackers WHERE manga_id = ?1",
            )?;
            let rows = stmt
                .query_map(params![manga_id], |r| {
                    Ok(Tracker {
                        manga_id: r.get(0)?,
                        provider: r.get(1)?,
                        remote_id: r.get(2)?,
                        score: r.get(3)?,
                        status: r.get(4)?,
                        last_synced_chapter: r.get(5)?,
                        updated_at: r.get(6)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn save_tracker(&self, tracker: &Tracker) -> CoreResult<()> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO trackers (manga_id, provider, remote_id, score, status, last_synced_chapter, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(manga_id, provider) DO UPDATE SET
                    remote_id = excluded.remote_id,
                    score = excluded.score,
                    status = excluded.status,
                    last_synced_chapter = excluded.last_synced_chapter,
                    updated_at = excluded.updated_at",
                params![
                    tracker.manga_id,
                    tracker.provider,
                    tracker.remote_id,
                    tracker.score,
                    tracker.status,
                    tracker.last_synced_chapter,
                    now
                ],
            )?;
            Ok(())
        })
    }

    pub fn delete_tracker(&self, manga_id: &str, provider: &str) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM trackers WHERE manga_id = ?1 AND provider = ?2",
                params![manga_id, provider],
            )?;
            Ok(())
        })
    }

    pub fn get_anilist_queue(&self) -> CoreResult<Vec<AniListQueueEntry>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, manga_id, media_id, status, progress, score, COALESCE(attempts, 0)
                 FROM anilist_sync_queue ORDER BY created_at ASC",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(AniListQueueEntry {
                        id: r.get(0)?,
                        manga_id: r.get(1)?,
                        media_id: r.get(2)?,
                        status: r.get(3)?,
                        progress: r.get(4)?,
                        score: r.get(5)?,
                        attempts: r.get(6)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn remove_anilist_queue_item(&self, id: i64) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM anilist_sync_queue WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    pub fn record_anilist_queue_error(&self, id: i64, error: &str) -> CoreResult<()> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE anilist_sync_queue
                 SET attempts = COALESCE(attempts, 0) + 1, last_error = ?2, updated_at = ?3
                 WHERE id = ?1",
                params![id, error, now],
            )?;
            Ok(())
        })
    }

    // ── Plugins ─────────────────────────────────────────────────────────────

    pub fn get_installed_plugins(&self) -> CoreResult<Vec<InstalledPlugin>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, description, author, version, target, code, enabled, permissions, settings_json, repo_url, installed_at
                 FROM plugins ORDER BY name ASC",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    let perms_raw = r.get::<_, Option<String>>(8)?.unwrap_or_default();
                    let permissions = serde_json::from_str::<Vec<String>>(&perms_raw)
                        .unwrap_or_default();
                    Ok(InstalledPlugin {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        description: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                        author: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                        version: r.get(4)?,
                        target: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                        code: r.get::<_, Option<String>>(6)?.unwrap_or_default(),
                        enabled: r.get::<_, i64>(7)? != 0,
                        permissions,
                        settings_json: r.get(9)?,
                        repo_url: r.get(10)?,
                        installed_at: r.get(11)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn install_plugin(&self, plugin: &InstalledPlugin) -> CoreResult<()> {
        let now = plugin
            .installed_at
            .clone()
            .unwrap_or_else(|| Utc::now().to_rfc3339());
        let default_enabled: i64 = if plugin.enabled { 1 } else { 0 };
        let permissions_json = serde_json::to_string(&plugin.permissions).unwrap_or_else(|_| "[]".into());
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO plugins
                 (id, name, description, author, version, target, code, enabled, permissions, settings_json, repo_url, installed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7,
                         COALESCE((SELECT enabled FROM plugins WHERE id = ?1), ?8),
                         ?9, ?10, ?11, ?12)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   description = excluded.description,
                   author = excluded.author,
                   version = excluded.version,
                   target = excluded.target,
                   code = excluded.code,
                   permissions = excluded.permissions,
                   settings_json = COALESCE(plugins.settings_json, excluded.settings_json),
                   repo_url = COALESCE(excluded.repo_url, plugins.repo_url),
                   installed_at = excluded.installed_at",
                params![
                    plugin.id,
                    plugin.name,
                    plugin.description,
                    plugin.author,
                    plugin.version,
                    plugin.target,
                    plugin.code,
                    default_enabled,
                    permissions_json,
                    plugin.settings_json,
                    plugin.repo_url,
                    now
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_plugin_settings(&self, id: &str, settings_json: &str) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE plugins SET settings_json = ?2 WHERE id = ?1",
                params![id, settings_json],
            )?;
            Ok(())
        })
    }

    pub fn toggle_plugin(&self, id: &str, enabled: bool) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE plugins SET enabled = ?2 WHERE id = ?1",
                params![id, if enabled { 1_i64 } else { 0_i64 }],
            )?;
            Ok(())
        })
    }

    pub fn uninstall_plugin(&self, id: &str) -> CoreResult<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM plugins WHERE id = ?1", params![id])?;
            Ok(())
        })
    }
}

#[derive(Debug, Clone)]
pub struct AniListQueueEntry {
    pub id: i64,
    pub manga_id: String,
    pub media_id: i64,
    pub status: Option<String>,
    pub progress: i64,
    pub score: Option<i64>,
    pub attempts: i64,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::AutaKimiCore;

    #[test]
    fn initializes_v24_schema_and_round_trips_records() {
        let core = AutaKimiCore::in_memory().expect("in-memory core");

        // Settings
        core.db.set_setting("theme", "midnight").unwrap();
        assert_eq!(
            core.db.get_setting("theme").unwrap().as_deref(),
            Some("midnight")
        );

        // Extension with multi-repo ownership columns
        core.db
            .add_extension(&Extension {
                pkg: "en.example::abc123".into(),
                installed_at: None,
                code: Some("return {}".into()),
                name: Some("Example".into()),
                base_url: Some("https://example.com".into()),
                lang: Some("en".into()),
                icon: None,
                version: Some("1.0.0".into()),
                repo_url: Some("https://repo.example.com".into()),
                repo_name: Some("ExampleRepo".into()),
                repo_color: Some("#10b981".into()),
            })
            .unwrap();
        assert_eq!(core.db.get_extensions().unwrap().len(), 1);

        // Library toggle (including extra metadata round-trip)
        let mut extra = HashMap::new();
        extra.insert("pkg".into(), serde_json::json!("ma.autakimi.extension.ar.sampleanime"));
        let entry = LibraryEntry {
            id: "m1".into(),
            title: Some("Test Manga".into()),
            cover_url: None,
            status: Some("reading".into()),
            metadata: None,
            media_type: "anime".into(),
            extra,
        };
        assert!(core.db.toggle_library(&entry).unwrap().added);
        let saved = core.db.get_library(&ListQueryArgs::default()).unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].media_type, "anime");
        assert_eq!(
            saved[0].extra.get("pkg").and_then(|v| v.as_str()),
            Some("ma.autakimi.extension.ar.sampleanime")
        );
        assert!(!core.db.toggle_library(&entry).unwrap().added);
        assert!(core.db.get_library(&ListQueryArgs::default()).unwrap().is_empty());

        // Batched progress transaction + preserve last_page when None
        core.db
            .update_progress_batch("m1", &["c1".into(), "c2".into()], true, 10)
            .unwrap();
        core.db.update_progress("m1", "c1", true, None).unwrap();
        let prog = core.db.get_progress("m1").unwrap();
        assert_eq!(prog.len(), 2);
        assert!(prog.iter().all(|p| p.is_read && p.last_page == 10));

        // Maintenance pragma succeeds
        core.db.run_light_maintenance().unwrap();
    }

    #[test]
    fn plugins_crud_roundtrip_and_toggle() {
        let core = AutaKimiCore::in_memory().expect("in-memory core");
        assert!(core.db.get_installed_plugins().unwrap().is_empty());

        let plugin = InstalledPlugin {
            id: "reader-zoom".into(),
            name: "Reader Zoom".into(),
            description: "Adds custom zoom presets".into(),
            author: "Community".into(),
            version: "1.0.0".into(),
            target: "renderer-reader".into(),
            code: "return () => {}".into(),
            enabled: true,
            permissions: vec!["reader:overlay".into(), "storage".into()],
            settings_json: Some(r#"{"zoomStep":15}"#.into()),
            repo_url: Some("https://example.com/manifest.json".into()),
            installed_at: None,
        };

        core.db.install_plugin(&plugin).unwrap();
        let list = core.db.get_installed_plugins().unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "reader-zoom");
        assert!(list[0].enabled);
        assert_eq!(list[0].permissions, vec!["reader:overlay", "storage"]);
        assert_eq!(list[0].settings_json.as_deref(), Some(r#"{"zoomStep":15}"#));

        core.db.update_plugin_settings("reader-zoom", r#"{"zoomStep":25}"#).unwrap();
        core.db.toggle_plugin("reader-zoom", false).unwrap();
        let list = core.db.get_installed_plugins().unwrap();
        assert!(!list[0].enabled);
        assert_eq!(list[0].settings_json.as_deref(), Some(r#"{"zoomStep":25}"#));

        // Updating preserves enabled=false and existing settings_json
        let mut updated = plugin.clone();
        updated.version = "1.1.0".into();
        updated.settings_json = None;
        core.db.install_plugin(&updated).unwrap();
        let list = core.db.get_installed_plugins().unwrap();
        assert_eq!(list[0].version, "1.1.0");
        assert!(!list[0].enabled);
        assert_eq!(list[0].settings_json.as_deref(), Some(r#"{"zoomStep":25}"#));

        core.db.uninstall_plugin("reader-zoom").unwrap();
        assert!(core.db.get_installed_plugins().unwrap().is_empty());
    }

    #[test]
    fn heals_poisoned_1_0_0_extension_version_from_code() {
        let core = AutaKimiCore::in_memory().expect("in-memory core");

        let ext = Extension {
            pkg: "ma.autakimi.extension.ar.sampleanime".into(),
            installed_at: Some("2026-12-20T00:00:00Z".into()),
            code: Some(
                r#"class R extends M{constructor(){super("ma.autakimi.extension.ar.sampleanime","SampleAnime","0.0.6","https://example.com","ar","ma.autakimi.extension.ar.sampleanime",!1)}}"#
                    .into(),
            ),
            name: Some("SampleAnime".into()),
            base_url: Some("https://example.com".into()),
            lang: Some("ar".into()),
            icon: None,
            version: Some("1.0.0".into()),
            repo_url: Some("https://repo.example.com".into()),
            repo_name: None,
            repo_color: None,
        };
        core.db.add_extension(&ext).unwrap();

        let healed = core.db.get_extensions().unwrap();
        assert_eq!(healed.len(), 1);
        assert_eq!(healed[0].version.as_deref(), Some("0.0.6"));
        assert_eq!(
            extract_version_from_code(r#"const config={version:"0.0.3"}"#).as_deref(),
            Some("0.0.3")
        );

        // Also heals rows poisoned with "0.0.0" fallback
        let mut zero_ext = ext;
        zero_ext.pkg = "ma.autakimi.extension.ar.samplemanga".into();
        zero_ext.version = Some("0.0.0".into());
        zero_ext.code = Some(
            r#"class M extends S{constructor(){super("ma.autakimi.extension.ar.samplemanga","SampleManga","0.0.5","https://example.org","ar","ma.autakimi.extension.ar.samplemanga",!1)}}"#
                .into(),
        );
        core.db.add_extension(&zero_ext).unwrap();
        let all_healed = core.db.get_extensions().unwrap();
        let healed_zero = all_healed.iter().find(|e| e.pkg == zero_ext.pkg).unwrap();
        assert_eq!(healed_zero.version.as_deref(), Some("0.0.5"));
    }
}
