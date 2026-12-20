import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import desktopPkg from '../package.json'
import type {
  Chapter,
  ElectronApi,
  Extension,
  HistoryEntry,
  IpcResult,
  Manga,
  Tracker
} from '@common/types'

/**
 * Detects whether the Desktop renderer is running inside the Tauri v2 shell.
 */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

async function tauriCall<T>(cmd: string, args?: Record<string, unknown>): Promise<IpcResult<T>> {
  try {
    const value = await invoke<T>(cmd, args)
    return { ok: true, value }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * Phase 1 Tauri v2 platform bridge implementing the core `db`, `window`, and `system`
 * surface of `ElectronApi`. Phases 2–4 progressively fill in proxy, QuickJS runtime,
 * downloads, CF bypass, Discord RPC, and LAN sync commands.
 */
export function createTauriApi(): Partial<ElectronApi> {
  return {
    version: desktopPkg.version,
    platform: 'win32',
    init: () => tauriCall<void>('core_init'),
    db: {
      getExtensions: () => tauriCall<Extension[]>('db_get_extensions'),
      getExtension: (pkg: string) => tauriCall<Extension | null>('db_get_extension', { pkg }),
      addExtension: (data) => tauriCall<void>('db_add_extension', { ext: data }),
      removeExtension: (pkg: string) => tauriCall<void>('db_remove_extension', { pkg }),
      getLibrary: (args) => tauriCall<Manga[]>('db_get_library', { args: args ?? {} }),
      toggleLibrary: (manga: Manga) =>
        tauriCall<{ added: boolean }>('db_toggle_library', { entry: manga }),
      clearLibrary: (type) => tauriCall<void>('db_clear_library', { mediaType: type ?? null }),
      getSetting: (key: string) => tauriCall<string | null>('db_get_setting', { key }),
      getSettings: () => tauriCall<Record<string, string>>('db_get_settings'),
      setSetting: (key: string, value: string) =>
        tauriCall<void>('db_set_setting', { key, value }),
      getProgress: (mangaId: string) => tauriCall('db_get_progress', { mangaId }),
      updateProgress: (data) => tauriCall<void>('db_update_progress', { data }),
      updateProgressBatch: (data) => tauriCall<void>('db_update_progress_batch', { data }),
      getChapters: (mangaId: string) => tauriCall<Chapter[]>('db_get_chapters', { mangaId }),
      saveChapters: (args) => tauriCall<void>('db_save_chapters', { args }),
      getHistory: (args) =>
        tauriCall<HistoryEntry[]>('db_get_history', {
          args: typeof args === 'number' ? { limit: args } : (args ?? {})
        }),
      addHistory: (data: HistoryEntry) => tauriCall<number>('db_add_history', { entry: data }),
      updateHistoryDuration: () => Promise.resolve({ ok: true, value: undefined }),
      deleteHistoryEntry: (id: number) => tauriCall<void>('db_delete_history_entry', { id }),
      deleteHistoryByManga: () => Promise.resolve({ ok: true, value: undefined }),
      clearHistory: (type) => tauriCall<void>('db_clear_history', { mediaType: type ?? null }),
      getMangaCache: () => Promise.resolve({ ok: true, value: null }),
      saveMangaCache: () => Promise.resolve({ ok: true, value: undefined })
    },
    trackers: {
      getByManga: (mangaId: string) => tauriCall<Tracker[]>('db_get_trackers', { mangaId }),
      save: (tracker: Tracker) => tauriCall<void>('db_save_tracker', { tracker }),
      delete: () => Promise.resolve({ ok: true, value: undefined }),
      authAniList: () => Promise.resolve({ ok: false, error: 'Scheduled for Phase 4' }),
      getUserAniList: () => Promise.resolve({ ok: true, value: null }),
      setTokenAniList: () => Promise.resolve({ ok: true, value: undefined }),
      logoutAniList: () => Promise.resolve({ ok: true, value: undefined }),
      searchAniList: () => Promise.resolve({ ok: true, value: [] }),
      getMediaAniList: () => Promise.resolve({ ok: true, value: null }),
      updateAniList: () => Promise.resolve({ ok: false, error: 'Scheduled for Phase 4' }),
      processQueue: () => Promise.resolve({ ok: true, value: undefined }),
      getSkipTimes: () => Promise.resolve({ ok: true, value: null })
    },
    onAppUpdate: (cb) => {
      let unlisten: (() => void) | undefined
      void listen('app-update', (e) => cb(e.payload as never)).then((fn) => {
        unlisten = fn
      })
      return () => unlisten?.()
    }
  }
}
