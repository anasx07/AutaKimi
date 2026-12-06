import { Result } from '../types/result'
export type { Result }

/**
 * Interface for platform-specific bypass handling (Electron, WebView, etc.)
 */
export interface IBypassProvider {
  /**
   * Triggers a user-solved bypass flow (e.g. opens a hidden browser window).
   * Should return the valid User-Agent and Cookies after successful solving.
   */
  resolveChallenge(url: string, silent?: boolean): Promise<Result<{ userAgent: string; cookies: string }>>
  
  /**
   * Retrieves currently stored cookies/UA for a domain without triggering UI.
   */
  getCredentials(url: string): Promise<{ userAgent: string; cookies: string }>

  /**
   * Reports that a domain was successfully used for a fetch.
   */
  reportPulse(url: string): void
}

/**
 * Shared Network Utilities for both Main and Renderer processes.
 */
export class NetworkClient {
  private provider: IBypassProvider | null = null

  constructor(provider?: IBypassProvider) {
    if (provider) this.provider = provider
  }

  /**
   * Helper to merge existing headers safely regardless of whether they are a Headers instance,
   * an array of pairs, or a plain Record object.
   */
  static mergeHeaders(
    existingHeaders: HeadersInit | undefined,
    additional: Record<string, string>
  ): Record<string, string> {
    const merged: Record<string, string> = {}
    if (existingHeaders) {
      if (typeof Headers !== 'undefined' && existingHeaders instanceof Headers) {
        existingHeaders.forEach((val, key) => {
          merged[key] = val
        })
      } else if (Array.isArray(existingHeaders)) {
        for (const [key, val] of existingHeaders) {
          merged[key] = val
        }
      } else if (typeof existingHeaders === 'object') {
        Object.assign(merged, existingHeaders)
      }
    }
    for (const [key, val] of Object.entries(additional)) {
      const lowerKey = key.toLowerCase()
      for (const existingKey of Object.keys(merged)) {
        if (existingKey.toLowerCase() === lowerKey) {
          delete merged[existingKey]
        }
      }
      merged[key] = val
    }
    return merged
  }

  setProvider(provider: IBypassProvider) {
    this.provider = provider
  }

  /**
   * High-level fetch that automatically detects Cloudflare challenges
   * and requests a bypass from the platform if needed.
   * Now includes built-in retry logic.
   */
  async fetch(
    url: string,
    options: {
      attempts?: number
      delay?: number
      fetchFn?: any
      silent?: boolean
    } & RequestInit = {}
  ): Promise<Result<Response>> {
    // Local File System Interceptor: route file:// and absolute paths through
    // a Node-only helper module. The dynamic import is statically analysable
    // by Vite/Rollup, so non-Node bundles (renderer, React Native) tree-shake
    // the implementation entirely. The module itself uses only static imports
    // of Node built-ins — no `new Function`, no `eval`, no `vm`.
    const isNode = typeof process !== 'undefined' && !!process.versions?.node
    if (isNode && (url.startsWith('autakimi-local://') || (!url.startsWith('http://') && !url.startsWith('https://')))) {
      // The import argument is intentionally a static string.
      // The `isNode` guard above ensures this code path only runs in the main process where the
      // module is always resolvable.
      const { tryReadLocalFileSafe } = await import('./localFileInterceptor')
      const localResult = tryReadLocalFileSafe(url)
      if (localResult) {
        if (localResult.ok) {
          return { ok: true, value: localResult.value }
        }
        return { ok: false, error: localResult.error, status: localResult.status }
      }
      if (url.startsWith('autakimi-local://')) {
        return { ok: false, error: 'Local file not found on disk', status: 404 }
      }
    }

    const { attempts = 1, delay = 1000, fetchFn = fetch, ...init } = options

    return NetworkClient.executeWithRetry(
      async () => {
        try {
          // 1. Get existing credentials if provider is available
          if (this.provider) {
            const { userAgent, cookies } = await this.provider.getCredentials(url)
            const credHeaders: Record<string, string> = {}
            if (userAgent) credHeaders['User-Agent'] = userAgent
            if (cookies) credHeaders['Cookie'] = cookies
            if (Object.keys(credHeaders).length > 0) {
              init.headers = NetworkClient.mergeHeaders(init.headers, credHeaders)
            }
          }

          // 2. Perform initial request
          let response = await fetchFn(url, init)

          // 3. Detect Cloudflare challenge (403 Forbidden or specific headers)
          if (response.status === 403 || response.status === 503) {
            const text = await response.clone().text()
            if (
              text.includes('cloudflare') ||
              text.includes('Challenge_eb') ||
              text.includes('cf-browser-verification')
            ) {
              console.warn(`[NetworkClient] Cloudflare detected for ${url}. Requesting bypass...`)

              if (this.provider) {
                const bypassRes = await this.provider.resolveChallenge(url, options.silent)
                if (bypassRes.ok) {
                  // Update headers for retry (this specific attempt's retry)
                  init.headers = NetworkClient.mergeHeaders(init.headers, {
                    'User-Agent': bypassRes.value.userAgent,
                    'Cookie': bypassRes.value.cookies
                  })
                  response = await fetchFn(url, init)
                } else {
                  return {
                    ok: false,
                    error: 'Cloudflare bypass failed or was cancelled',
                    status: response.status
                  }
                }
              }
            }
          }

          // 4. Report pulse on success if we have a provider
          if (response.ok && this.provider) {
            this.provider.reportPulse(url)
          }

          return { ok: true, value: response }
        } catch (err: any) {
          return { ok: false, error: err.message || String(err) }
        }
      },
      (res: Result<Response>) => {
        // Never retry client error statuses (404, 401, 403, etc.)
        if (!res.ok) {
          if (res.status === 404 || res.status === 401 || res.status === 403) {
            return false
          }
          if (typeof res.status === 'number' && res.status >= 400 && res.status < 500 && res.status !== 429) {
            return false
          }
          const errStr = (res.error || '').toLowerCase()
          if (
            errStr.includes('404') ||
            errStr.includes('401') ||
            errStr.includes('403') ||
            errStr.includes('not found') ||
            errStr.includes('unauthorized') ||
            errStr.includes('forbidden') ||
            errStr.includes('access denied')
          ) {
            return false
          }
          return true
        }

        const response = res.value
        return !response.ok && (response.status >= 500 || response.status === 429)
      },
      attempts,
      delay
    )
  }

  /**
   * Static helper for retrying logic
   */
  static async executeWithRetry<T>(
    fn: () => Promise<T>,
    shouldRetry: (res: T) => boolean,
    attempts = 3,
    delay = 1000
  ): Promise<T> {
    let lastResult: T
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        lastResult = await fn()
        if (!shouldRetry(lastResult)) return lastResult
      } catch (error: any) {
        if (attempt === attempts) throw error
        lastResult = { ok: false, error: error.message } as any
      }

      if (attempt < attempts) {
        const wait = delay * Math.pow(2, attempt - 1)
        await new Promise((resolve) => setTimeout(resolve, wait))
      }
    }
    return lastResult!
  }
}

export const networkClient = new NetworkClient()

/**
 * @deprecated Use `networkClient.fetch()` instead.
 */
export const NetworkService = {
  executeWithRetry: NetworkClient.executeWithRetry,
  fetchWithRetry: async (
    url: string,
    init?: any,
    attempts = 3,
    delay = 1000,
    fetchFn: any = fetch
  ): Promise<any> => {
    const res = await networkClient.fetch(url, { ...init, attempts, delay, fetchFn })
    if (res.ok) return res.value
    // Legacy return was just the response object, even if it failed
    // (the caller would check res.ok). If it threw a network error, we should re-throw.
    throw new Error(res.error)
  }
}
