/**
 * Day groups for a list ordered by time (redesign E06 T1, design §3.2): Today, Yesterday, Earlier this week and Older,
 * for Notifications. Days are calendar days in the person's time zone (the browser's unless given), never 24-hour
 * slices or UTC days: a notice from 23:50 last night is Yesterday at 00:10. "Earlier this week" is the five days before
 * yesterday, so the groups mean the same in every locale, whatever day its weeks start on. The groups' words are the
 * page's (its catalogue part); this module has none.
 */

export type DayGroup = 'today' | 'yesterday' | 'thisWeek' | 'older'

/** The groups, newest first. */
export const DAY_GROUPS: readonly DayGroup[] = ['today', 'yesterday', 'thisWeek', 'older']

const DAY_MS = 86_400_000

export interface DayGroupOptions {
  /** Now; the clock by default. */
  now?: Date
  /** An IANA time zone; the browser's by default. */
  timeZone?: string
}

const formats = new Map<string, Intl.DateTimeFormat>()

/** The calendar day of [instant] in [timeZone], as days since 1970-01-01. */
function dayNumber(instant: Date, timeZone: string | undefined): number {
  const key = timeZone ?? ''
  let format = formats.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    formats.set(key, format)
  }
  const parts = format.formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(part('year'), part('month') - 1, part('day')) / DAY_MS
}

/** The group of a moment written [iso]; a moment after now (a clock a little ahead) is today. */
export function dayGroupOf(iso: string, options: DayGroupOptions = {}): DayGroup {
  const { now = new Date(), timeZone } = options
  const daysAgo = dayNumber(now, timeZone) - dayNumber(new Date(iso), timeZone)
  if (daysAgo <= 0) return 'today'
  if (daysAgo === 1) return 'yesterday'
  if (daysAgo < 7) return 'thisWeek'
  return 'older'
}

/**
 * [items] in their groups, in the order of [DAY_GROUPS], each keeping the items' own order; empty groups are left out.
 * [when] gives an item's moment as an ISO string.
 */
export function groupByDay<T>(
  items: readonly T[],
  when: (item: T) => string,
  options: DayGroupOptions = {},
): { group: DayGroup; items: T[] }[] {
  const now = options.now ?? new Date()
  const byGroup = new Map<DayGroup, T[]>()
  for (const item of items) {
    const group = dayGroupOf(when(item), { ...options, now })
    const found = byGroup.get(group)
    if (found) found.push(item)
    else byGroup.set(group, [item])
  }
  return DAY_GROUPS.flatMap((group) => {
    const found = byGroup.get(group)
    return found ? [{ group, items: found }] : []
  })
}
