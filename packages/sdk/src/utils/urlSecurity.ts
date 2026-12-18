const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

/**
 * Pure-JS SSRF guard for private, loopback, link-local, and local DNS hostnames.
 * Works identically across Desktop (Node/Electron) and Mobile (React Native).
 */
export function isPrivateOrLoopbackHost(hostname: string): boolean {
  if (!hostname) return true
  const lc = hostname.trim().replace(/^\[|\]$/g, '').toLowerCase()
  if (!lc) return true

  if (lc === 'localhost' || lc === 'ip6-localhost' || lc === 'ip6-loopback') return true

  const ipv4Match = lc.match(IPV4_REGEX)
  if (ipv4Match) {
    const parts = [
      Number(ipv4Match[1]),
      Number(ipv4Match[2]),
      Number(ipv4Match[3]),
      Number(ipv4Match[4])
    ]
    if (parts.some((p) => Number.isNaN(p) || p > 255)) return true
    if (parts[0] === 0) return true
    if (parts[0] === 10) return true
    if (parts[0] === 127) return true
    if (parts[0] === 169 && parts[1] === 254) return true
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 168) return true
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true
    if (parts[0] === 255) return true
    return false
  }

  // IPv6 literal checks
  if (lc.includes(':')) {
    if (lc === '::' || lc === '::1') return true
    if (lc.length >= 2 && lc[0] === 'f' && (lc[1] === 'c' || lc[1] === 'd')) return true
    if (lc.length >= 4) {
      const prefix4 = lc.slice(0, 4)
      if (prefix4 >= 'fe80' && prefix4 <= 'febf') return true
    }
    if (lc.startsWith('::ffff:')) {
      return isPrivateOrLoopbackHost(lc.slice(7))
    }
    return false
  }

  if (
    lc.endsWith('.local') ||
    lc.endsWith('.internal') ||
    lc.endsWith('.lan') ||
    lc.endsWith('.localhost') ||
    lc.endsWith('.nip.io') ||
    lc.endsWith('.sslip.io') ||
    lc.endsWith('.localtest.me')
  ) {
    return true
  }
  return false
}
