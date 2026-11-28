import { describe, it, expect } from 'vitest'
import rootPkg from '../package.json'
import {
  RELEASE_NOTES,
  getWhatsNewNotes,
  getAllReleaseNotesForPlatform,
  compareSemver,
  type ReleaseNoteEntry
} from '../packages/sdk/src/config/releaseNotes'

const SAMPLE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '2.5.0',
    date: '2026-12-05',
    desktop: [{ kind: 'feature', title: 'Desktop Feature 2.5', description: 'Desktop only' }],
    mobile: [{ kind: 'feature', title: 'Mobile Feature 2.5', description: 'Mobile only' }],
    shared: [{ kind: 'improvement', title: 'Shared Engine', description: 'Faster sync' }]
  },
  {
    version: '2.4.1',
    date: '2026-12-01',
    desktop: [],
    mobile: [{ kind: 'fix', title: 'Android Hotfix', description: 'Mobile hotfix only' }]
  },
  {
    version: '2.4.0',
    date: '2026-11-28',
    desktop: [{ kind: 'fix', title: 'Desktop Cinema Fix', description: 'No bottom clipping' }],
    mobile: [{ kind: 'feature', title: 'Offline Anime', description: 'Download episodes' }]
  },
  {
    version: '2.3.1',
    date: '2026-04-04',
    desktop: [{ kind: 'improvement', title: 'Desktop 2.3.1', description: 'Desktop baseline' }],
    mobile: []
  }
]

describe('releaseNotes & What’s New resolution', () => {
  it('compares semver correctly including v-prefix and suffixes', () => {
    expect(compareSemver('v2.4.0', '2.3.1')).toBeGreaterThan(0)
    expect(compareSemver('2.4.0-beta.1', '2.4.0')).toBe(0)
    expect(compareSemver('2.3.1', '2.4.0')).toBeLessThan(0)
  })

  it('shows strictly Desktop + shared items on Desktop update and Mobile + shared on Mobile', () => {
    const desktopRes = getWhatsNewNotes({
      platform: 'desktop',
      currentVersion: '2.5.0',
      lastSeenVersion: '2.4.1',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(desktopRes.shouldShow).toBe(true)
    expect(desktopRes.notes).toHaveLength(1)
    expect(desktopRes.notes[0].items.map((i) => i.title)).toEqual([
      'Desktop Feature 2.5',
      'Shared Engine'
    ])

    const mobileRes = getWhatsNewNotes({
      platform: 'mobile',
      currentVersion: '2.5.0',
      lastSeenVersion: '2.4.1',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(mobileRes.shouldShow).toBe(true)
    expect(mobileRes.notes[0].items.map((i) => i.title)).toEqual([
      'Mobile Feature 2.5',
      'Shared Engine'
    ])
  })

  it('never falls back to older release notes if developer forgot to document currentVersion', () => {
    const forgottenDesktop = getWhatsNewNotes({
      platform: 'desktop',
      currentVersion: '2.5.1',
      lastSeenVersion: '2.4.0',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(forgottenDesktop.shouldShow).toBe(false)
    expect(forgottenDesktop.notes).toEqual([])
    expect(forgottenDesktop.nextSeenVersion).toBe('2.5.1')
  })

  it('does not show popup on platform with empty notes for that release (single-platform release)', () => {
    const desktopOnMobileHotfix = getWhatsNewNotes({
      platform: 'desktop',
      currentVersion: '2.4.1',
      lastSeenVersion: '2.4.0',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(desktopOnMobileHotfix.shouldShow).toBe(false)
    expect(desktopOnMobileHotfix.notes).toEqual([])
    expect(desktopOnMobileHotfix.nextSeenVersion).toBe('2.4.1')

    const mobileOnMobileHotfix = getWhatsNewNotes({
      platform: 'mobile',
      currentVersion: '2.4.1',
      lastSeenVersion: '2.4.0',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(mobileOnMobileHotfix.shouldShow).toBe(true)
    expect(mobileOnMobileHotfix.notes[0].items[0].title).toBe('Android Hotfix')
  })

  it('skips popup on fresh install with no existing data and on same/downgraded version', () => {
    const freshInstall = getWhatsNewNotes({
      platform: 'mobile',
      currentVersion: '2.4.0',
      lastSeenVersion: null,
      hasExistingUserData: false,
      releaseNotes: SAMPLE_NOTES
    })
    expect(freshInstall.shouldShow).toBe(false)
    expect(freshInstall.nextSeenVersion).toBe('2.4.0')

    const downgrade = getWhatsNewNotes({
      platform: 'desktop',
      currentVersion: '2.4.0',
      lastSeenVersion: '2.5.0',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(downgrade.shouldShow).toBe(false)
    expect(downgrade.nextSeenVersion).toBe('2.5.0')
  })

  it('shows only currentVersion when upgrading from a pre-tracker build without lastSeenVersion', () => {
    const preTrackerUpgrade = getWhatsNewNotes({
      platform: 'desktop',
      currentVersion: '2.5.0',
      lastSeenVersion: null,
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES
    })
    expect(preTrackerUpgrade.shouldShow).toBe(true)
    expect(preTrackerUpgrade.notes.map((n) => n.version)).toEqual(['2.5.0'])
  })

  it('collects multi-version jumps up to maxVersions and flags hasMoreHistory', () => {
    const jump = getWhatsNewNotes({
      platform: 'mobile',
      currentVersion: '2.5.0',
      lastSeenVersion: '2.3.1',
      hasExistingUserData: true,
      releaseNotes: SAMPLE_NOTES,
      maxVersions: 2
    })
    expect(jump.shouldShow).toBe(true)
    expect(jump.notes.map((n) => n.version)).toEqual(['2.5.0', '2.4.1'])
    expect(jump.hasMoreHistory).toBe(true)

    expect(getAllReleaseNotesForPlatform('desktop', SAMPLE_NOTES).map((n) => n.version)).toEqual([
      '2.5.0',
      '2.4.0',
      '2.3.1'
    ])
  })

  it('documents the current package.json version in RELEASE_NOTES for at least one platform', () => {
    const desktop = getWhatsNewNotes({
      platform: 'desktop',
      currentVersion: rootPkg.version,
      lastSeenVersion: '2.3.1',
      hasExistingUserData: true,
      releaseNotes: RELEASE_NOTES
    })
    const mobile = getWhatsNewNotes({
      platform: 'mobile',
      currentVersion: rootPkg.version,
      lastSeenVersion: '2.3.1',
      hasExistingUserData: true,
      releaseNotes: RELEASE_NOTES
    })
    expect(RELEASE_NOTES.some((e) => e.version === rootPkg.version)).toBe(true)
    expect(desktop.shouldShow || mobile.shouldShow).toBe(true)
  })
})
