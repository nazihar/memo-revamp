import { defineMessages, type IntlShape, type NoMessageValues } from 'react-intl'
import { dayGroupOf } from '@/lib/day-groups'
import { relativeWhen, shortWhen } from '@/features/inbox/when'

const m = defineMessages<{ now: NoMessageValues; yesterday: { time: string } }>({
  now: { id: 'security.when.now', defaultMessage: 'Now' },
  yesterday: { id: 'security.when.yesterday', defaultMessage: 'Yesterday, {time}' },
})

const MINUTE = 60_000

/**
 * A device's last activity (redesign E06 T7, design §4.5): "Now" within two minutes, "5 minutes ago" or "3 hours ago"
 * today (E04's `relativeWhen`), "Yesterday, 21:40", then "16 Nov, 14:20" (`shortWhen`). Days are in the app's time zone (the browser's unless set).
 */
export function lastActiveWhen(intl: IntlShape, iso: string, now: Date = new Date()): string {
  const ago = now.getTime() - new Date(iso).getTime()
  if (ago < 2 * MINUTE) return intl.formatMessage(m.now)
  const day = dayGroupOf(iso, { now, ...(intl.timeZone ? { timeZone: intl.timeZone } : {}) })
  if (day === 'today') return relativeWhen(intl, iso, now)
  if (day === 'yesterday') {
    return intl.formatMessage(m.yesterday, { time: intl.formatTime(iso, { hour: '2-digit', minute: '2-digit' }) })
  }
  return shortWhen(intl, iso)
}
