import { compareSemver, type ReleasePlatform } from './releaseNotes'

import { isPrivateIpOrHost } from '../services/repository.service'

export type AnnouncementKind = 'announcement' | 'feature' | 'alert'
export type AnnouncementActionRoute = 'settings' | 'about' | 'extensions' | 'repositories'

export interface AnnouncementEntry {
  id: string
  active: boolean
  kind?: AnnouncementKind
  badge?: string
  title: string
  body: string
  imageUrl?: string
  ctaLabel?: string
  ctaUrl?: string
  ctaAction?: AnnouncementActionRoute
  platforms?: ReleasePlatform[]
  minVersion?: string
  maxVersion?: string
  startsAt?: string
  expiresAt?: string
}

export interface ResolvedAnnouncement {
  id: string
  kind: AnnouncementKind
  badge: string
  title: string
  body: string
  imageUrl?: string
  ctaLabel?: string
  ctaUrl?: string
  ctaAction?: AnnouncementActionRoute
}

export const DEFAULT_ANNOUNCEMENTS_URL =
  'https://anasx07.github.io/AutaKimi/announcements.json'

export const DISMISSED_ANNOUNCEMENTS_SETTING_KEY = 'dismissed_announcements'

const ALLOWED_ACTIONS = new Set<AnnouncementActionRoute>([
  'settings',
  'about',
  'extensions',
  'repositories'
])

const ALLOWED_KINDS = new Set<AnnouncementKind>(['announcement', 'feature', 'alert'])

export function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 2048) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.toLowerCase()
    if (!host || isPrivateIpOrHost(host)) {
      return false
    }
    return true
  } catch {
    return false
  }
}

export function parseDismissedAnnouncementIds(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
  } catch {
    return []
  }
}

export function appendDismissedAnnouncementId(
  raw: string | null | undefined,
  id: string,
  maxStored = 100
): string {
  const cleanId = id.trim()
  if (!cleanId) return raw || '[]'
  const existing = parseDismissedAnnouncementIds(raw)
  const deduped = [cleanId, ...existing.filter((item) => item !== cleanId)].slice(0, maxStored)
  return JSON.stringify(deduped)
}

function isValidIsoTimestampMatch(
  startsAt: string | undefined,
  expiresAt: string | undefined,
  nowMs: number
): boolean {
  if (startsAt) {
    const startMs = Date.parse(startsAt)
    if (Number.isNaN(startMs) || nowMs < startMs) return false
  }
  if (expiresAt) {
    const endMs = Date.parse(expiresAt)
    if (Number.isNaN(endMs) || nowMs > endMs) return false
  }
  return true
}

export interface ResolveAnnouncementOptions {
  announcements: readonly unknown[]
  dismissedIds?: readonly string[]
  platform: ReleasePlatform
  currentVersion: string
  now?: Date | number
}

export function resolvePendingAnnouncement({
  announcements,
  dismissedIds = [],
  platform,
  currentVersion,
  now = Date.now()
}: ResolveAnnouncementOptions): ResolvedAnnouncement | null {
  if (!Array.isArray(announcements) || announcements.length === 0) return null

  const nowMs = typeof now === 'number' ? now : now.getTime()
  const dismissedSet = new Set(dismissedIds)

  for (const raw of announcements) {
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as Partial<AnnouncementEntry>

    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    const title = typeof entry.title === 'string' ? entry.title.trim() : ''
    const body = typeof entry.body === 'string' ? entry.body.trim() : ''

    if (!id || !title || !body || entry.active !== true) continue
    if (dismissedSet.has(id)) continue

    if (Array.isArray(entry.platforms) && entry.platforms.length > 0) {
      if (!entry.platforms.includes(platform)) continue
    }

    if (!isValidIsoTimestampMatch(entry.startsAt, entry.expiresAt, nowMs)) continue

    if (entry.minVersion && compareSemver(currentVersion, entry.minVersion) < 0) continue
    if (entry.maxVersion && compareSemver(currentVersion, entry.maxVersion) > 0) continue

    const kind: AnnouncementKind =
      entry.kind && ALLOWED_KINDS.has(entry.kind) ? entry.kind : 'announcement'
    const defaultBadge =
      kind === 'alert' ? 'Notice' : kind === 'feature' ? 'Highlight' : 'Announcement'
    const badge =
      typeof entry.badge === 'string' && entry.badge.trim() ? entry.badge.trim() : defaultBadge

    const safeImageUrl = isSafeHttpsUrl(entry.imageUrl) ? entry.imageUrl.trim() : undefined
    const safeCtaUrl = isSafeHttpsUrl(entry.ctaUrl) ? entry.ctaUrl.trim() : undefined
    const safeCtaAction =
      entry.ctaAction && ALLOWED_ACTIONS.has(entry.ctaAction) ? entry.ctaAction : undefined
    const ctaLabel =
      typeof entry.ctaLabel === 'string' && entry.ctaLabel.trim()
        ? entry.ctaLabel.trim()
        : safeCtaUrl || safeCtaAction
          ? 'Learn More'
          : undefined

    return {
      id,
      kind,
      badge,
      title,
      body,
      ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
      ...(ctaLabel && (safeCtaUrl || safeCtaAction) ? { ctaLabel } : {}),
      ...(safeCtaUrl ? { ctaUrl: safeCtaUrl } : {}),
      ...(safeCtaAction && !safeCtaUrl ? { ctaAction: safeCtaAction } : {})
    }
  }

  return null
}

export function buildAnnouncementsFetchUrl(
  url: string = DEFAULT_ANNOUNCEMENTS_URL
): string | null {
  if (!isSafeHttpsUrl(url)) return null
  const cacheBucket = Math.floor(Date.now() / 300_000)
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}_t=${cacheBucket}`
}

export async function fetchRemoteAnnouncements(
  url: string = DEFAULT_ANNOUNCEMENTS_URL,
  timeoutMs = 5000,
  fetchFn: typeof fetch = globalThis.fetch
): Promise<unknown[]> {
  const targetUrl = buildAnnouncementsFetchUrl(url)
  if (!targetUrl || typeof fetchFn !== 'function') return []

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer =
    controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null

  try {
    const res = await fetchFn(targetUrl, {
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {})
    })
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch {
    return []
  } finally {
    if (timer) clearTimeout(timer)
  }
}
