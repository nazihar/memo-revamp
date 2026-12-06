import type { IntlShape } from 'react-intl'
import type { NotificationView } from '@/api/generated/types.gen'
import { shortWhen } from '@/features/inbox/when'
import { deviceLabel } from '@/features/me/device-label'
import type { DayGroup } from '@/lib/day-groups'
import { np, npv } from './notification-messages'

/** Kinds whose due time is the point (design §4.2): "Due {when}" in place of the subject and step. */
const DUE_KINDS = new Set(['TASK_OVERDUE', 'TASK_REMINDER'])

/** Kinds that need the reader soon: their unread dot and tile are red (the board: overdue, an edit not saved). */
export function isUrgent(kind: string): boolean {
  return kind.endsWith('_OVERDUE') || kind === 'EDIT_NOT_SAVED'
}

/**
 * The second line of a notification on the Notifications page (redesign E06 §4.2, E06-b), from the context the server
 * worked out when the list was read (ADR-0074): what the reader may read **now** of the notice's object. A sign-in
 * notice's line comes from its own `device` (browser and system only, decision 2). Nothing to say (an old notice, a
 * memo no longer readable, a recused reader) gives `undefined`: no line, never a placeholder.
 */
export function contextLine(intl: IntlShape, item: NotificationView): string | undefined {
  if (item.kind === 'SIGN_IN_ALERT') return signInLine(intl, item.params.device)
  const c = item.context
  if (!c) return undefined
  if (c.excerpt) {
    return c.excerptBy
      ? intl.formatMessage(npv.mention, { author: c.excerptBy, excerpt: c.excerpt })
      : intl.formatMessage(npv.mentionAnonymous, { excerpt: c.excerpt })
  }
  if (c.dueAt && DUE_KINDS.has(item.kind)) return intl.formatMessage(npv.due, { when: shortWhen(intl, c.dueAt) })
  if (c.subject && c.step) return intl.formatMessage(npv.task, { subject: c.subject, step: c.step })
  if (c.subject) return c.subject
  if (c.meeting) {
    if (!c.startsAt) return c.meeting
    const starts = intl.formatDate(c.startsAt, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      // A meeting's time is its own zone's (AGENTS §3.6), named when it is not the reader's.
      ...(c.timeZone ? { timeZone: c.timeZone } : {}),
      ...(c.timeZone && c.timeZone !== intl.timeZone && c.timeZone !== localZone()
        ? { timeZoneName: 'short' as const }
        : {}),
    })
    return intl.formatMessage(c.guest ? npv.meetingGuest : npv.meeting, { meeting: c.meeting, starts })
  }
  if (c.actionTitle) return c.actionTitle
  if (c.unit) return intl.formatMessage(npv.role, { unit: c.unit })
  return undefined
}

function signInLine(intl: IntlShape, userAgent: string | undefined): string {
  const { browser, os } = deviceLabel(userAgent)
  const device = browser && os ? intl.formatMessage(npv.device, { browser, system: os }) : (browser ?? os ?? undefined)
  return device ? intl.formatMessage(npv.signIn, { device }) : intl.formatMessage(np.checkDevices)
}

function localZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

/** A row's time by its day group: "09:00" today and yesterday, "Mon 13:10" this week, "16 Nov, 14:20" before. */
export function rowTime(intl: IntlShape, iso: string, group: DayGroup): string {
  switch (group) {
    case 'today':
    case 'yesterday':
      return intl.formatTime(iso, { hour: '2-digit', minute: '2-digit' })
    case 'thisWeek':
      return intl.formatDate(iso, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    case 'older':
      return shortWhen(intl, iso)
  }
}
