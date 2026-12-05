import { BrowserWindow, shell, session } from 'electron'
import { join } from 'path'
import { IpcChannel } from '../types/ipc'
import { registerHandler, wrapIpc, isSafeExternalUrl } from './utils'
import { cloudflareService } from '../services/cloudflare.service'
import { resolveDesktopAppIconPath } from '../utils/appIcon'

export function registerWindowHandlers() {
  registerHandler(
    IpcChannel.WINDOW_MINIMIZE,
    wrapIpc(async (event) => {
      BrowserWindow.fromWebContents(event.sender)?.minimize()
    })
  )

  registerHandler(
    IpcChannel.WINDOW_MAXIMIZE,
    wrapIpc(async (event) => {
      BrowserWindow.fromWebContents(event.sender)?.maximize()
    })
  )

  registerHandler(
    IpcChannel.WINDOW_RESTORE,
    wrapIpc(async (event) => {
      BrowserWindow.fromWebContents(event.sender)?.unmaximize()
    })
  )

  registerHandler(
    IpcChannel.WINDOW_CLOSE,
    wrapIpc(async (event) => {
      BrowserWindow.fromWebContents(event.sender)?.close()
    })
  )

  registerHandler(
    IpcChannel.WINDOW_IS_MAXIMIZED,
    wrapIpc(async (event) => {
      return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
    })
  )

  registerHandler(
    IpcChannel.WINDOW_SET_FULLSCREEN,
    wrapIpc(async (event, flag: boolean) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (win) {
        win.setFullScreen(Boolean(flag))
      }
    })
  )

  registerHandler(
    IpcChannel.WINDOW_IS_FULLSCREEN,
    wrapIpc(async (event) => {
      return BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false
    })
  )

  registerHandler(
    IpcChannel.WINDOW_UPDATE_OVERLAY,
    wrapIpc(async (event, options: { color: string; symbolColor: string }) => {
      if (!options || typeof options !== 'object') throw new Error('Invalid options')
      if (typeof options.color !== 'string' || typeof options.symbolColor !== 'string') {
        throw new Error('Invalid color or symbolColor')
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      if (win && process.platform === 'win32') {
        win.setTitleBarOverlay(options)
      }
    })
  )

  registerHandler(
    IpcChannel.WINDOW_SET_ICON,
    wrapIpc(async (event, iconId: string) => {
      if (typeof iconId !== 'string') throw new Error('Invalid icon ID')
      const win = BrowserWindow.fromWebContents(event.sender)
      if (win) {
        const iconPath = resolveDesktopAppIconPath(iconId)
        win.setIcon(iconPath)
      }
      return true
    })
  )

  registerHandler(
    IpcChannel.OPEN_EXTERNAL,
    wrapIpc(async (_, url: string) => {
      if (typeof url !== 'string' || !isSafeExternalUrl(url))
        throw new Error('Invalid URL: only http/https is allowed')
      await shell.openExternal(url)
    })
  )

  registerHandler(
    IpcChannel.OPEN_INTERNAL_BROWSER,
    wrapIpc(async (_, url: string) => {
      if (typeof url !== 'string' || !isSafeExternalUrl(url)) throw new Error('Invalid URL')

      const allowedHost = new URL(url).hostname

      const win = new BrowserWindow({
        width: 1024,
        height: 768,
        title: 'Web View',
        webPreferences: {
          preload: join(__dirname, '../preload/cf-stealth-preload.js'),
          nodeIntegration: false,
          contextIsolation: true,
          session: session.fromPartition('persist:cloudflare')
        }
      })

      // Block navigations that leave the original host (prevents phishing redirects)
      win.webContents.on('will-navigate', (event, navUrl) => {
        if (!isSafeExternalUrl(navUrl)) {
          event.preventDefault()
          return
        }
        if (new URL(navUrl).hostname !== allowedHost) {
          event.preventDefault()
          shell
            .openExternal(navUrl)
            .catch((e) => console.error('[Window] Failed to open external URL:', e))
        }
      })

      // Block new windows entirely — open them externally only if safe http/https URL
      win.webContents.setWindowOpenHandler(({ url: newUrl }) => {
        if (isSafeExternalUrl(newUrl)) {
          shell
            .openExternal(newUrl)
            .catch((e) => console.error('[Window] Failed to open external URL:', e))
        }
        return { action: 'deny' }
      })

      win.loadURL(url)
    })
  )

  registerHandler(
    IpcChannel.CF_BYPASS,
    wrapIpc(async (_, url: string, silent: boolean = false) => {
      if (typeof url !== 'string' || !isSafeExternalUrl(url)) throw new Error('Invalid URL')
      if (typeof silent !== 'boolean') throw new Error('Invalid silent flag')
      // For backward compat: just fetch HTML to trigger bypass, return success boolean
      const html = await cloudflareService.fetchHtmlViaBrowser(url, silent)
      return html !== null
    })
  )

  registerHandler(
    IpcChannel.CF_FETCH_HTML,
    wrapIpc(async (_, url: string, silent: boolean = false) => {
      if (typeof url !== 'string' || !isSafeExternalUrl(url)) throw new Error('Invalid URL')
      if (typeof silent !== 'boolean') throw new Error('Invalid silent flag')
      return cloudflareService.fetchHtmlViaBrowser(url, silent)
    })
  )
}
