import { describe, it, expect } from 'vitest'
import { resolveErrorMascotMood } from '../apps/desktop-tauri/src/renderer/src/shared/ui/ninjaCatMood'

describe('resolveErrorMascotMood', () => {
  it('returns offline for network, timeout, and disconnected errors', () => {
    expect(resolveErrorMascotMood('Cloudflare / Network Error', 'ERR_INTERNET_DISCONNECTED')).toBe(
      'offline'
    )
    expect(resolveErrorMascotMood('Fetch Error', 'Request timed out after 15s')).toBe('offline')
    expect(resolveErrorMascotMood('Connection failed', 'getaddrinfo ENOTFOUND example.com')).toBe(
      'offline'
    )
  })

  it('returns crying for not-found and missing extension errors', () => {
    expect(resolveErrorMascotMood('Fetch Error', 'Extension not found')).toBe('crying')
    expect(resolveErrorMascotMood('HTTP Error', '404 Page Not Found')).toBe('crying')
    expect(resolveErrorMascotMood('Empty', 'No episodes available')).toBe('crying')
  })

  it('returns angry for generic fetch, server, and execution errors', () => {
    expect(resolveErrorMascotMood('Fetch Error', 'Extension execution error: not a function')).toBe(
      'angry'
    )
    expect(resolveErrorMascotMood('HTTP Error', '500 Internal Server Error')).toBe('angry')
    expect(resolveErrorMascotMood()).toBe('angry')
  })
})
