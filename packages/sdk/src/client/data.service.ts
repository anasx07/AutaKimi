import type {
  Chapter,
  ElectronApi,
  Extension,
  FetchOptions,
  HistoryEntry,
  IpcResult,
  Manga,
  StateUpdateEvent,
  Tracker,
  TrackerProvider
} from '../types'
import { NetworkClient } from '../services/network'
import type { SkipTimesRequest } from '../services/skipTimes.service'
import type {
  InstallPluginArgs,
  PluginExecuteResult,
  PluginView
} from '../services/plugin.service'
import { normalizeManga } from '../utils/mangaNormalizer'
import type { DiscordPresenceMediaInput, DiscordRpcStatus } from '../utils/discordPresence'
import { getApi, callIpc } from './index'

type BypassStatusListener = (isBypassing: boolean, domain?: string) => void

let bypassStatusListener: BypassStatusListener | null = null

export const setBypassStatusListener = (listener: BypassStatusListener | null): void => {
  bypassStatusListener = listener
}

export const SystemService = {
  init: () => callIpc(() => getApi().init()),
  getSystemState: () => callIpc(() => getApi().getSystemState()),
  onSystemStateUpdate: (callback: (data: StateUpdateEvent) => void) =>
    getApi().onSystemStateUpdate(callback),
  get version() {
    return getApi()?.version || '0.0.0'
  },
  checkForUpdates: () => callIpc(() => getApi().checkForUpdates()),
  installUpdate: () => callIpc(() => getApi().installUpdate()),
  detectTheme: (baseUrl: string) => callIpc(() => getApi().detectTheme(baseUrl)),
  clearCache: () => callIpc(() => getApi().clearCache()),
  clearCookies: () => callIpc(() => getApi().clearCookies()),
  onAppUpdate: (callback: Parameters<ElectronApi['onAppUpdate']>[0]) =>
    getApi().onAppUpdate(callback),
  onCacheInvalidate: (callback: (data: { group: string; key?: string }) => void) =>
    getApi().onCacheInvalidate(callback),
  get platform() {
    return getApi()?.platform || 'win32'
  }
}

export const DatabaseService = {
  getExtensions: () => callIpc(() => getApi().db.getExtensions()),
  addExtension: (data: Parameters<ElectronApi['db']['addExtension']>[0]) =>
    callIpc(() => getApi().db.addExtension(data)),
  getExtension: (pkg: string) => callIpc(() => getApi().db.getExtension(pkg)),
  removeExtension: (pkg: string) => callIpc(() => getApi().db.removeExtension(pkg)),
  getInstalledExtensions: () => callIpc(() => getApi().db.getExtensions()),
  getLibrary: (args?: { limit?: number; offset?: number; type?: 'manga' | 'anime' }) =>
    callIpc(() => getApi().db.getLibrary(args)),
  toggleLibrary: (manga: Manga) => callIpc(() => getApi().db.toggleLibrary(manga)),
  getSetting: (key: string) => callIpc(() => getApi().db.getSetting(key)),
  getSettings: () => callIpc(() => getApi().db.getSettings()),
  setSetting: (key: string, value: string) => callIpc(() => getApi().db.setSetting(key, value)),
  getProgress: (mangaId: string) => callIpc(() => getApi().db.getProgress(mangaId)),
  updateProgress: (data: {
    mangaId: string
    chapterId: string
    isRead: boolean
    lastPage?: number
  }) => callIpc(() => getApi().db.updateProgress(data)),
  updateProgressBatch: (data: {
    mangaId: string
    chapterIds: string[]
    isRead: boolean
    lastPage?: number
  }) => callIpc(() => getApi().db.updateProgressBatch(data)),
  addHistory: (data: HistoryEntry) => callIpc(() => getApi().db.addHistory(data)),
  updateHistoryDuration: (data: { mangaId: string; chapterId: string; durationSeconds: number }) =>
    callIpc(() => getApi().db.updateHistoryDuration(data)),
  getHistory: (args?: { limit?: number; offset?: number; type?: 'manga' | 'anime' } | number) =>
    callIpc(() => getApi().db.getHistory(args)),
  deleteHistoryEntry: (id: number) => callIpc(() => getApi().db.deleteHistoryEntry(id)),
  deleteHistoryByManga: (mangaId: string) =>
    callIpc(() => getApi().db.deleteHistoryByManga(mangaId)),
  clearHistory: (type?: 'manga' | 'anime') => callIpc(() => getApi().db.clearHistory(type)),
  clearLibrary: (type?: 'manga' | 'anime') => callIpc(() => getApi().db.clearLibrary(type)),
  getChapters: (mangaId: string) => callIpc(() => getApi().db.getChapters(mangaId)),
  saveChapters: (args: { mangaId: string; chapters: Chapter[] }) =>
    callIpc(() => getApi().db.saveChapters(args)),
  getMangaCache: (mangaId: string) => callIpc(() => getApi().db.getMangaCache(mangaId)),
  saveMangaCache: async (manga: Manga) => {
    const normalized = normalizeManga(manga)
    return callIpc(() => getApi().db.saveMangaCache({ ...normalized, pkg: manga.pkg } as Manga))
  }
}

export const NetworkBridge = {
  fetchRepo: (url: string) =>
    callIpc(() =>
      NetworkClient.executeWithRetry(
        () => getApi().fetchRepo(url),
        (r: IpcResult<unknown>) => !r.ok
      )
    ),
  fetchText: (url: string, options?: FetchOptions) =>
    callIpc(() =>
      NetworkClient.executeWithRetry(
        () => getApi().fetchText(url, options),
        (r: IpcResult<unknown>) => !r.ok,
        options?.attempts || 3,
        options?.delay || 1000
      )
    ),
  setStreamHeaders: (url: string, headers: Record<string, string>) =>
    callIpc(() => getApi().setStreamHeaders({ url, headers })),
  probeStream: (url: string, headers?: Record<string, string>, timeoutMs?: number) =>
    callIpc(() => getApi().probeStream({ url, headers, timeoutMs }))
}

const activeBypasses = new Map<string, Promise<unknown>>()

export const BypassService = {
  cfBypass: async (url: string, silent = false) => {
    const domain = new URL(url).hostname
    const existing = activeBypasses.get(domain)
    if (existing) return existing

    if (!silent) bypassStatusListener?.(true, domain)

    const bypassPromise = (async () => {
      try {
        const result = await Promise.race([
          callIpc(() => getApi().cfBypass(url, silent)),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Bypass timed out after 30s')), 30000)
          )
        ])
        return result
      } finally {
        if (!silent) bypassStatusListener?.(false)
        activeBypasses.delete(domain)
      }
    })()

    activeBypasses.set(domain, bypassPromise)
    return bypassPromise
  },
  cfFetchHtml: async (url: string, silent = false) => {
    const domain = new URL(url).hostname
    const existing = activeBypasses.get(domain)
    if (existing) return existing

    if (!silent) bypassStatusListener?.(true, domain)

    const fetchPromise = (async () => {
      try {
        const result = (await Promise.race([
          callIpc(() => getApi().cfFetchHtml(url, silent)),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Bypass timed out after 30s')), 30000)
          )
        ])) as string
        return result
      } finally {
        if (!silent) bypassStatusListener?.(false)
        activeBypasses.delete(domain)
      }
    })()

    activeBypasses.set(domain, fetchPromise)
    return fetchPromise
  }
}

export const ExtensionService = {
  getExtensionIcon: (pkg: string): string => {
    // Tauri v3 serves icons via its custom `autakimi-cache` URI scheme;
    // WebView2 on Windows maps custom schemes to http://<scheme>.localhost.
    const isTauri =
      typeof window !== 'undefined' &&
      !!(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
    if (isTauri) {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
      return /Windows/i.test(ua)
        ? `http://autakimi-cache.localhost/local-icon/${pkg}.png`
        : `autakimi-cache://localhost/local-icon/${pkg}.png`
    }
    return `autakimi-cache://local-icon/${pkg}.png`
  },
  executeExtension: (args: { pkg: string; code: string; contextArgs?: Record<string, unknown> }) =>
    callIpc(() => getApi().executeExtension(args)),
  installExtension: (ext: Extension, repoUrl: string) =>
    callIpc(() => getApi().installExtension(ext, repoUrl)),
  getExtensionsCatalog: (lang?: string) => callIpc(() => getApi().sources.getCatalogExtensions(lang))
}

export const DownloadService = {
  start: (args: {
    mangaId: string
    chapterId: string
    pageUrls: string[]
    type: 'manga' | 'anime'
    mangaTitle?: string
    extensionName?: string
    chapterTitle?: string
    headers?: Record<string, string>
  }) => callIpc(() => getApi().download.start(args)),
  cancel: (args: { mangaId: string; chapterId: string }) =>
    callIpc(() => getApi().download.cancel(args)),
  getStatus: (args: { mangaId: string; chapterId: string }) =>
    callIpc(() => getApi().download.getStatus(args)),
  getMangaDownloads: (mangaId: string) => callIpc(() => getApi().download.getMangaDownloads(mangaId)),
  getAllMangaDownloads: (type?: 'manga' | 'anime') =>
    callIpc(() => getApi().download.getAllMangaDownloads(type)),
  remove: (args: { mangaId: string; chapterId: string }) =>
    callIpc(() => getApi().download.remove(args)),
  clearAll: (type?: 'manga' | 'anime') => callIpc(() => getApi().download.clearAll(type))
}

export const WindowService = {
  minimize: () => callIpc(() => getApi().window.minimize()),
  maximize: () => callIpc(() => getApi().window.maximize()),
  restore: () => callIpc(() => getApi().window.restore()),
  close: () => callIpc(() => getApi().window.close()),
  isMaximized: () => callIpc(() => getApi().window.isMaximized()),
  setFullScreen: (flag: boolean) => callIpc(() => getApi().window.setFullScreen(flag)),
  isFullScreen: () => callIpc(() => getApi().window.isFullScreen()),
  onFullScreenChange: (
    callback: Parameters<ElectronApi['window']['onFullScreenChange']>[0]
  ) => getApi().window.onFullScreenChange(callback),
  updateOverlay: (options: { color: string; symbolColor: string }) =>
    callIpc(() => getApi().window.updateOverlay(options)),
  setIcon: (iconId: string) => callIpc(() => getApi().window.setIcon(iconId)),
  openExternal: (url: string) => callIpc(() => getApi().openExternal(url)),
  openInternalBrowser: (url: string) => callIpc(() => getApi().openInternalBrowser(url))
}

export const SourceService = {
  getRepos: () => callIpc(() => getApi().sources.getRepos()),
  addRepo: (url: string) => callIpc(() => getApi().sources.addRepo(url)),
  removeRepo: (url: string) => callIpc(() => getApi().sources.removeRepo(url)),
  refreshAll: () => callIpc(() => getApi().sources.refreshAll()),
  getAllSources: () => callIpc(() => getApi().sources.getAllSources()),
  selectDirectory: () => callIpc(() => getApi().sources.selectDirectory())
}

export const PluginService = {
  getAll: () => callIpc(() => getApi().plugins.getAll()) as Promise<PluginView[]>,
  toggle: (id: string, enabled: boolean) => callIpc(() => getApi().plugins.toggle(id, enabled)),
  install: (plugin: InstallPluginArgs) =>
    callIpc(() =>
      getApi().plugins.install(
        plugin as unknown as Parameters<ElectronApi['plugins']['install']>[0]
      )
    ),
  uninstall: (id: string) => callIpc(() => getApi().plugins.uninstall(id)),
  execute: (id: string, context?: Record<string, unknown>) =>
    callIpc(() => {
      const fn = (
        getApi().plugins as {
          execute?: (
            id: string,
            context?: Record<string, unknown>
          ) => Promise<IpcResult<PluginExecuteResult>>
        }
      ).execute
      if (!fn) {
        return Promise.resolve({
          ok: true as const,
          value: { ok: false, error: 'Plugin executor is not supported on this platform' }
        })
      }
      return fn(id, context)
    }) as Promise<PluginExecuteResult>,
  getSettings: (id: string) =>
    callIpc(() => {
      const fn = (
        getApi().plugins as {
          getSettings?: (id: string) => Promise<IpcResult<Record<string, unknown>>>
        }
      ).getSettings
      if (!fn) return Promise.resolve({ ok: true as const, value: {} })
      return fn(id)
    }) as Promise<Record<string, unknown>>,
  setSettings: (id: string, settings: Record<string, unknown>) =>
    callIpc(() => {
      const fn = (
        getApi().plugins as {
          setSettings?: (
            id: string,
            settings: Record<string, unknown>
          ) => Promise<IpcResult<{ success: boolean }>>
        }
      ).setSettings
      if (!fn) return Promise.resolve({ ok: true as const, value: { success: true } })
      return fn(id, settings)
    }) as Promise<{ success: boolean }>
}

export const SyncService = {
  startServer: () => callIpc(() => getApi().sync.startServer()),
  stopServer: () => callIpc(() => getApi().sync.stopServer()),
  getStatus: () => callIpc(() => getApi().sync.getStatus()),
  getPairingPayload: (args: { ip: string; port: number }) =>
    callIpc(() => getApi().sync.getPairingPayload(args))
}

export const TrackerService = {
  getByManga: (mangaId: string) => callIpc(() => getApi().trackers.getByManga(mangaId)),
  save: (tracker: Tracker) => callIpc(() => getApi().trackers.save(tracker)),
  delete: (mangaId: string, provider: TrackerProvider) =>
    callIpc(() => getApi().trackers.delete({ mangaId, provider })),
  authAniList: () => callIpc(() => getApi().trackers.authAniList()),
  getUserAniList: () => callIpc(() => getApi().trackers.getUserAniList()),
  setTokenAniList: (token: string) => callIpc(() => getApi().trackers.setTokenAniList(token)),
  logoutAniList: () => callIpc(() => getApi().trackers.logoutAniList()),
  searchAniList: (query: string, type: 'ANIME' | 'MANGA' = 'MANGA') =>
    callIpc(() => getApi().trackers.searchAniList({ query, type })),
  getMediaAniList: (mediaId: number) => callIpc(() => getApi().trackers.getMediaAniList(mediaId)),
  updateAniList: (args: { mediaId: number; status?: string; progress?: number; score?: number }) =>
    callIpc(() => getApi().trackers.updateAniList(args)),
  processQueue: () => callIpc(() => getApi().trackers.processQueue()),
  getSkipTimes: (args: SkipTimesRequest) => callIpc(() => getApi().trackers.getSkipTimes(args))
}

export const BackupService = {
  export: () => callIpc(() => getApi().backup.export()),
  import: () => callIpc(() => getApi().backup.import())
}

export const DiscordService = {
  setActivity: (input: DiscordPresenceMediaInput): Promise<DiscordRpcStatus> =>
    callIpc(() => getApi().discord.setActivity(input)),
  clear: (): Promise<DiscordRpcStatus> => callIpc(() => getApi().discord.clear()),
  getStatus: (): Promise<DiscordRpcStatus> => callIpc(() => getApi().discord.getStatus())
}

export const DataService = {
  init: SystemService.init,
  getSystemState: SystemService.getSystemState,
  onSystemStateUpdate: SystemService.onSystemStateUpdate,
  checkForUpdates: SystemService.checkForUpdates,
  installUpdate: SystemService.installUpdate,
  onAppUpdate: SystemService.onAppUpdate,
  onCacheInvalidate: SystemService.onCacheInvalidate,
  detectTheme: SystemService.detectTheme,
  clearCache: SystemService.clearCache,
  clearCookies: SystemService.clearCookies,
  openExternal: WindowService.openExternal,
  openInternalBrowser: WindowService.openInternalBrowser,
  get version() {
    return SystemService.version
  },
  get platform() {
    return SystemService.platform
  },
  db: DatabaseService,
  ...NetworkBridge,
  ...ExtensionService,
  ...BypassService,
  window: WindowService,
  download: DownloadService,
  sources: SourceService,
  plugins: PluginService,
  sync: SyncService,
  tracker: TrackerService,
  backup: BackupService,
  discord: DiscordService
}
