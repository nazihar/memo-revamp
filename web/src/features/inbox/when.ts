import type { IntlShape } from 'react-intl'

/** A time in an Inbox table: "16 Nov, 14:20" (Rules § Lists and tables). */
export function shortWhen(intl: IntlShape, iso: string): string {
  return intl.formatDate(iso, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** A time on a phone card, relative to [now]: "5 minutes ago", "yesterday", "3 weeks ago" (Rules: relative on phones). */
export function relativeWhen(intl: IntlShape, iso: string, now: Date = new Date()): string {
  const diff = new Date(iso).getTime() - now.getTime()
  const ago = Math.abs(diff)
  const [value, unit]: [number, Intl.RelativeTimeFormatUnit] =
    ago < HOUR
      ? [Math.round(diff / MINUTE), 'minute']
      : ago < DAY
        ? [Math.round(diff / HOUR), 'hour']
        : ago < 7 * DAY
          ? [Math.round(diff / DAY), 'day']
          : ago < 30 * DAY
            ? [Math.round(diff / (7 * DAY)), 'week']
            : ago < 365 * DAY
              ? [Math.round(diff / (30 * DAY)), 'month']
              : [Math.round(diff / (365 * DAY)), 'year']
  return intl.formatRelativeTime(value, unit, { numeric: 'auto' })
}
