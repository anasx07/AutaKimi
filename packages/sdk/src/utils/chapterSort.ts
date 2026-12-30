export type SequenceSortOrder = 'asc' | 'desc'

export interface SequenceLike {
  number?: unknown
  title?: unknown
}

/**
 * Extracts a numeric chapter/episode number from raw number or string labels
 * (e.g. 12, "12.5", "Chapter 10", "Episode 4"). Returns 0 if no number is found.
 */
export function extractSequenceNumber(numberVal: unknown, titleVal?: unknown): number {
  if (typeof numberVal === 'number') {
    return Number.isFinite(numberVal) ? numberVal : 0
  }
  const rawStr = String(numberVal ?? '').trim()
  if (rawStr) {
    const direct = Number(rawStr)
    if (Number.isFinite(direct)) return direct
    const match = rawStr.match(/-?\d+(?:\.\d+)?/)
    if (match) {
      const parsed = Number.parseFloat(match[0])
      if (Number.isFinite(parsed)) return parsed
    }
  }
  if (titleVal !== undefined && titleVal !== null) {
    const titleStr = String(titleVal)
    const match = titleStr.match(/-?\d+(?:\.\d+)?/)
    if (match) {
      const parsed = Number.parseFloat(match[0])
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return 0
}

/**
 * Formats a chapter/episode number for display, properly supporting 0 (Prologue)
 * and decimal chapters (e.g. 0.5, 4.5, 12.1) without floating-point noise.
 */
export function formatSequenceNumber(numberVal: unknown, titleVal?: unknown): string {
  const hasExplicit =
    numberVal !== undefined && numberVal !== null && String(numberVal).trim() !== ''
  const parsedExplicit = hasExplicit ? Number(numberVal) : NaN
  const num =
    Number.isFinite(parsedExplicit) && parsedExplicit >= 0
      ? parsedExplicit
      : extractSequenceNumber(undefined, titleVal)
  return String(Number(num.toFixed(2)))
}

/**
 * Returns a new array of chapters/episodes sorted numerically in ascending ('asc', 1 -> N)
 * or descending ('desc', N -> 1) order without mutating the input.
 */
export function sortSequencesByNumber<T extends SequenceLike>(
  items: readonly T[],
  order: SequenceSortOrder = 'asc'
): T[] {
  if (!Array.isArray(items) || items.length === 0) return []
  return [...items].sort((a, b) => {
    const numA = extractSequenceNumber(a?.number, a?.title)
    const numB = extractSequenceNumber(b?.number, b?.title)
    return order === 'desc' ? numB - numA : numA - numB
  })
}
