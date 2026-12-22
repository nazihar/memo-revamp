import type { IntlShape } from 'react-intl'
import type { RoomSummaryResponse } from '@/api/generated/types.gen'
import type { Tone } from '@/components/ui/badge'
import { rm } from './messages'

export type RoomState = RoomSummaryResponse['state']
export type SignOffChoice = 'APPROVE' | 'COMMENT' | 'DECLINE'
export type TrackerState = 'PENDING' | 'APPROVE' | 'COMMENT' | 'DECLINE' | 'RECUSED' | 'REMOVED'

/** Draft, Open (under way and needing the invitees: amber, as board R1), Closed, Withdrawn. */
export const STATE_TONE: Record<RoomState, Tone> = {
  DRAFT: 'neutral',
  OPEN: 'warn',
  CLOSED: 'neutral',
  WITHDRAWN: 'danger',
}

export const STATE_WORDS = {
  DRAFT: rm.stateDRAFT,
  OPEN: rm.stateOPEN,
  CLOSED: rm.stateCLOSED,
  WITHDRAWN: rm.stateWITHDRAWN,
} as const

/** The room's state from its meeting's status: DRAFT, OPEN (scheduled), WITHDRAWN (cancelled), else CLOSED. */
export function roomState(status: string): RoomState {
  if (status === 'DRAFT') return 'DRAFT'
  if (status === 'SCHEDULED' || status === 'IN_PROGRESS') return 'OPEN'
  if (status === 'CANCELLED') return 'WITHDRAWN'
  return 'CLOSED'
}

/**
 * The tracker's states (board R4): colour only on results (Approved green, Commented blue, Declined red); Pending and
 * Declared an interest plain, Pending with its clock, a declaration with no icon (a label, not a result).
 */
export const TRACKER_TONE: Record<TrackerState, Tone> = {
  PENDING: 'neutral',
  APPROVE: 'ok',
  COMMENT: 'info',
  DECLINE: 'danger',
  RECUSED: 'neutral',
  REMOVED: 'neutral',
}

export const TRACKER_WORDS = {
  PENDING: rm.signedPENDING,
  APPROVE: rm.signedAPPROVE,
  COMMENT: rm.signedCOMMENT,
  DECLINE: rm.signedDECLINE,
  RECUSED: rm.signedRECUSED,
  REMOVED: rm.signedREMOVED,
} as const

/** "Thu 26 Nov 2026, 17:00" on [zone]'s clock. */
export function longWhen(intl: IntlShape, at: string, zone: string): string {
  return intl.formatDate(at, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  })
}

/** "Thu 26 Nov, 17:00" on [zone]'s clock. */
export function shortWhen(intl: IntlShape, at: string, zone: string): string {
  return intl.formatDate(at, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  })
}

/** "24 Nov, 16:05" on [zone]'s clock: when a sign-off was given. */
export function stamp(intl: IntlShape, at: string, zone: string): string {
  return intl.formatDate(at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone })
}

/** "25 Nov 2026" on [zone]'s clock. */
export function dayOf(intl: IntlShape, at: string, zone: string): string {
  return intl.formatDate(at, { day: 'numeric', month: 'short', year: 'numeric', timeZone: zone })
}

/**
 * "in 2 days", "in 5 hours": how long until [at]; "now" once it has passed, between the deadline and the close job
 * (review N13: not "in 1 hour").
 */
export function until(intl: IntlShape, at: string, now = Date.now()): string {
  const hours = (Date.parse(at) - now) / 3_600_000
  if (hours <= 0) return intl.formatMessage(rm.closingNow)
  return hours < 24
    ? intl.formatRelativeTime(Math.max(1, Math.round(hours)), 'hour', { numeric: 'always' })
    : intl.formatRelativeTime(Math.round(hours / 24), 'day', { numeric: 'always' })
}

/** Whether [at] is on today's date on [zone]'s clock. */
export function isToday(at: string, zone: string, now = Date.now()): boolean {
  const day = (instant: number) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      instant,
    )
  return day(Date.parse(at)) === day(now)
}

/** Whether a draft's closing time has passed, or lies beyond the type's longest stay from now (review S12). */
export function closingCheck(
  s: Pick<RoomSummaryResponse, 'closesAt' | 'policy'>,
  now = Date.now(),
): 'passed' | 'tooLong' | undefined {
  const closes = Date.parse(s.closesAt)
  if (closes <= now) return 'passed'
  return closes - now > s.policy.maxDays * 86_400_000 ? 'tooLong' : undefined
}

/** Whole days from [from] to [to], at least one. */
export function daysBetween(from: string, to: string): number {
  return Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000))
}
