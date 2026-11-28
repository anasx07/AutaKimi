import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_ANNOUNCEMENTS_URL,
  appendDismissedAnnouncementId,
  buildAnnouncementsFetchUrl,
  fetchRemoteAnnouncements,
  isSafeHttpsUrl,
  parseDismissedAnnouncementIds,
  resolvePendingAnnouncement,
  type AnnouncementEntry
} from '../packages/sdk/src/config/announcements'

const BASE_ENTRY: AnnouncementEntry = {
  id: 'ios-launch-2026',
  active: true,
  kind: 'announcement',
  badge: 'iOS Launch',
  title: 'AutaKimi for iOS is now available!',
  body: 'Download the new iOS app with full library and progress sync.',
  imageUrl: 'https://anasx07.github.io/AutaKimi/assets/branding/kofi-cover.png',
  ctaLabel: 'Download iOS',
  ctaUrl: 'https://anasx07.github.io/AutaKimi/',
  platforms: ['desktop', 'mobile'],
  minVersion: '2.0.0',
  expiresAt: '2026-12-31T23:59:59Z'
}

describe('Remote Announcements', () => {
  it('validates HTTPS URLs strictly and rejects unsafe schemes or local hosts', () => {
    expect(isSafeHttpsUrl(DEFAULT_ANNOUNCEMENTS_URL)).toBe(true)
    expect(isSafeHttpsUrl('http://anasx07.github.io/AutaKimi/announcements.json')).toBe(false)
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeHttpsUrl('file:///C:/Windows/win.ini')).toBe(false)
    expect(isSafeHttpsUrl('https://user:pass@example.com/a.json')).toBe(false)
    expect(isSafeHttpsUrl('https://localhost/test.json')).toBe(false)
    expect(isSafeHttpsUrl('https://127.0.0.1/test.json')).toBe(false)
  })

  it('resolves the first eligible active announcement matching platform, window, and version', () => {
    const resolved = resolvePendingAnnouncement({
      announcements: [
        { ...BASE_ENTRY, id: 'inactive', active: false },
        { ...BASE_ENTRY, id: 'desktop-only', platforms: ['desktop'] },
        BASE_ENTRY
      ],
      dismissedIds: [],
      platform: 'mobile',
      currentVersion: '2.4.0',
      now: Date.parse('2026-11-28T12:00:00Z')
    })

    expect(resolved?.id).toBe('ios-launch-2026')
    expect(resolved?.ctaUrl).toBe('https://anasx07.github.io/AutaKimi/')
  })

  it('skips dismissed, expired, future, and out-of-range version announcements', () => {
    const now = Date.parse('2026-11-28T12:00:00Z')
    const resolved = resolvePendingAnnouncement({
      announcements: [
        { ...BASE_ENTRY, id: 'already-seen' },
        { ...BASE_ENTRY, id: 'expired', expiresAt: '2026-11-01T00:00:00Z' },
        { ...BASE_ENTRY, id: 'future', startsAt: '2026-12-01T00:00:00Z' },
        { ...BASE_ENTRY, id: 'too-new', minVersion: '3.0.0' },
        { ...BASE_ENTRY, id: 'too-old', maxVersion: '2.3.0' }
      ],
      dismissedIds: ['already-seen'],
      platform: 'desktop',
      currentVersion: '2.4.0',
      now
    })

    expect(resolved).toBeNull()
  })

  it('strips unsafe image/CTA URLs while allowing allowlisted internal actions', () => {
    const resolved = resolvePendingAnnouncement({
      announcements: [
        {
          id: 'new-icons',
          active: true,
          kind: 'feature',
          title: 'New Shinobi Neko Icons',
          body: 'Switch between 8 icon variants in Settings.',
          imageUrl: 'http://insecure.example.com/banner.png',
          ctaUrl: 'javascript:alert(1)',
          ctaAction: 'settings',
          ctaLabel: 'Open Settings'
        }
      ],
      dismissedIds: [],
      platform: 'desktop',
      currentVersion: '2.4.0'
    })

    expect(resolved).not.toBeNull()
    expect(resolved?.imageUrl).toBeUndefined()
    expect(resolved?.ctaUrl).toBeUndefined()
    expect(resolved?.ctaAction).toBe('settings')
    expect(resolved?.ctaLabel).toBe('Open Settings')
  })

  it('parses and appends dismissed announcement IDs without duplicates', () => {
    expect(parseDismissedAnnouncementIds(null)).toEqual([])
    expect(parseDismissedAnnouncementIds('not-json')).toEqual([])

    let raw = appendDismissedAnnouncementId(null, 'a-1')
    raw = appendDismissedAnnouncementId(raw, 'a-2')
    raw = appendDismissedAnnouncementId(raw, 'a-1')
    expect(parseDismissedAnnouncementIds(raw)).toEqual(['a-1', 'a-2'])
  })

  it('handles remote fetch cleanly and rejects non-OK or malformed responses', async () => {
    expect(buildAnnouncementsFetchUrl('http://bad.com/a.json')).toBeNull()
    expect(buildAnnouncementsFetchUrl()).toContain(DEFAULT_ANNOUNCEMENTS_URL)

    const okList = await fetchRemoteAnnouncements(DEFAULT_ANNOUNCEMENTS_URL, 2000, (async () => ({
      ok: true,
      json: async () => [BASE_ENTRY]
    })) as unknown as typeof fetch)
    expect(okList).toHaveLength(1)

    const failedList = await fetchRemoteAnnouncements(DEFAULT_ANNOUNCEMENTS_URL, 2000, (async () => ({
      ok: false
    })) as unknown as typeof fetch)
    expect(failedList).toEqual([])
  })

  it('ships valid JSON array in github-page/public/announcements.json', () => {
    const feedPath = path.resolve(process.cwd(), 'github-page/public/announcements.json')
    const raw = fs.readFileSync(feedPath, 'utf8')
    const parsed = JSON.parse(raw)
    expect(Array.isArray(parsed)).toBe(true)
  })
})
