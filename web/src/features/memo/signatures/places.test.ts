import { describe, expect, it } from 'vitest'
import type { MemoSignatureView } from '@/api/generated/types.gen'
import { chosenPlaces, inside, keyMove, nextUnplaced, placesRequest, under } from './places'

const A4 = { width: 595, height: 842 }
const signature = (slot: string, over: Partial<MemoSignatureView> = {}): MemoSignatureView => ({
  slot,
  order: 1,
  title: slot,
  holders: [],
  state: 'PLANNED',
  spot: null,
  chosen: false,
  hasPicture: false,
  ...over,
})

describe('a place', () => {
  it('stays on its page with the whole block', () => {
    expect(inside({ page: 2, x: -0.2, y: 0.5 }, A4)).toEqual({ page: 2, x: 0, y: 0.5 })
    const corner = inside({ page: 0, x: 1, y: 1 }, A4)
    expect(corner.x * A4.width + 170).toBeCloseTo(A4.width)
    expect(corner.y * A4.height + 80).toBeCloseTo(A4.height)
    expect(inside({ page: 0, x: 0.4, y: 0.4 }, { width: 100, height: 60 })).toEqual({ page: 0, x: 0, y: 0 })
  })

  it('is around the point clicked', () => {
    const at = under({ page: 0, x: 0.5, y: 0.5 }, A4)
    expect(at.x * A4.width).toBeCloseTo(0.5 * A4.width - 85)
    expect(at.y).toBeLessThan(0.5)
  })

  it('moves with the arrow keys, further with Shift', () => {
    expect(keyMove('ArrowUp', false)).toEqual({ x: 0, y: -0.01 })
    expect(keyMove('ArrowRight', true)).toEqual({ x: 0.05, y: 0 })
    expect(keyMove('Enter', false)).toBeUndefined()
  })
})

describe('what is saved', () => {
  it('is what the author chose, never the template’s own places', () => {
    const spot = { page: 1, x: 0.1, y: 0.2, width: 0.3, height: 0.1 }
    const places = chosenPlaces([signature('a', { spot, chosen: true }), signature('b', { spot }), signature('c')])
    expect(placesRequest(places)).toEqual([{ slot: 'a', page: 1, x: 0.1, y: 0.2 }])
  })
})

describe('the next one to place', () => {
  const all = ['a', 'b', 'c'].map((s) => signature(s))
  it('is the next without a place, then from the start', () => {
    expect(nextUnplaced(all, () => false, 'a')).toBe('b')
    expect(nextUnplaced(all, (s) => s === 'c', 'b')).toBe('a')
    expect(nextUnplaced(all, () => true, 'a')).toBeUndefined()
  })
})
