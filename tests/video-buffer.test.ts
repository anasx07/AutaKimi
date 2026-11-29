import { describe, it, expect } from 'vitest'
import {
  computeContiguousBufferedPercent,
  type BufferedTimeRangesLike
} from '../packages/sdk/src/utils/videoQuality'

function makeRanges(pairs: Array<[number, number]>): BufferedTimeRangesLike {
  return {
    length: pairs.length,
    start: (i) => pairs[i][0],
    end: (i) => pairs[i][1]
  }
}

describe('computeContiguousBufferedPercent', () => {
  it('uses the contiguous range containing currentTime and ignores disjoint later ranges', () => {
    const ranges = makeRanges([
      [0, 120], // current contiguous buffer ends at 120s
      [900, 1000] // disjoint range from an earlier seek or tail metadata
    ])
    expect(computeContiguousBufferedPercent(ranges, 100, 1000)).toBe(12)
  })

  it('falls back to currentTime percent when playback position is inside an unbuffered gap', () => {
    const ranges = makeRanges([
      [0, 50],
      [300, 350]
    ])
    expect(computeContiguousBufferedPercent(ranges, 150, 1000)).toBe(15)
  })

  it('handles zero duration, empty ranges, and clamps within 0..100', () => {
    expect(computeContiguousBufferedPercent(makeRanges([]), 10, 100)).toBe(0)
    expect(computeContiguousBufferedPercent(makeRanges([[0, 50]]), 10, 0)).toBe(0)
    expect(computeContiguousBufferedPercent(makeRanges([[0, 1200]]), 50, 1000)).toBe(100)
  })
})
