import { Extension } from '@common/types'
import { getApi, callIpc } from './base'

export const ExtensionService = {
  /**
   * Resolves the icon path for an extension using the centralized cache protocol.
   */
  getExtensionIcon: (pkg: string): string => {
    // Tauri v3 serves icons through its own `autakimi-cache` URI scheme; WebView2 on
    // Windows exposes custom schemes as http://<scheme>.localhost.
    const isTauri =
      typeof window !== 'undefined' &&
      !!(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
    if (isTauri) {
      return /Windows/i.test(navigator.userAgent)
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
