// The business calendar's month (redesign E07 T9): the days of a month in weeks, and what each day is by the saved
// working week and the special days. Days are ISO strings (`2026-12-16`), the calendar's own days with no clock.
import type { CalendarDayResponse } from '@/api/generated/types.gen'

/** The week as the API names its days, starting on Sunday (the pilot's week: Friday and Saturday off). */
export const WEEK = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const
export type Weekday = (typeof WEEK)[number]
export type Week = Partial<Record<string, string[][]>>

export interface Month {
  year: number
  /** 0 for January. */
  month: number
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The month an ISO day is in. */
export function monthOf(iso: string): Month {
  const [y, m] = iso.split('-').map(Number)
  return { year: y ?? 1970, month: (m ?? 1) - 1 }
}

/** [month] moved by [by] months. */
export function shiftMonth({ year, month }: Month, by: number): Month {
  const d = new Date(Date.UTC(year, month + by, 1))
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
}

/** The first and last day of [month], as the days endpoint takes them. */
export function monthRange({ year, month }: Month): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return { from: `${String(year)}-${pad(month + 1)}-01`, to: `${String(year)}-${pad(month + 1)}-${pad(last)}` }
}

/** The weekday (in [WEEK]) of an ISO day. */
export function weekdayOf(iso: string): Weekday {
  return WEEK[new Date(`${iso}T12:00:00Z`).getUTCDay()] ?? 'SUNDAY'
}

/** The month's days in weeks of seven, Sunday first; `null` before the first and after the last. */
export function monthWeeks({ year, month }: Month): (string | null)[][] {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const lead = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const cells: (string | null)[] = Array.from({ length: lead }, () => null)
  for (let d = 1; d <= last; d++) cells.push(`${String(year)}-${pad(month + 1)}-${pad(d)}`)
  while (cells.length % 7) cells.push(null)
  const weeks: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

export type DayKind = 'working' | 'closed' | 'hours' | 'off'

/**
 * What [iso] is: a special day (closed, or worked with other hours) wins over the week; otherwise a weekday with hours
 * is a working day, and one without is off.
 */
export function dayKind(iso: string, week: Week, special: ReadonlyMap<string, CalendarDayResponse>): DayKind {
  const day = special.get(iso)
  if (day) return day.periods.length === 0 ? 'closed' : 'hours'
  return (week[weekdayOf(iso)] ?? []).length > 0 ? 'working' : 'off'
}

/** The calendar page's example due date: refreshed whenever the hours or the special days change. */
export const DUE_EXAMPLE_KEY = ['workflowCalendarDueExample'] as const

/** The name of a weekday in the reader's language (0 is Sunday): 2026-11-15 is a Sunday. */
export function weekdayName(locale: string, index: number, weekday: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 15 + index)))
}
