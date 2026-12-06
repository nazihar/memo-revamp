/**
 * The period of an audit list (redesign E08 decision 9, moved out of the organisation's Audit page, E07 T11, with no
 * change in behaviour): the date pickers' days, the instants the server reads, and the checks said under From before
 * the server is asked (it refuses the same). Shared by `/admin/audit` and the platform audit. No words: each page has
 * its own.
 */

const DAY = 24 * 60 * 60 * 1000
/** The server answers at most a year at a time (`AuditViews.MAX_RANGE`). */
export const MAX_DAYS = 366

/** `yyyy-mm-dd` of [date] in local time, for the date pickers. */
export function day(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

/** Start of the local day [value] as an ISO instant; the end date includes its whole day. */
export function instant(value: string, endOfDay = false): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const start = new Date(`${value}T00:00:00`)
  return new Date(start.getTime() + (endOfDay ? DAY : 0)).toISOString()
}

/** The last seven days: where an audit list opens, and where Clear filters goes back to. */
export function lastSevenDays(now: Date = new Date()): { from: string; to: string } {
  return { from: day(new Date(now.getTime() - 7 * DAY)), to: day(now) }
}

/**
 * The days the server reads for [from] and [to]: an empty To is today, an empty From the week before To (as the
 * server defaults them).
 */
export function period(from: string, to: string): { from: string; to: string } {
  const end = instant(to) ? to : day(new Date())
  const start = instant(from) ? from : day(new Date(Date.parse(`${end}T00:00:00`) - 6 * DAY))
  return { from: start, to: end }
}

/** What is wrong with the period, said under From before the server is asked (it refuses the same). */
export function periodProblem(from: string, to: string): 'afterTo' | 'tooLong' | undefined {
  const start = instant(from)
  const end = instant(to, true)
  if (!start || !end) return undefined
  const days = (Date.parse(end) - Date.parse(start)) / DAY
  if (days <= 0) return 'afterTo'
  return days > MAX_DAYS ? 'tooLong' : undefined
}
