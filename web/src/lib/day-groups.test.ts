import { describe, expect, it } from 'vitest'
import { dayGroupOf, groupByDay } from './day-groups'

// Wednesday 2 December 2026, 00:10 in Dhaka (UTC+6): still Tuesday 1 December, 18:10, in UTC.
const now = new Date('2026-12-01T18:10:00Z')
const dhaka = { now, timeZone: 'Asia/Dhaka' }

describe('day groups (redesign E06 T1)', () => {
  it('counts calendar days in the person’s time zone, not 24-hour slices', () => {
    // Ten minutes ago, but before midnight in Dhaka: yesterday.
    expect(dayGroupOf('2026-12-01T17:59:00Z', dhaka)).toBe('yesterday')
    // Just after midnight in Dhaka: today.
    expect(dayGroupOf('2026-12-01T18:01:00Z', dhaka)).toBe('today')
    // The same moments in UTC are both on 1 December, today there.
    expect(dayGroupOf('2026-12-01T17:59:00Z', { now, timeZone: 'UTC' })).toBe('today')
    // 23 hours before, on the day before yesterday in Dhaka.
    expect(dayGroupOf('2026-11-30T17:50:00Z', dhaka)).toBe('thisWeek')
  })

  it('takes the five days before yesterday as earlier this week, and the week’s edge as older', () => {
    // Wednesday 2 December in Dhaka; 26 November (six days before) is the last of the week.
    expect(dayGroupOf('2026-11-26T06:00:00Z', dhaka)).toBe('thisWeek')
    expect(dayGroupOf('2026-11-25T18:00:00Z', dhaka)).toBe('thisWeek') // 26 Nov, 00:00 in Dhaka
    expect(dayGroupOf('2026-11-25T17:59:00Z', dhaka)).toBe('older') // 25 Nov, 23:59 in Dhaka
    expect(dayGroupOf('2025-12-02T06:00:00Z', dhaka)).toBe('older')
  })

  it('takes a moment a little ahead of the clock as today', () => {
    expect(dayGroupOf('2026-12-01T18:15:00Z', dhaka)).toBe('today')
  })

  it('groups a list newest first, keeping each group’s order and leaving out empty groups', () => {
    const items = [
      { id: 'a', at: '2026-12-01T18:05:00Z' },
      { id: 'b', at: '2026-12-01T18:02:00Z' },
      { id: 'c', at: '2026-11-20T09:00:00Z' },
      { id: 'd', at: '2026-11-29T09:00:00Z' },
      { id: 'e', at: '2026-11-01T09:00:00Z' },
    ]
    const groups = groupByDay(items, (item) => item.at, dhaka)
    expect(groups.map((g) => [g.group, g.items.map((i) => i.id)])).toEqual([
      ['today', ['a', 'b']],
      ['thisWeek', ['d']],
      ['older', ['c', 'e']],
    ])
    expect(groupByDay([], (item: { at: string }) => item.at, dhaka)).toEqual([])
  })
})
