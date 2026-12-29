import type { IntlShape } from 'react-intl'
import { daysBetween } from '@/lib/due'
import { orgToday } from '@/lib/org-today'
import { hm, hmv } from './home-messages'

const time = (intl: IntlShape, at: Date) => intl.formatTime(at, { hour: '2-digit', minute: '2-digit' })
const shortDate = (intl: IntlShape, at: Date) => intl.formatDate(at, { day: 'numeric', month: 'short' })

/**
 * The due chip's words (the Home board): "Overdue 1 day" (or "Overdue since 09:00" on the day), "Due today, 17:00",
 * "Due tomorrow", "Due in 3 days", then "Due 28 Nov".
 */
export function dueWords(intl: IntlShape, dueAt: string, now: Date = new Date()): string {
  const due = new Date(dueAt)
  if (due.getTime() < now.getTime()) {
    const days = daysBetween(due, now)
    return days < 1
      ? intl.formatMessage(hmv.overdueSince, { time: time(intl, due) })
      : intl.formatMessage(hmv.overdueDays, { days })
  }
  const days = daysBetween(now, due)
  if (days < 1) return intl.formatMessage(hmv.dueToday, { time: time(intl, due) })
  if (days === 1) return intl.formatMessage(hm.dueTomorrow)
  if (days < 7) return intl.formatMessage(hmv.dueInDays, { days })
  return intl.formatMessage(hmv.dueOn, { date: shortDate(intl, due) })
}

/** The same for something that closes (a vote, a review room): "Closes today, 17:00", "Closes tomorrow", "Closes 28 Nov". */
export function closesWords(intl: IntlShape, at: string, now: Date = new Date()): string {
  const closes = new Date(at)
  if (closes.getTime() <= now.getTime()) return intl.formatMessage(hm.closing)
  const days = daysBetween(now, closes)
  if (days < 1) return intl.formatMessage(hmv.closesToday, { time: time(intl, closes) })
  if (days === 1) return intl.formatMessage(hm.closesTomorrow)
  if (days < 7) return intl.formatMessage(hmv.closesInDays, { days })
  return intl.formatMessage(hmv.closesOn, { date: shortDate(intl, closes) })
}

/** Days from the organisation's today to [date] (`YYYY-MM-DD`), an action's due date: negative once it has passed. */
export function daysToDate(date: string, today = orgToday()): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

/** The due words of a date with no time (an action's): "Overdue 2 days", "Due today", "Due tomorrow", "Due 28 Nov". */
export function dateDueWords(intl: IntlShape, date: string): string {
  const days = daysToDate(date)
  if (days < 0) return intl.formatMessage(hmv.overdueDays, { days: -days })
  if (days === 0) return intl.formatMessage(hm.dueTodayPlain)
  if (days === 1) return intl.formatMessage(hm.dueTomorrow)
  if (days < 7) return intl.formatMessage(hmv.dueInDays, { days })
  return intl.formatMessage(hmv.dueOn, {
    date: intl.formatDate(`${date}T00:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  })
}

/** "today", "yesterday", then "5 Nov". */
export function dayWords(intl: IntlShape, at: string, now: Date = new Date()): string {
  const day = new Date(at)
  const days = daysBetween(day, now)
  return days <= 1 ? intl.formatRelativeTime(-Math.max(0, days), 'day', { numeric: 'auto' }) : shortDate(intl, day)
}
