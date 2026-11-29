export interface RawQualityLevelInput {
  index: number
  width?: number | null
  height?: number | null
  bitrate?: number | null
  name?: string | null
}

export interface NormalizedQualityLevel {
  index: number
  width: number
  height: number
  bitrate?: number
  label: string
}

/**
 * Deduplicate and sort stream quality levels descending by resolution (height)
 * then bitrate, keeping distinct bitrate-only variants when height is omitted (0).
 */
export function normalizeQualityLevels(
  rawLevels: RawQualityLevelInput[] | null | undefined
): NormalizedQualityLevel[] {
  if (!Array.isArray(rawLevels) || rawLevels.length === 0) return []

  const deduped = new Map<string, NormalizedQualityLevel>()
  for (const raw of rawLevels) {
    const height = typeof raw.height === 'number' && raw.height > 0 ? Math.round(raw.height) : 0
    const width = typeof raw.width === 'number' && raw.width > 0 ? Math.round(raw.width) : 0
    const bitrate =
      typeof raw.bitrate === 'number' && raw.bitrate > 0 ? Math.round(raw.bitrate) : undefined
    const trimmedName = typeof raw.name === 'string' ? raw.name.trim() : ''
    const label =
      height > 0
        ? `${height}p`
        : trimmedName
          ? trimmedName
          : bitrate
            ? `${Math.round(bitrate / 1000)}k`
            : `Level ${raw.index + 1}`

    const key = height > 0 ? `h:${height}` : `z:${label}`
    const candidate: NormalizedQualityLevel = {
      index: raw.index,
      width,
      height,
      bitrate,
      label
    }

    const existing = deduped.get(key)
    if (
      !existing ||
      (candidate.bitrate ?? 0) > (existing.bitrate ?? 0) ||
      ((candidate.bitrate ?? 0) === (existing.bitrate ?? 0) && candidate.width > existing.width)
    ) {
      deduped.set(key, candidate)
    }
  }

  return Array.from(deduped.values()).sort((a, b) => {
    if (b.height !== a.height) return b.height - a.height
    return (b.bitrate ?? 0) - (a.bitrate ?? 0)
  })
}

export function matchSavedQualityLevel(
  levels: NormalizedQualityLevel[],
  savedQuality: string | null | undefined
): NormalizedQualityLevel | null {
  if (!savedQuality || savedQuality.toLowerCase() === 'auto' || levels.length === 0) {
    return null
  }
  const normalizedTarget = savedQuality.trim().toLowerCase()
  const parsedHeight = Number.parseInt(normalizedTarget, 10)
  return (
    levels.find(
      (q) =>
        q.label.toLowerCase() === normalizedTarget ||
        (Number.isFinite(parsedHeight) && parsedHeight > 0 && q.height === parsedHeight)
    ) || null
  )
}

/**
 * Compute an exact `{ width, height }` cap from discovered stream tracks so
 * ultrawide/tall aspect ratios (e.g. 21:9 2560x1080 or 4:3) are never excluded
 * by hardcoded 16:9 width bounds.
 */
export function resolveTrackMaxResolution(
  levels: NormalizedQualityLevel[],
  preferredHeight: number | null
): { width: number; height: number } | null {
  if (!preferredHeight || preferredHeight <= 0 || levels.length === 0) return null
  const exact = levels.find((l) => l.height === preferredHeight)
  const fallback =
    exact ||
    levels.find((l) => l.height > 0 && l.height <= preferredHeight) ||
    levels[levels.length - 1]
  if (!fallback || fallback.height <= 0) return null
  return {
    width: fallback.width > 0 ? fallback.width : Math.round((fallback.height * 32) / 9),
    height: fallback.height
  }
}

export interface BufferedTimeRangesLike {
  length: number
  start: (index: number) => number
  end: (index: number) => number
}

/**
 * Returns the buffered percentage [0..100] up to the end of the contiguous
 * buffered range containing `currentTime`, ignoring disjoint future ranges.
 */
export function computeContiguousBufferedPercent(
  buffered: BufferedTimeRangesLike | null | undefined,
  currentTime: number,
  duration: number
): number {
  if (!buffered || buffered.length === 0 || !Number.isFinite(duration) || duration <= 0) {
    return 0
  }
  const safeTime = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0
  for (let i = 0; i < buffered.length; i++) {
    const start = buffered.start(i)
    const end = buffered.end(i)
    if (start <= safeTime + 0.25 && end >= safeTime) {
      return Math.max(0, Math.min(100, (end / duration) * 100))
    }
  }
  return Math.max(0, Math.min(100, (safeTime / duration) * 100))
}
