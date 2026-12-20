export type NinjaCatMood = 'angry' | 'crying' | 'offline' | 'sleeping' | 'searching' | 'happy'

/**
 * Automatically picks the most expressive Ninja Cat mood for any error title/message:
 * - offline / DNS / timeout / network errors -> 'offline' (sleeping with crossed Wi-Fi)
 * - 404 / not found / missing extension -> 'crying' (teary-eyed)
 * - Cloudflare / 403 / 500 / crash / generic fetch error -> 'angry' (furrowed ninja brows + 💢)
 */
export function resolveErrorMascotMood(title?: string, message?: string): NinjaCatMood {
  const haystack = `${title ?? ''} ${message ?? ''}`.toLowerCase()

  if (
    haystack.includes('offline') ||
    haystack.includes('internet') ||
    haystack.includes('disconnected') ||
    haystack.includes('econnrefused') ||
    haystack.includes('enotfound') ||
    haystack.includes('dns') ||
    haystack.includes('timed out') ||
    haystack.includes('timeout') ||
    haystack.includes('network error')
  ) {
    return 'offline'
  }

  if (
    haystack.includes('not found') ||
    haystack.includes('404') ||
    haystack.includes('no episodes') ||
    haystack.includes('no chapters') ||
    haystack.includes('no results') ||
    haystack.includes('missing')
  ) {
    return 'crying'
  }

  return 'angry'
}
