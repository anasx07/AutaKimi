export type ReleasePlatform = 'desktop' | 'mobile'

export type ReleaseNoteKind = 'feature' | 'improvement' | 'fix'

export interface ReleaseNoteItem {
  kind: ReleaseNoteKind
  title: string
  description: string
}

export interface ReleaseNoteEntry {
  version: string
  date: string
  summary?: string
  shared?: ReleaseNoteItem[]
  desktop?: ReleaseNoteItem[]
  mobile?: ReleaseNoteItem[]
}

export interface PlatformReleaseNotes {
  version: string
  date: string
  summary?: string
  items: ReleaseNoteItem[]
}

export interface WhatsNewResolution {
  shouldShow: boolean
  notes: PlatformReleaseNotes[]
  hasMoreHistory: boolean
  nextSeenVersion: string
}

export interface ResolveWhatsNewOptions {
  platform: ReleasePlatform
  currentVersion: string
  lastSeenVersion?: string | null
  hasExistingUserData?: boolean
  releaseNotes?: readonly ReleaseNoteEntry[]
  maxVersions?: number
}

/**
 * Curated per-release changelog entries ordered newest-first.
 *
 * IMPORTANT RELEASE RULE (see GEMINI.md):
 * Before every release vX.Y.Z, inspect `git log <last-tag>..HEAD` and add a
 * matching `vX.Y.Z` entry here with strictly platform-scoped `desktop`, `mobile`,
 * and `shared` items. If `currentVersion` has no matching entry here, the
 * automatic post-update "What's New" popup intentionally stays silent rather than
 * showing stale notes from an older release.
 */
export const RELEASE_NOTES: readonly ReleaseNoteEntry[] = [
  {
    version: '2.3.1',
    date: '2026-04-04',
    summary: 'Desktop Watch Stage stability and updater refinements.',
    desktop: [
      {
        kind: 'improvement',
        title: 'Balanced Cinema Watch Stage Layout',
        description:
          'Enlarged poster presentation and improved viewport proportions when opening inline Watch Stage.'
      },
      {
        kind: 'fix',
        title: 'Seamless Background Server Probes',
        description:
          'Fixed background server health probes restarting active HLS video playback mid-stream.'
      },
      {
        kind: 'fix',
        title: 'Direct Catalog Browse & Updater Lock Handoff',
        description:
          'Clicking a source opens its catalog directly and Windows installer updates hand off cleanly on restart.'
      }
    ],
    mobile: []
  }
]

function parseSemverTuple(raw: string): [number, number, number] {
  const clean = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('+')[0]
  if (!clean) return [0, 0, 0]
  const parts = clean.split('.').map((part) => {
    const n = Number.parseInt(part, 10)
    return Number.isFinite(n) && n >= 0 ? n : 0
  })
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0]
}

export function normalizeSemver(version: string): string {
  const [major, minor, patch] = parseSemverTuple(version)
  return `${major}.${minor}.${patch}`
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemverTuple(a)
  const pb = parseSemverTuple(b)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

export function getReleaseItemsForPlatform(
  entry: ReleaseNoteEntry,
  platform: ReleasePlatform
): ReleaseNoteItem[] {
  const platformItems = Array.isArray(entry[platform]) ? entry[platform]! : []
  const sharedItems = Array.isArray(entry.shared) ? entry.shared! : []
  return [...platformItems, ...sharedItems]
}

export function getAllReleaseNotesForPlatform(
  platform: ReleasePlatform,
  releaseNotes: readonly ReleaseNoteEntry[] = RELEASE_NOTES
): PlatformReleaseNotes[] {
  return [...releaseNotes]
    .sort((a, b) => compareSemver(b.version, a.version))
    .map((entry) => ({
      version: normalizeSemver(entry.version),
      date: entry.date,
      summary: entry.summary,
      items: getReleaseItemsForPlatform(entry, platform)
    }))
    .filter((entry) => entry.items.length > 0)
}

export function getWhatsNewNotes({
  platform,
  currentVersion,
  lastSeenVersion,
  hasExistingUserData = false,
  releaseNotes = RELEASE_NOTES,
  maxVersions = 3
}: ResolveWhatsNewOptions): WhatsNewResolution {
  const normalizedCurrent = normalizeSemver(currentVersion)
  const trimmedLastSeen = String(lastSeenVersion || '').trim()
  const normalizedLastSeen = trimmedLastSeen ? normalizeSemver(trimmedLastSeen) : null

  if (normalizedCurrent === '0.0.0') {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedLastSeen || normalizedCurrent
    }
  }

  // Never show popup on same version or downgrade, and preserve higher seen version
  if (normalizedLastSeen && compareSemver(normalizedCurrent, normalizedLastSeen) <= 0) {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedLastSeen
    }
  }

  // Fresh install guard: brand-new users with empty data silently record current version
  if (!normalizedLastSeen && !hasExistingUserData) {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedCurrent
    }
  }

  const sortedEntries = [...releaseNotes].sort((a, b) => compareSemver(b.version, a.version))
  const currentEntry = sortedEntries.find(
    (entry) => normalizeSemver(entry.version) === normalizedCurrent
  )

  // Strict guard: if developer released without adding an entry for currentVersion
  // (or currentVersion has 0 items for this platform), never fall back to stale notes.
  if (!currentEntry || getReleaseItemsForPlatform(currentEntry, platform).length === 0) {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedCurrent
    }
  }

  const missedEntries = sortedEntries
    .filter((entry) => {
      const entryVersion = normalizeSemver(entry.version)
      if (compareSemver(entryVersion, normalizedCurrent) > 0) return false
      if (!normalizedLastSeen) {
        // Existing user upgrading from a build before last_seen_version existed:
        // show only the current release rather than dumping all historical versions.
        return entryVersion === normalizedCurrent
      }
      return compareSemver(entryVersion, normalizedLastSeen) > 0
    })
    .map((entry) => ({
      version: normalizeSemver(entry.version),
      date: entry.date,
      summary: entry.summary,
      items: getReleaseItemsForPlatform(entry, platform)
    }))
    .filter((entry) => entry.items.length > 0)

  const limited = missedEntries.slice(0, Math.max(1, maxVersions))
  return {
    shouldShow: limited.length > 0,
    notes: limited,
    hasMoreHistory: missedEntries.length > limited.length,
    nextSeenVersion: normalizedCurrent
  }
}
