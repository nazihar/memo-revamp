import type { IntlShape } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { cityOf, viewerZone } from '@/features/meetings/time'
import { hm, hmv } from './home-messages'

type Meeting = MeetingSummaryResponse

const MINUTE = 60_000

/** How long before its start a meeting gets the box. */
export const SOON_MS = 15 * MINUTE
/** A meeting nobody has ended leaves the box this long after its planned end. */
const FORGOTTEN_MS = 12 * 60 * MINUTE

/** A meeting people come to: not a vote in writing, nor a review room (they wait under "Waiting for you"). */
const gathers = (m: Meeting) => m.kind !== 'CIRCULATION' && m.kind !== 'REVIEW'

/**
 * The meetings the box at the top of Home is about, at [now]: those under way that the reader is part of, then those
 * that start within 15 minutes, or were due to start and have not.
 */
export function boxMeetings(meetings: Meeting[], now: number): Meeting[] {
  const mine = meetings.filter((m) => gathers(m) && m.relation !== 'READER')
  const live = mine.filter((m) => m.status === 'IN_PROGRESS' && now < Date.parse(m.endsAt) + FORGOTTEN_MS)
  const soon = mine.filter(
    (m) => m.status === 'SCHEDULED' && now >= Date.parse(m.startsAt) - SOON_MS && now < Date.parse(m.endsAt),
  )
  return [...live, ...soon]
}

/** The planned meetings that have not started, the soonest first. */
export function plannedMeetings(meetings: Meeting[], now: number): Meeting[] {
  return meetings
    .filter((m) => gathers(m) && m.status === 'SCHEDULED' && Date.parse(m.endsAt) >= now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

/** The committee's name, or the title of a meeting without a committee. */
export function meetingName(m: Meeting): string {
  return m.forumName ?? m.title ?? m.label ?? ''
}

/** Where a meeting is held: "Board room, 9th floor", "Online", or "Board room, or online". */
export function placeOf(intl: IntlShape, m: Meeting): string | undefined {
  if (m.mode === 'ONLINE') return intl.formatMessage(hm.online)
  if (!m.location) return undefined
  return m.mode === 'HYBRID' ? intl.formatMessage(hmv.placeOrOnline, { place: m.location }) : m.location
}

/** The meeting's day on its own calendar, in [options]' words: "Thu, 12 Nov", "Thursday". */
export function meetingDay(intl: IntlShape, m: Meeting, options: Intl.DateTimeFormatOptions): string {
  return intl.formatDate(m.startsAt, { ...options, timeZone: m.timeZone })
}

/** [at] on the meeting's own clock ("10:00"), with [day] in front ("Thursday, 10:00"), and its city away from home. */
export function meetingTime(intl: IntlShape, m: Pick<Meeting, 'timeZone'>, at: string, day?: string): string {
  const clock = intl.formatTime(at, { hour: 'numeric', minute: '2-digit', timeZone: m.timeZone })
  const time =
    (intl.timeZone ?? viewerZone()) === m.timeZone
      ? clock
      : intl.formatMessage(hmv.cityTime, { time: clock, city: cityOf(m.timeZone) })
  return day ? intl.formatMessage(hmv.dayTime, { day, time }) : time
}
