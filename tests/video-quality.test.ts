import { describe, it, expect } from 'vitest'
import {
  normalizeQualityLevels,
  matchSavedQualityLevel,
  resolveTrackMaxResolution
} from '../packages/sdk/src/utils/videoQuality'

describe('videoQuality helpers', () => {
  it('deduplicates same-height streams keeping highest bitrate and sorts descending', () => {
    const levels = normalizeQualityLevels([
      { index: 0, width: 854, height: 480, bitrate: 900_000 },
      { index: 1, width: 1280, height: 720, bitrate: 1_500_000 },
      { index: 2, width: 1280, height: 720, bitrate: 2_600_000 },
      { index: 3, width: 1920, height: 1080, bitrate: 5_000_000 }
    ])

    expect(levels.map((l) => l.label)).toEqual(['1080p', '720p', '480p'])
    expect(levels[1].index).toBe(2)
    expect(levels[1].bitrate).toBe(2_600_000)
  })

  it('preserves distinct bitrate variants when HLS levels omit height', () => {
    const levels = normalizeQualityLevels([
      { index: 0, width: 0, height: 0, bitrate: 600_000 },
      { index: 1, width: 0, height: 0, bitrate: 1_400_000 },
      { index: 2, width: 0, height: 0, bitrate: 2_800_000 }
    ])

    expect(levels).toHaveLength(3)
    expect(levels.map((l) => l.label)).toEqual(['2800k', '1400k', '600k'])
  })

  it('matches saved preference by label or numeric height', () => {
    const levels = normalizeQualityLevels([
      { index: 0, width: 1280, height: 720, bitrate: 2_000_000 },
      { index: 1, width: 1920, height: 1080, bitrate: 4_500_000 }
    ])

    expect(matchSavedQualityLevel(levels, '720p')?.index).toBe(0)
    expect(matchSavedQualityLevel(levels, '1080')?.index).toBe(1)
    expect(matchSavedQualityLevel(levels, 'auto')).toBeNull()
  })

  it('resolves track maxResolution preserving ultrawide widths', () => {
    const levels = normalizeQualityLevels([
      { index: 0, width: 2560, height: 1080, bitrate: 5_000_000 },
      { index: 1, width: 1680, height: 720, bitrate: 2_400_000 }
    ])

    expect(resolveTrackMaxResolution(levels, 1080)).toEqual({ width: 2560, height: 1080 })
    expect(resolveTrackMaxResolution(levels, 720)).toEqual({ width: 1680, height: 720 })
    expect(resolveTrackMaxResolution(levels, null)).toBeNull()
  })
})
