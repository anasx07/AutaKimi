import { setPlatformApi } from '@common/client'
import desktopPkg from '../../../../../package.json'
import type {
  Chapter,
  ElectronApi,
  Extension,
  HistoryEntry,
  IpcResult,
  Manga,
  Tracker
} from '@common/types'
import type {
  InstallPluginArgs,
  PluginExecuteResult,
  PluginView
} from '@common/services/plugin.service'

interface TauriInternals {
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>
  transformCallback?: (cb: (event: { payload: unknown }) => void, once?: boolean) => number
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

function subscribeTauriEvent<T>(eventName: string, callback: (payload: T) => void): () => void {
  const internals = getTauriInternals()
  if (!internals?.invoke || typeof internals.transformCallback !== 'function') {
    return () => {}
  }

  let unlistenId: number | null = null
  let cancelled = false
  const handlerId = internals.transformCallback((event) => {
    callback(event.payload as T)
  })

  void internals
    .invoke<number>('plugin:event|listen', {
      event: eventName,
      target: { kind: 'Any' },
      handler: handlerId
    })
    .then((id) => {
      if (cancelled) {
        void internals.invoke?.('plugin:event|unlisten', { event: eventName, eventId: id })
      } else {
        unlistenId = id
      }
    })
    .catch(() => {})

  return () => {
    cancelled = true
    if (unlistenId !== null) {
      void internals.invoke?.('plugin:event|unlisten', {
        event: eventName,
        eventId: unlistenId
      })
    }
  }
}

type AppUpdateCallback = Parameters<ElectronApi['onAppUpdate']>[0]
const appUpdateListeners = new Set<AppUpdateCallback>()
let latestReleaseUrl: string | null = null

function emitAppUpdate(payload: Parameters<AppUpdateCallback>[0]): void {
  for (const cb of appUpdateListeners) {
    try {
      cb(payload)
    } catch {}
  }
}

interface UpdaterCheckResponse {
  updateAvailable?: boolean
  nativeUpdater?: boolean
  currentVersion?: string
  version?: string
  releaseUrl?: string
}

let latestHasNativeUpdater = false

async function runUpdateCheck(manual: boolean): Promise<IpcResult<UpdaterCheckResponse>> {
  emitAppUpdate({ status: 'checking', manual })
  const res = await tauriCall<UpdaterCheckResponse>('updater_check_for_updates')
  if (!res.ok) {
    emitAppUpdate({ status: 'error', error: res.error, manual })
    return res
  }
  const data = res.value || {}
  if (data.updateAvailable && data.version) {
    latestReleaseUrl = data.releaseUrl || 'https://github.com/anasx07/AutaKimi/releases/latest'
    latestHasNativeUpdater = Boolean(data.nativeUpdater)
    emitAppUpdate({ status: 'downloaded', version: data.version, manual })
  } else {
    latestHasNativeUpdater = false
    emitAppUpdate({ status: 'idle', manual })
  }
  return res
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    if (appUpdateListeners.size > 0) {
      void runUpdateCheck(false)
    }
  }, 6000)
}

let cachedProxyBaseUrl: string | null = null

export function getTauriProxyBaseUrl(): string | null {
  return cachedProxyBaseUrl
}

export function buildTauriProxyUrl(
  kind: 'img' | 'stream',
  targetUrl: string,
  referer?: string
): string | null {
  if (!cachedProxyBaseUrl || !targetUrl) return null
  const params = new URLSearchParams({ url: targetUrl })
  if (referer) params.set('referer', referer)
  return `${cachedProxyBaseUrl}/${kind}?${params.toString()}`
}

/**
 * Registers the Tauri v2 IPC bridge when the renderer runs inside the Tauri
 * WebView shell (`window.__TAURI_INTERNALS__`), leaving Electron untouched.
 */
export function initTauriBridgeIfNeeded(): boolean {
  if (!getTauriInternals()) return false

  // Warm cached local proxy base URL on startup
  void tauriCall<string>('proxy_get_base_url').then((res) => {
    if (res.ok && res.value) cachedProxyBaseUrl = res.value
  })

  const api: ElectronApi = {
    version: desktopPkg.version,
    platform: 'win32',
    init: async () => {
      const res = await tauriCall<string>('proxy_get_base_url')
      if (res.ok && res.value) cachedProxyBaseUrl = res.value
      return tauriCall<void>('core_init')
    },
    fetchRepo: (url: string) => tauriCall('net_fetch_repo', { url }),
    fetchText: (url: string) => tauriCall<string>('net_fetch_text', { url }),
    detectTheme: () => Promise.resolve({ ok: false, error: 'Scheduled for next Tauri IPC pass' }),
    sync: {
      startServer: () => tauriCall('sync_start_server'),
      stopServer: () => tauriCall<void>('sync_stop_server'),
      getStatus: () => tauriCall('sync_get_status'),
      getPairingPayload: () => tauriCall('sync_get_pairing_payload')
    },
    sources: {
      getRepos: () => tauriCall<string[]>('sources_get_repos'),
      addRepo: (url: string) => tauriCall('sources_add_repo', { url }),
      removeRepo: (url: string) => tauriCall('sources_remove_repo', { url }),
      refreshAll: () => tauriCall('sources_refresh_all'),
      getAllSources: () => tauriCall('sources_get_all'),
      getCatalogExtensions: (lang?: string) =>
        tauriCall('sources_get_catalog_extensions', { lang: lang ?? null }),
      selectDirectory: () => Promise.resolve({ ok: true, value: null })
    },
    plugins: {
      getAll: () => tauriCall<PluginView[]>('plugins_get_all'),
      toggle: (id: string, enabled: boolean) =>
        tauriCall<{ success: boolean }>('plugins_toggle', { id, enabled }),
      install: (plugin: InstallPluginArgs) =>
        tauriCall<{ success: boolean }>('plugins_install', { plugin }),
      uninstall: (id: string) =>
        tauriCall<{ success: boolean }>('plugins_uninstall', { id }),
      execute: (id: string, context?: Record<string, unknown>) =>
        tauriCall<PluginExecuteResult>('plugins_execute', {
          id,
          context: context ?? null
        }),
      getSettings: (id: string) =>
        tauriCall<Record<string, unknown>>('plugins_get_settings', { id }),
      setSettings: (id: string, settings: Record<string, unknown>) =>
        tauriCall<{ success: boolean }>('plugins_set_settings', { id, settings })
    },
    db: {
      getExtensions: () => tauriCall<Extension[]>('db_get_extensions'),
      getExtension: (pkg: string) => tauriCall<Extension | null>('db_get_extension', { pkg }),
      addExtension: (data) => tauriCall<void>('db_add_extension', { ext: data }),
      removeExtension: (pkg: string) => tauriCall<void>('db_remove_extension', { pkg }),
      getLibrary: (args) => tauriCall<Manga[]>('db_get_library', { args: args ?? {} }),
      toggleLibrary: (manga: Manga) => {
        const raw = manga as unknown as Record<string, unknown>
        const resolvedType =
          (typeof raw.mediaType === 'string' && raw.mediaType) ||
          (typeof raw.type === 'string' && raw.type) ||
          'manga'
        const { mediaType: _ignored, ...rest } = raw
        void _ignored
        return tauriCall<{ added: boolean }>('db_toggle_library', {
          entry: { ...rest, type: resolvedType }
        })
      },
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
      updateHistoryDuration: (id: number, durationSeconds: number) =>
        tauriCall<void>('db_update_history_duration', { id, durationSeconds }),
      deleteHistoryEntry: (id: number) => tauriCall<void>('db_delete_history_entry', { id }),
      deleteHistoryByManga: (mangaId: string) =>
        tauriCall<void>('db_delete_history_by_manga', { mangaId }),
      clearHistory: (type) => tauriCall<void>('db_clear_history', { mediaType: type ?? null }),
      getMangaCache: (id: string) => tauriCall('db_get_manga_cache', { id }),
      saveMangaCache: (entry) => tauriCall<void>('db_save_manga_cache', { entry })
    },
    clearCache: () => tauriCall('core_clear_cache'),
    clearCookies: () => tauriCall('cf_clear_cookies'),
    executeExtension: (args) => tauriCall('extension_execute', { args }),
    cancelExtensionExecution: () => tauriCall<void>('extension_cancel_execution'),
    installExtension: (ext: Extension, repoUrl: string) =>
      tauriCall('extension_install', { ext, repoUrl: repoUrl ?? null }),
    openExternal: (url: string) => {
      if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
        return tauriCall<void>('open_external', { url })
      }
      return Promise.resolve({ ok: false, error: 'Unsupported URL scheme' })
    },
    openInternalBrowser: (url: string) => tauriCall<void>('cf_bypass', { url, silent: false }),
    download: {
      start: (args) => tauriCall('download_start', { args }),
      cancel: (args) => tauriCall<void>('download_cancel', { args }),
      getStatus: (args) => tauriCall('download_get_status', { args }),
      getMangaDownloads: (mangaId: string) =>
        tauriCall('download_get_manga_downloads', { mangaId }),
      getAllMangaDownloads: () => tauriCall('download_get_all_manga_downloads'),
      remove: (args) => tauriCall<void>('download_remove', { args }),
      clearAll: () => tauriCall<void>('download_clear_all')
    },
    window: {
      minimize: () => tauriCall<void>('window_minimize'),
      maximize: () => tauriCall<void>('window_maximize'),
      restore: () => tauriCall<void>('window_restore'),
      close: () => tauriCall<void>('window_close'),
      isMaximized: () => tauriCall<boolean>('window_is_maximized'),
      setFullScreen: (fullscreen: boolean) =>
        tauriCall<void>('window_set_fullscreen', { fullscreen }),
      isFullScreen: () => tauriCall<boolean>('window_is_fullscreen'),
      onFullScreenChange: (cb) => subscribeTauriEvent<boolean>('window-fullscreen-change', cb),
      updateOverlay: () => Promise.resolve({ ok: true, value: undefined }),
      setIcon: () => Promise.resolve({ ok: true, value: undefined }),
      openExternal: (url: string) => {
        if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
          return tauriCall<void>('open_external', { url })
        }
        return Promise.resolve({ ok: false, error: 'Unsupported URL scheme' })
      },
      openInternalBrowser: (url: string) => tauriCall<void>('cf_bypass', { url, silent: false })
    },
    onAppUpdate: (cb) => {
      appUpdateListeners.add(cb)
      const unsubNative = subscribeTauriEvent<Parameters<AppUpdateCallback>[0]>(
        'app-update-progress',
        (payload) => emitAppUpdate(payload)
      )
      return () => {
        appUpdateListeners.delete(cb)
        unsubNative()
      }
    },
    onDownloadEvent: (cb) => subscribeTauriEvent('download-event', cb),
    onCfStatus: (cb) => subscribeTauriEvent('cf-status', cb),
    onCacheInvalidate: (cb) => subscribeTauriEvent('cache-invalidate', cb),
    installUpdate: async () => {
      if (latestHasNativeUpdater) {
        const res = await tauriCall<void>('updater_download_and_install')
        if (res.ok) return res
        emitAppUpdate({ status: 'error', error: res.error, manual: true })
        return res
      }
      return tauriCall<void>('open_external', {
        url: latestReleaseUrl || 'https://github.com/anasx07/AutaKimi/releases/latest'
      })
    },
    checkForUpdates: () => runUpdateCheck(true),
    cfBypass: (url: string, silent = false) =>
      tauriCall('cf_bypass', {
        url,
        silent,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null
      }),
    cfFetchHtml: (url: string, silent = false) => tauriCall<string>('cf_fetch_html', { url, silent }),
    setStreamHeaders: (args) => tauriCall<void>('proxy_set_stream_headers', { args }),
    probeStream: (args) => tauriCall('net_probe_stream', { args }),
    getSystemState: () => tauriCall('get_system_state'),
    onSystemStateUpdate: (cb) => subscribeTauriEvent('system-state-update', cb),
    trackers: {
      getByManga: (mangaId: string) => tauriCall<Tracker[]>('db_get_trackers', { mangaId }),
      save: (tracker: Tracker) => tauriCall<void>('db_save_tracker', { tracker }),
      delete: (args: { mangaId: string; provider: string }) =>
        tauriCall<void>('db_delete_tracker', { mangaId: args.mangaId, provider: args.provider }),
      authAniList: () => Promise.resolve({ ok: false, error: 'Use token login in Tauri shell' }),
      getUserAniList: () => tauriCall('tracker_get_user_anilist'),
      setTokenAniList: (token: string) => tauriCall<void>('tracker_set_token_anilist', { token }),
      logoutAniList: () => tauriCall<void>('tracker_logout_anilist'),
      searchAniList: (args) => tauriCall('tracker_search_anilist', { args }),
      getMediaAniList: (mediaId: number) => tauriCall('tracker_get_media_anilist', { mediaId }),
      updateAniList: (args) => tauriCall('tracker_update_anilist', { args }),
      processQueue: () => tauriCall<void>('tracker_process_queue'),
      getSkipTimes: (args) => tauriCall('tracker_get_skip_times', { args })
    },
    backup: {
      export: () => tauriCall('backup_export'),
      import: (filePath?: string) => tauriCall('backup_import', { filePath: filePath ?? null })
    },
    discord: {
      setActivity: (input) => tauriCall('discord_set_activity', { input }),
      clear: () => tauriCall('discord_clear'),
      getStatus: () => tauriCall('discord_get_status')
    }
  } as unknown as ElectronApi

  setPlatformApi(api)

  // Auto-open the visible manual Cloudflare verification WebView when the
  // sandbox detects a 403/503 challenge, and wait for `cf-status` ("solved" /
  // "closed") before clearing the guard and refetching media queries.
  const activeCfHosts = new Set<string>()
  subscribeTauriEvent<{ status?: string; host?: string; domain?: string }>(
    'cf-status',
    (payload) => {
      const host = (payload?.host || payload?.domain || '').toLowerCase()
      if (host) activeCfHosts.delete(host)
      if (payload?.status === 'solved') {
        window.dispatchEvent(
          new CustomEvent('autakimi:cf-bypassed', {
            detail: { host, domain: payload.domain }
          })
        )
      }
    }
  )
  subscribeTauriEvent<{ url?: string; host?: string }>('cf-challenge', (payload) => {
    const url = payload?.url
    const host = (payload?.host || '').toLowerCase()
    if (!url || !host || activeCfHosts.has(host)) return
    activeCfHosts.add(host)
    void tauriCall('cf_bypass', {
      url,
      silent: false,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null
    }).then((res) => {
      if (!res.ok) activeCfHosts.delete(host)
    })
  })

  return true
}
