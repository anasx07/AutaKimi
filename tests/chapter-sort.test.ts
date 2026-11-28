import { describe, it, expect } from 'vitest'
import { extractSequenceNumber, sortSequencesByNumber } from '../packages/sdk/src/utils/chapterSort'

describe('Chapter & Episode Sequence Sorting', () => {
  it('extracts numeric values from numbers, decimals, and string labels', () => {
    expect(extractSequenceNumber(1)).toBe(1)
    expect(extractSequenceNumber('12.5')).toBe(12.5)
    expect(extractSequenceNumber('Chapter 10')).toBe(10)
    expect(extractSequenceNumber(undefined, 'Episode 04 - Battle')).toBe(4)
    expect(extractSequenceNumber('unknown')).toBe(0)
  })

  it('sorts ascending from Chapter/Episode 1 by default without mutating input', () => {
    const items = [
      { id: '10', number: '10', title: 'Ch 10' },
      { id: '1', number: '1', title: 'Ch 1' },
      { id: '2.5', number: 2.5, title: 'Ch 2.5' },
      { id: '2', number: '2', title: 'Ch 2' }
    ]
    const originalOrder = items.map((i) => i.id)

    const asc = sortSequencesByNumber(items)
    expect(asc.map((i) => i.id)).toEqual(['1', '2', '2.5', '10'])
    expect(items.map((i) => i.id)).toEqual(originalOrder)

    const desc = sortSequencesByNumber(items, 'desc')
    expect(desc.map((i) => i.id)).toEqual(['10', '2.5', '2', '1'])
  })
})
