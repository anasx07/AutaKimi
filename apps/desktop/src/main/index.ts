import './pre-init'

import { app, BrowserWindow, ipcMain, protocol, session, net } from 'electron'
import { join } from 'path'
import { NetworkConfig } from '@common/config/network'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { ServiceRegistry } from './services/service.registry'
import { downloadManager } from './services/download.service'
import {
  installPendingUpdateOnStartup,
  initializeAutoUpdater,
  replayUpdateStateToRenderer
} from './services/app-updater'
import { resolveDesktopAppIconPath } from './utils/appIcon'

if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    if (!mainWindow.isVisible()) mainWindow.show()
    mainWindow.focus()
  }
})

// Disable Chromium automation detection flags (required for Cloudflare bypass)
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled')
// Allow unmuted video autoplay without requiring user gesture across native and embed players
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

import { networkClient } from '@common'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import { cacheManager } from './services/cache.service'
import {
  buildOriginAllowlist,
  detectImageMimeType,
  isAllowedImageContentType,
  isIconUrl,
  isPathInside,
  validateGenericCacheUrl,
  validateIconUrl,
  MAX_GENERIC_CACHE_RESPONSE_BYTES,
  MAX_ICON_REMOTE_BYTES
} from './utils/cacheProtocol'

// Register Services
import db, { runCleanupRoutine, settingsRepo, mangaCacheRepo, extensionRepo, sqliteDb } from './db'
import { extensionOrchestrator } from './services/extension.service'
import { identityService } from './services/identity.service'
import { syncServer } from './services/sync-server.service'
import { cloudflareService } from './services/cloudflare.service'
import { pluginManager } from './services/plugin.manager'
import { broadcastService } from './services/broadcast.service'
import { streamProxyService } from './services/stream-proxy.service'
import { trackingService } from './services/tracking.service'
import { discordRpcService } from './services/discord-rpc.service'

cacheManager.setMangaRepo(mangaCacheRepo)
ServiceRegistry.register(cacheManager)
ServiceRegistry.register(broadcastService)
ServiceRegistry.register(identityService)
ServiceRegistry.register(syncServer)
ServiceRegistry.register(cloudflareService)
ServiceRegistry.register(downloadManager)
ServiceRegistry.register(extensionOrchestrator)
ServiceRegistry.register(pluginManager)
ServiceRegistry.register(streamProxyService)
ServiceRegistry.register(trackingService)
ServiceRegistry.register(discordRpcService)
import { registerDatabaseHandlers } from './ipc/database'
import { registerExtensionHandlers } from './ipc/extensions'
import { registerNetworkHandlers } from './ipc/network'
import { registerWindowHandlers } from './ipc/window'
import { registerDownloadHandlers } from './ipc/downloads'
import { registerSyncHandlers } from './ipc/sync'
import { registerSourceHandlers } from './ipc/sources'
import { registerTrackerHandlers } from './ipc/trackers'
import { registerBackupHandlers } from './ipc/backup'
import { registerDiscordHandlers } from './ipc/discord'
import { IpcChannel } from './types/ipc'

import { handleLocalProtocol } from './utils/localProtocol'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'autakimi-cache',
    privileges: { bypassCSP: true, secure: true, supportFetchAPI: true }
  },
  {
    scheme: 'autakimi-local',
    privileges: { bypassCSP: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
])

let mainWindow: BrowserWindow | null = null
let windowState = {
  width: 1000,
  height: 750,
  x: undefined as number | undefined,
  y: undefined as number | undefined,
  isMaximized: false
}

function createWindow(initialIconId?: string): void {
  const initialIcon = resolveDesktopAppIconPath(initialIconId)
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    ...(process.platform === 'win32'
      ? {
          titleBarOverlay: {
            color: '#09090b',
            symbolColor: '#f4f4f5',
            height: 32
          }
        }
      : {}),
    ...(initialIcon ? { icon: initialIcon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: is.dev
    }
  })

  if (windowState.isMaximized) {
    mainWindow.maximize()
  }

  let saveTimeout: NodeJS.Timeout | null = null
  const saveState = () => {
    if (saveTimeout) clearTimeout(saveTimeout)
    saveTimeout = setTimeout(() => {
      if (!mainWindow) return
      let bounds: { x: number; y: number; width: number; height: number }
      try {
        bounds = mainWindow.getBounds()
      } catch (e) {
        return
      }
      const isMax = mainWindow.isMaximized()
      const state = {
        width: isMax ? windowState.width : bounds.width,
        height: isMax ? windowState.height : bounds.height,
        x: isMax ? windowState.x : bounds.x,
        y: isMax ? windowState.y : bounds.y,
        isMaximized: isMax
      }
      try {
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
          'window_state',
          JSON.stringify(state)
        )
        windowState = state
      } catch (e) {
        console.error('Failed to save window state:', e)
      }
    }, 500)
  }

  mainWindow.on('move', saveState)
  mainWindow.on('resize', saveState)

  // Notify renderer with userGesture=true on window blur/minimize/focus for Auto OS PiP
  const notifyAutoOsPipBlur = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents
      .executeJavaScript('window.__autakimiHandleWindowBlur?.()', true)
      .catch(() => {})
  }
  mainWindow.on('blur', notifyAutoOsPipBlur)
  mainWindow.on('minimize', notifyAutoOsPipBlur)
  mainWindow.on('focus', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents
      .executeJavaScript('window.__autakimiHandleWindowFocus?.()', true)
      .catch(() => {})
  })

  const notifyFullScreenChange = (flag: boolean): void => {
    broadcastService.send(IpcChannel.WINDOW_FULLSCREEN_CHANGE, flag)
  }
  mainWindow.on('enter-full-screen', () => notifyFullScreenChange(true))
  mainWindow.on('leave-full-screen', () => notifyFullScreenChange(false))
  mainWindow.on('enter-html-full-screen', () => notifyFullScreenChange(true))
  mainWindow.on('leave-html-full-screen', () => notifyFullScreenChange(false))

  mainWindow?.on('ready-to-show', () => {
    mainWindow?.show()
    // Inject webContents to BroadcastService for centralized IPC
    if (mainWindow) {
      broadcastService.setWebContents(mainWindow.webContents)
    }
    setTimeout(() => {
      runCleanupRoutine()
    }, 5000)
  })

  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow) {
      broadcastService.setWebContents(mainWindow.webContents)
      replayUpdateStateToRenderer()
    }
  })

  // Block ALL popup ads and external windows from embedded video players (Vidmoly, StreamWish, Byse, etc.)
  mainWindow?.webContents?.setWindowOpenHandler((details) => {
    console.warn('[Main] Blocked popup window from embed/player:', details.url)
    return { action: 'deny' }
  })

  // ─── Default Session Interceptors for Video Streaming & Embeds ───
  // 1. Strip frame-blocking headers (X-Frame-Options, Content-Security-Policy) so embeds load in iframes, and allow CORS
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    let responseHeaders = { ...details.responseHeaders }

    // Strip frame-blocking headers only on subFrame (embeds), not on XHR/media
    if (details.resourceType === 'subFrame') {
      for (const key in responseHeaders) {
        const lower = key.toLowerCase()
        if (
          lower === 'x-frame-options' ||
          lower === 'content-security-policy' ||
          lower === 'content-security-policy-report-only'
        ) {
          delete responseHeaders[key]
        }
      }
    }

    // Allow CORS headers for subframes, media streams, and XHR/fetch (case-insensitive cleanup first)
    if (
      details.resourceType === 'subFrame' ||
      details.resourceType === 'media' ||
      details.resourceType === 'xhr'
    ) {
      for (const key in responseHeaders) {
        const lower = key.toLowerCase()
        if (
          lower === 'access-control-allow-origin' ||
          lower === 'access-control-allow-methods' ||
          lower === 'access-control-allow-headers'
        ) {
          delete responseHeaders[key]
        }
      }
      responseHeaders['Access-Control-Allow-Origin'] = ['*']
      responseHeaders['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS, POST']
      responseHeaders['Access-Control-Allow-Headers'] = ['*']
    }

    // Central dispatcher: apply stream proxy rules for CORS and anime streaming
    responseHeaders = streamProxyService.applyResponseHeaders(details.url, responseHeaders)

    callback({ cancel: false, responseHeaders })
  })

  // 2. Block anti-sandbox redirects (e.g. Vidmoly eblock.php which displays "The embed could not be loaded")
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (details.url.includes('eblock.php')) {
      return callback({ cancel: true })
    }
    callback({ cancel: false })
  })

  // 3. Ensure valid Referer header for third-party streaming video embeds & registered stream proxy headers
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    let requestHeaders = { ...details.requestHeaders }

    // Stealth: Sanitize User-Agent to remove any Electron/AutaKimi leakage and mimic pure Google Chrome
    const currentUA = requestHeaders['User-Agent'] || requestHeaders['user-agent']
    if (!currentUA || currentUA.includes('Electron') || currentUA.includes('AutaKimi')) {
      requestHeaders['User-Agent'] = NetworkConfig.DEFAULT_UA
      delete requestHeaders['user-agent']
    }

    // Stealth: Inject standard Google Chrome Client Hints
    const platformStr =
      process.platform === 'win32'
        ? '"Windows"'
        : process.platform === 'darwin'
          ? '"macOS"'
          : '"Linux"'
    if (!requestHeaders['sec-ch-ua'] && !requestHeaders['Sec-CH-UA']) {
      requestHeaders['sec-ch-ua'] =
        '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"'
    }
    if (!requestHeaders['sec-ch-ua-mobile'] && !requestHeaders['Sec-CH-UA-Mobile']) {
      requestHeaders['sec-ch-ua-mobile'] = '?0'
    }
    if (!requestHeaders['sec-ch-ua-platform'] && !requestHeaders['Sec-CH-UA-Platform']) {
      requestHeaders['sec-ch-ua-platform'] = platformStr
    }

    const url = details.url.toLowerCase()
    if (
      url.includes('vidmoly') ||
      url.includes('lulustream') ||
      url.includes('morencius') ||
      url.includes('mp4upload') ||
      url.includes('sendvid') ||
      url.includes('uqload') ||
      url.includes('voe.sx') ||
      url.includes('mixdrop') ||
      url.includes('streamtape') ||
      url.includes('ok.ru') ||
      url.includes('okcdn.ru') ||
      url.includes('vkuser.net') ||
      url.includes('vk.com')
    ) {
      const currentRef = requestHeaders['Referer']
      if (!currentRef || currentRef.includes('localhost') || currentRef.startsWith('file:')) {
        try {
          const parsed = new URL(details.url)
          requestHeaders['Referer'] = `${parsed.protocol}//${parsed.host}/`
        } catch {}
      }
    }

    // Central dispatcher: apply custom registered stream headers (e.g. Origin, Referer, Auth)
    requestHeaders = streamProxyService.applyRequestHeaders(details.url, requestHeaders)

    callback({ cancel: false, requestHeaders })
  })

  // Prevent unauthorized top-level navigations on mainWindow
  mainWindow?.webContents?.on('will-navigate', (event, navigationUrl) => {
    const isDevUrl =
      is.dev &&
      process.env['ELECTRON_RENDERER_URL'] &&
      navigationUrl.startsWith(process.env['ELECTRON_RENDERER_URL'])
    const isLocalFile = navigationUrl.startsWith('file://')
    if (!isDevUrl && !isLocalFile) {
      event.preventDefault()
      console.warn('[Main] Blocked top-level navigation from embed/player:', navigationUrl)
    }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  // Set real Chrome User-Agent across all web requests and iframes
  session.defaultSession.setUserAgent(NetworkConfig.DEFAULT_UA)

  // Initialize Services
  await ServiceRegistry.initializeAll()

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.codixy.autakimi')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Register Modular IPC Handlers
  registerDatabaseHandlers()
  registerExtensionHandlers()
  registerNetworkHandlers()
  registerWindowHandlers()
  registerDownloadHandlers()
  registerSyncHandlers()
  registerSourceHandlers()
  registerTrackerHandlers()
  registerBackupHandlers()
  registerDiscordHandlers()

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  // === Local Protocol Handler ===
  protocol.handle('autakimi-local', async (request) => handleLocalProtocol(request))

  // === Cache Protocol Handler ===
  let cachedAllowlistData: { allowlist: ReturnType<typeof buildOriginAllowlist>; repos: unknown } | null = null
  let cachedAllowlistExpiresAt = 0
  const ALLOWLIST_CACHE_TTL_MS = 5000

  protocol.handle('autakimi-cache', async (request) => {
    try {
      const rawUrl = request.url

      // Cache the origin allowlist in memory for 5s to avoid 3 SQLite queries per image
      const now = Date.now()
      let allowlist: ReturnType<typeof buildOriginAllowlist>
      let repos: unknown
      if (cachedAllowlistData && now < cachedAllowlistExpiresAt) {
        allowlist = cachedAllowlistData.allowlist
        repos = cachedAllowlistData.repos
      } else {
        const [reposJson, installedExts, allSettings] = await Promise.all([
          settingsRepo.get('source_repositories'),
          extensionRepo.getAll().catch(() => []),
          settingsRepo.getAll().catch(() => [])
        ])
        repos = reposJson ? JSON.parse(reposJson) : []
        const overrideUrls = Array.isArray(allSettings)
          ? allSettings
              .filter(
                (row) =>
                  typeof row?.key === 'string' &&
                  row.key.startsWith('domain_override_') &&
                  typeof row.value === 'string' &&
                  row.value.trim()
              )
              .map((row) => row.value)
          : Object.entries(allSettings || {})
              .filter(([k, v]) => k.startsWith('domain_override_') && typeof v === 'string' && v.trim())
              .map(([, v]) => v as string)
        allowlist = buildOriginAllowlist(repos, [...installedExts, ...overrideUrls])
        cachedAllowlistData = { allowlist, repos }
        cachedAllowlistExpiresAt = now + ALLOWLIST_CACHE_TTL_MS
      }

      // Prioritize local extension icons (match /icon/, /icons/, or /local-icon/)
      if (isIconUrl(rawUrl.replace(/^autakimi-cache:\/\//i, 'https://'))) {
        const iconCheck = validateIconUrl(rawUrl)
        if (!iconCheck.ok) {
          return new Response(`Forbidden: ${iconCheck.reason}`, { status: iconCheck.status })
        }

        const filename = path.basename(iconCheck.url.toString())
        const candidates = new Set<string>([filename])
        if (filename.startsWith('ma.autakimi.extension.')) {
          const withoutPrefix = filename.replace(/^ma\.autakimi\.extension\./, '')
          candidates.add(withoutPrefix)
          const parts = withoutPrefix.split('.')
          if (parts.length > 1) {
            candidates.add(parts.slice(1).join('.'))
          }
        } else {
          candidates.add(`ma.autakimi.extension.${filename}`)
          const parts = filename.split('.')
          if (parts.length > 1) {
            candidates.add(parts.slice(1).join('.'))
          }
        }
        const candidateFilenames = Array.from(candidates)

        const userDataIconsDir = path.join(app.getPath('userData'), 'icons')
        if (!fs.existsSync(userDataIconsDir)) {
          fs.mkdirSync(userDataIconsDir, { recursive: true })
        }

        // 1. Check userData/icons cache first (defense in depth: ensure path
        //    stays inside the icons directory even though basename + join
        //    already prevents traversal).
        for (const fname of candidateFilenames) {
          const cachedIconPath = path.join(userDataIconsDir, fname)
          try {
            if (isPathInside(cachedIconPath, userDataIconsDir) && fs.existsSync(cachedIconPath)) {
              return new Response(fs.readFileSync(cachedIconPath), {
                headers: {
                  'Content-Type': 'image/png',
                  'X-Content-Type-Options': 'nosniff'
                }
              })
            }
          } catch (e) {
            console.error('Cached icon load failed:', e)
          }
        }

        // 2. Resolve icons from registered local repositories (e.g. autakimi-local://...)
        const localRepoDirs: string[] = []
        for (const repo of Array.isArray(repos) ? repos : []) {
          if (
            typeof repo === 'string' &&
            (repo.startsWith('autakimi-local://') ||
              repo.startsWith('file://') ||
              path.isAbsolute(repo))
          ) {
            try {
              const rawPath = decodeURIComponent(
                repo.replace(/^autakimi-local:\/\//i, '').replace(/^file:\/\//i, '')
              )
              const dir = path.dirname(rawPath)
              localRepoDirs.push(path.join(dir, 'icons'))
              localRepoDirs.push(path.join(dir, '..', 'icons'))
              localRepoDirs.push(path.join(dir, '..', 'dist', 'icons'))
            } catch {}
          }
        }

        // 3. Check bundled app resource icon locations (not repo-specific directories)
        const localIconBases = Array.from(
          new Set([
            ...localRepoDirs,
            path.resolve(__dirname, '../../src/renderer/src/app/assets/Animeicon'),
            path.resolve(__dirname, '../renderer/assets/Animeicon'),
            path.join(process.resourcesPath, 'icons'),
            path.join(process.resourcesPath, 'extensions', 'icons'),
            path.join(process.resourcesPath, 'Animeicon'),
            path.join(process.resourcesPath, 'app.asar', 'out', 'renderer', 'assets', 'Animeicon')
          ])
        ).filter(Boolean)

        for (const localIconBase of localIconBases) {
          for (const fname of candidateFilenames) {
            const localIconPath = path.join(localIconBase, fname)
            try {
              if (isPathInside(localIconPath, localIconBase) && fs.existsSync(localIconPath)) {
                const buffer = fs.readFileSync(localIconPath)
                // Cache it locally so subsequent lookups are instant
                const savePath = path.join(userDataIconsDir, filename)
                try {
                  if (isPathInside(savePath, userDataIconsDir)) {
                    fs.writeFileSync(savePath, buffer)
                  }
                } catch {}

                return new Response(buffer, {
                  headers: {
                    'Content-Type': 'image/png',
                    'X-Content-Type-Options': 'nosniff'
                  }
                })
              }
            } catch (e) {
              console.error('Local icon load failed:', e)
            }
          }
        }

        // 4. Fallback: Check user-configured remote repositories for the icon and cache it.
        const remoteRepos = (Array.isArray(repos) ? repos : []).filter(
          (r): r is string =>
            typeof r === 'string' && (r.startsWith('https://') || r.startsWith('http://'))
        )
        const reposToCheck = Array.from(new Set(remoteRepos))

        for (const repo of reposToCheck) {
          const baseUrl = repo
            .replace(/[\\/]?(manifest|templates)\.json$/i, '')
            .replace(/\/?$/, '/')

          for (const fname of candidateFilenames) {
            const remoteUrl = `${baseUrl}icons/${fname}`
            try {
              const res = await fetch(remoteUrl, { redirect: 'error' })
              if (res.ok) {
                const declared = res.headers.get('content-length')
                if (declared && parseInt(declared, 10) > MAX_ICON_REMOTE_BYTES) {
                  console.warn(`[autakimi-cache] Icon too large, skipping: ${remoteUrl}`)
                  continue
                }
                const buffer = await res.arrayBuffer()
                if (buffer.byteLength > MAX_ICON_REMOTE_BYTES) {
                  console.warn(`[autakimi-cache] Icon body too large, skipping: ${remoteUrl}`)
                  continue
                }

                // Cache it locally so it works offline.
                const savePath = path.join(userDataIconsDir, filename)
                try {
                  if (isPathInside(savePath, userDataIconsDir)) {
                    fs.writeFileSync(savePath, Buffer.from(buffer))
                  }
                } catch (writeErr) {
                  console.error('[autakimi-cache] Failed to write cached icon:', writeErr)
                }

                return new Response(buffer, {
                  headers: {
                    'Content-Type': 'image/png',
                    'X-Content-Type-Options': 'nosniff'
                  }
                })
              }
            } catch (e) {
              // Remote fallback network error
            }
          }
        }

        // Block remote icon fetching if all failed
        return new Response('Icon not found', { status: 404 })
      }

      // ─── Generic cache branch ──────────────────────────────────────────────
      const genericCheck = validateGenericCacheUrl(rawUrl, allowlist)
      if (!genericCheck.ok) {
        return new Response(`Forbidden: ${genericCheck.reason}`, { status: genericCheck.status })
      }
      const url = genericCheck.url.toString()

      const hash = crypto.createHash('md5').update(url).digest('hex')
      const imageCache = cacheManager.getImageCache()

      const buffer = await imageCache.get(hash)
      if (buffer) {
        const mimeType = detectImageMimeType(buffer, url)
        return new Response(new Uint8Array(buffer), {
          headers: {
            'Content-Type': mimeType,
            'X-Content-Type-Options': 'nosniff'
          }
        })
      }

      let origin = 'https://'
      try {
        origin = new URL(url).origin + '/'
      } catch {
        /* ignore */
      }

      const res = await networkClient.fetch(url, {
        headers: {
          'User-Agent': session.defaultSession.getUserAgent(),
          Referer: origin
        },
        attempts: NetworkConfig.DEFAULT_RETRY_ATTEMPTS,
        delay: NetworkConfig.DEFAULT_RETRY_DELAY,
        fetchFn: net.fetch,
        // Refuse upstream redirects so the response cannot pivot to a host
        // outside the allowlist via a 30x chain.
        redirect: 'error'
      })

      if (!res.ok) return new Response('Error loading resource', { status: res.status || 500 })
      const response = res.value

      // Reject non-image responses so the cached body cannot be used as
      // script/HTML via the bypassCSP privilege of this protocol.
      const upstreamType = response.headers.get('content-type')
      if (!isAllowedImageContentType(upstreamType)) {
        return new Response('Unsupported content type', { status: 415 })
      }

      // Enforce a size cap before fully buffering the response to prevent
      // OOM in the main process from a hostile or compromised upstream.
      const declared = response.headers.get('content-length')
      if (declared && parseInt(declared, 10) > MAX_GENERIC_CACHE_RESPONSE_BYTES) {
        return new Response('Response too large', { status: 413 })
      }
      const resBuffer = Buffer.from(await response.arrayBuffer())
      if (resBuffer.length > MAX_GENERIC_CACHE_RESPONSE_BYTES) {
        return new Response('Response too large', { status: 413 })
      }
      await imageCache.set(hash, resBuffer)

      const safeType =
        (upstreamType ? upstreamType.split(';')[0].trim() : '') ||
        detectImageMimeType(resBuffer, url)
      return new Response(new Uint8Array(resBuffer), {
        headers: {
          'Content-Type': safeType,
          'X-Content-Type-Options': 'nosniff'
        }
      })
    } catch (error) {
      console.error('Cache Protocol Error:', error)
      return new Response('Error loading resource', { status: 500 })
    }
  })

  // Option A: If a verified update is pending from an interrupted exit, apply it before opening UI
  if (installPendingUpdateOnStartup()) {
    return
  }

  initializeAutoUpdater()

  ipcMain.on(IpcChannel.GET_VERSION, (event) => {
    event.returnValue = app.getVersion()
  })

  // Load window state & preferred app icon
  let savedAppIcon: string | undefined
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('window_state') as
      | { value: string }
      | undefined
    if (row?.value) {
      const saved = JSON.parse(row.value)
      if (saved && typeof saved === 'object') {
        windowState = { ...windowState, ...saved }
      }
    }
    const iconRow = db.prepare('SELECT value FROM settings WHERE key = ?').get('app_icon') as
      | { value: string }
      | undefined
    if (iconRow?.value) {
      savedAppIcon = iconRow.value
    }
  } catch (e) {
    console.error('Failed to load window state:', e)
  }

  createWindow(savedAppIcon)

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow(savedAppIcon)
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

let isShuttingDown = false

app.on('before-quit', async (event) => {
  if (isShuttingDown) return

  event.preventDefault()
  isShuttingDown = true

  try {
    await ServiceRegistry.shutdownAll()
  } catch (err) {
    console.error('Error during ServiceRegistry shutdown:', err)
  } finally {
    trackingService.destroy()
    try {
      sqliteDb.close()
    } catch (e) {
      console.error('Error closing sqliteDb:', e)
    }
  }

  app.quit()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
