import type { IntlShape } from 'react-intl'
import { hm, hmv } from './home-messages'

const DAY = 86_400_000

/** Whole calendar days from [from] to [to], on the browser's calendar. */
function daysBetween(from: Date, to: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((end - start) / DAY)
}

/**
 * The due chip's words (the Home board): "Overdue 1 day" (or "Overdue since 09:00" on the day), "Due today, 17:00",
 * "Due tomorrow", "Due in 3 days", then "Due 28 Nov".
 */
export function dueWords(intl: IntlShape, dueAt: string, now: Date = new Date()): string {
  const due = new Date(dueAt)
  const time = intl.formatTime(due, { hour: '2-digit', minute: '2-digit' })
  if (due.getTime() < now.getTime()) {
    const days = daysBetween(due, now)
    return days < 1 ? intl.formatMessage(hmv.overdueSince, { time }) : intl.formatMessage(hmv.overdueDays, { days })
  }
  const days = daysBetween(now, due)
  if (days < 1) return intl.formatMessage(hmv.dueToday, { time })
  if (days === 1) return intl.formatMessage(hm.dueTomorrow)
  if (days < 7) return intl.formatMessage(hmv.dueInDays, { days })
  return intl.formatMessage(hmv.dueOn, { date: intl.formatDate(due, { day: 'numeric', month: 'short' }) })
}

/**
 * The due chip's tone: solid red once overdue; amber when due before the page's `dueSoonBefore` (the server's "soon", the
 * end of the next working day, as in My tasks); neutral otherwise. Without the server's word, today and tomorrow are soon.
 */
export function dueTone(
  dueAt: string,
  soonBefore: string | null | undefined,
  now: Date = new Date(),
): 'overdue' | 'warn' | 'neutral' {
  const due = new Date(dueAt)
  if (due.getTime() < now.getTime()) return 'overdue'
  const soon = soonBefore ? due.getTime() < new Date(soonBefore).getTime() : daysBetween(now, due) <= 1
  return soon ? 'warn' : 'neutral'
}
