import { setPlatformApi } from '@common/client'
import type {
  Chapter,
  ElectronApi,
  Extension,
  HistoryEntry,
  IpcResult,
  Manga,
  Tracker
} from '@common/types'

interface TauriInternals {
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null
  const internals = (window as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__
  return internals && typeof internals.invoke === 'function' ? internals : null
}

async function tauriCall<T>(cmd: string, args?: Record<string, unknown>): Promise<IpcResult<T>> {
  const internals = getTauriInternals()
  if (!internals?.invoke) {
    return { ok: false, error: 'Tauri runtime not available' }
  }
  try {
    const value = await internals.invoke<T>(cmd, args)
    return { ok: true, value }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

const noopUnsub = (): (() => void) => () => {}

/**
 * Registers the Tauri v2 IPC bridge when the renderer runs inside the Tauri
 * WebView shell (`window.__TAURI_INTERNALS__`), leaving Electron untouched.
 */
export function initTauriBridgeIfNeeded(): boolean {
  if (!getTauriInternals()) return false

  const api: ElectronApi = {
    version: '3.0.0-alpha.1',
    platform: 'win32',
    init: () => tauriCall<void>('core_init'),
    fetchRepo: () => Promise.resolve({ ok: false, error: 'Scheduled for next Tauri IPC pass' }),
    fetchText: () => Promise.resolve({ ok: false, error: 'Scheduled for next Tauri IPC pass' }),
    detectTheme: () => Promise.resolve({ ok: false, error: 'Scheduled for next Tauri IPC pass' }),
    sync: {
      startServer: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
      stopServer: () => Promise.resolve({ ok: true, value: undefined }),
      getStatus: () =>
        Promise.resolve({ ok: true, value: { running: false, port: 0, connectedClients: 0 } }),
      getPairingPayload: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' })
    },
    sources: {
      getRepos: () => Promise.resolve({ ok: true, value: [] }),
      addRepo: () => Promise.resolve({ ok: true, value: { success: true } }),
      removeRepo: () => Promise.resolve({ ok: true, value: { success: true } }),
      refreshAll: () => Promise.resolve({ ok: true, value: { success: true } }),
      getAllSources: () => Promise.resolve({ ok: true, value: [] }),
      getCatalogExtensions: () => Promise.resolve({ ok: true, value: [] }),
      selectDirectory: () => Promise.resolve({ ok: true, value: null })
    },
    plugins: {
      getAll: () => Promise.resolve({ ok: true, value: [] }),
      toggle: () => Promise.resolve({ ok: true, value: { success: true } }),
      install: () => Promise.resolve({ ok: true, value: { success: true } }),
      uninstall: () => Promise.resolve({ ok: true, value: { success: true } })
    },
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
    clearCache: () => Promise.resolve({ ok: true, value: { success: true } }),
    clearCookies: () => Promise.resolve({ ok: true, value: { success: true } }),
    executeExtension: () =>
      Promise.resolve({ ok: false, error: 'QuickJS bridge pending wiring' }),
    cancelExtensionExecution: () => Promise.resolve({ ok: true, value: undefined }),
    installExtension: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
    openExternal: (url: string) => {
      if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
      return Promise.resolve({ ok: true, value: undefined })
    },
    openInternalBrowser: () => Promise.resolve({ ok: true, value: undefined }),
    download: {
      start: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
      cancel: () => Promise.resolve({ ok: true, value: undefined }),
      getStatus: () =>
        Promise.resolve({
          ok: true,
          value: { status: 'none', totalPages: 0, cachedPages: 0, progress: 0 }
        }),
      getMangaDownloads: () => Promise.resolve({ ok: true, value: [] }),
      getAllMangaDownloads: () => Promise.resolve({ ok: true, value: [] }),
      remove: () => Promise.resolve({ ok: true, value: undefined }),
      clearAll: () => Promise.resolve({ ok: true, value: undefined })
    },
    window: {
      minimize: () => Promise.resolve({ ok: true, value: undefined }),
      maximize: () => Promise.resolve({ ok: true, value: undefined }),
      restore: () => Promise.resolve({ ok: true, value: undefined }),
      close: () => Promise.resolve({ ok: true, value: undefined }),
      isMaximized: () => Promise.resolve({ ok: true, value: false }),
      setFullScreen: () => Promise.resolve({ ok: true, value: undefined }),
      isFullScreen: () => Promise.resolve({ ok: true, value: false }),
      onFullScreenChange: noopUnsub,
      updateOverlay: () => Promise.resolve({ ok: true, value: undefined }),
      setIcon: () => Promise.resolve({ ok: true, value: undefined }),
      openExternal: (url: string) => {
        if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
          window.open(url, '_blank', 'noopener,noreferrer')
        }
        return Promise.resolve({ ok: true, value: undefined })
      },
      openInternalBrowser: () => Promise.resolve({ ok: true, value: undefined })
    },
    onAppUpdate: noopUnsub,
    onDownloadEvent: noopUnsub,
    onCfStatus: noopUnsub,
    onCacheInvalidate: noopUnsub,
    installUpdate: () => Promise.resolve({ ok: true, value: undefined }),
    checkForUpdates: () => Promise.resolve({ ok: true, value: { updateAvailable: false } }),
    cfBypass: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
    cfFetchHtml: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
    setStreamHeaders: () => Promise.resolve({ ok: true, value: undefined }),
    probeStream: () => Promise.resolve({ ok: true, value: { alive: false, status: 0 } }),
    getSystemState: () =>
      Promise.resolve({ ok: true, value: { downloads: {}, sync: { status: 'idle' } } }),
    onSystemStateUpdate: noopUnsub,
    trackers: {
      getByManga: (mangaId: string) => tauriCall<Tracker[]>('db_get_trackers', { mangaId }),
      save: (tracker: Tracker) => tauriCall<void>('db_save_tracker', { tracker }),
      delete: () => Promise.resolve({ ok: true, value: undefined }),
      authAniList: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
      getUserAniList: () => Promise.resolve({ ok: true, value: null }),
      setTokenAniList: () => Promise.resolve({ ok: true, value: undefined }),
      logoutAniList: () => Promise.resolve({ ok: true, value: undefined }),
      searchAniList: () => Promise.resolve({ ok: true, value: [] }),
      getMediaAniList: () => Promise.resolve({ ok: true, value: null }),
      updateAniList: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
      processQueue: () => Promise.resolve({ ok: true, value: undefined }),
      getSkipTimes: () => Promise.resolve({ ok: true, value: null })
    },
    backup: {
      export: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' }),
      import: () => Promise.resolve({ ok: false, error: 'Not yet wired in Tauri shell' })
    },
    discord: {
      setActivity: () => Promise.resolve({ ok: true, value: { enabled: false, connected: false } }),
      clear: () => Promise.resolve({ ok: true, value: { enabled: false, connected: false } }),
      getStatus: () => Promise.resolve({ ok: true, value: { enabled: false, connected: false } })
    }
  } as unknown as ElectronApi

  setPlatformApi(api)
  return true
}
