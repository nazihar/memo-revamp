import type { QueryClient } from '@tanstack/react-query'
import type { IntlShape } from 'react-intl'
import type {
  ForumResponse,
  MemberAgendaResponse,
  RoomMatterResponse,
  RoomSummaryResponse,
} from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { cityOf } from '@/features/meetings/time'
import { rm, rmv } from './messages'
import { shortWhen } from './words'

/**
 * The tracker and the room's summary are read again this often while the live channel is down (design §2: "re-read on
 * E07's `changed` message for the meeting …, else every 60 s"); at once on a hint otherwise.
 */
export const ROOM_POLL_MS = 60_000

/** The reads of one room a change of it can alter: the summary, the tracker, invitees, the meeting and its agenda. */
const ROOM_READS = new Set([
  'getReviewRoom',
  'getReviewRoomTracker',
  'listRoomInvitees',
  'getMeeting',
  'getAgendaDraft',
  'getMeetingAgenda',
])

/** The committee's reads it can alter: its rooms and its tray (a placed submission goes back when a room ends). */
const FORUM_READS = new Set(['listForumReviewRooms', 'listReadySubmissions'])

interface Key {
  _id?: string
  path?: { meetingId?: string; forumId?: string }
}

/**
 * Reads again what a change of the room [meetingId] of the committee [forumId] can alter (review N1): that room's reads,
 * its committee's rooms and tray, and the person's own rooms to review; not every meeting and agenda in the cache.
 */
export function refreshRooms(queryClient: QueryClient, room: { meetingId: string; forumId: string }): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (q) => {
      const key = (q.queryKey[0] ?? {}) as Key
      const id = key._id ?? ''
      if (id === 'listMyReviewRooms') return true
      if (ROOM_READS.has(id)) return key.path?.meetingId === room.meetingId
      if (FORUM_READS.has(id)) return key.path?.forumId === room.forumId
      return false
    },
  })
}

/** A refusal of a room's change in words (design §1.3, §3); [s], the room's summary, says when a reminder may go again. */
export function roomRefusal(intl: IntlShape, problem: unknown, s?: RoomSummaryResponse): string {
  if (!isProblem(problem)) return intl.formatMessage(rm.refusedFailed)
  switch (problem.reason) {
    case 'NO_PAPERS':
      return intl.formatMessage(rm.refusedNoPapers)
    case 'NO_INVITEES':
      return intl.formatMessage(rm.refusedNoInvitees)
    case 'ROOM_NOT_OPEN':
    case 'WRONG_STATE':
      return intl.formatMessage(rm.closedAlready)
    case 'NOT_ELIGIBLE':
      return intl.formatMessage(rm.refusedNotEligible)
    case 'SIGNOFF_CONFLICT':
      return intl.formatMessage(rm.refusedConflict)
    case 'REMINDED_RECENTLY':
      return intl.formatMessage(rmv.remindedRecently, { time: remindAgainWords(intl, s) })
    case 'TOO_MANY':
      return intl.formatMessage(rm.tooMany)
    default:
      break
  }
  if ((problem.errors ?? []).some((e) => e.field === 'closesAt')) return intl.formatMessage(rm.refusedRange)
  if (problem.status === 409 || problem.status === 412) return intl.formatMessage(rm.refusedMoved)
  if (problem.status === 403) return intl.formatMessage(rm.refusedForbidden)
  return intl.formatMessage(rm.refusedFailed)
}

const HOUR = 3_600_000

/** When "Remind those pending" works again: an hour after the last one (review S6); undefined when it works now. */
export function remindAgainAt(
  s: Pick<RoomSummaryResponse, 'reminded'> | undefined,
  now = Date.now(),
): number | undefined {
  if (!s?.reminded) return undefined
  const at = Date.parse(s.reminded.at) + HOUR
  return at > now ? at : undefined
}

/**
 * "Tue 24 Nov, 12:05 Dhaka time": when "Remind those pending" works again, on the room's clock with its city. Without
 * the last reminder's time (the summary not read again yet) an hour from now, at most.
 */
function remindAgainWords(intl: IntlShape, s: RoomSummaryResponse | undefined): string {
  const zone = s?.timeZone
  const at = remindAgainAt(s) ?? Date.now() + HOUR
  if (!zone) return intl.formatTime(at, { hour: '2-digit', minute: '2-digit' })
  return zoned(intl, shortWhen(intl, new Date(at).toISOString(), zone), zone)
}

/** "{when} Dhaka time": a time on the room's clock, with its city (review S14: every room time says whose clock). */
export function zoned(intl: IntlShape, when: string, zone: string): string {
  return intl.formatMessage(rmv.cityTime, { when, city: cityOf(zone) })
}

/**
 * The matters the latest revision changed (a paper added, replaced or removed, a new title): "Changed in revision 2."
 * under them, and the invitees' "read them again".
 */
export function changedItems(agenda: MemberAgendaResponse | undefined): Set<string> {
  const found = new Set<string>()
  if (!agenda || agenda.latestRevision < 2) return found
  for (const section of agenda.sections) {
    for (const item of section.items) if (item.changes.length) found.add(item.id)
  }
  return found
}

/**
 * The revision in which [item] last changed (a paper added, replaced or removed, a new title), from the backend's
 * `changedInRevision` (review S5); until it sends one, the latest revision for the matters it changed ([changed], [latest]).
 */
export function lastChange(
  item: Pick<RoomMatterResponse, 'itemId' | 'changedInRevision'> | undefined,
  changed: Set<string>,
  latest: number | undefined,
): number | undefined {
  if (item?.changedInRevision !== undefined) return item.changedInRevision ?? undefined
  return item && changed.has(item.itemId) ? latest : undefined
}

/** Whether a sign-off on [revision] came before the matter's own last change ("the documents changed since"). */
export function signedBefore(revision: number | null | undefined, changedIn: number | undefined): boolean {
  return revision != null && changedIn != null && revision < changedIn
}

/**
 * The officers' view of a committee's rooms (review S10): its secretaries, `forums.manage`, and the chair, or the
 * vice-chair only while no chair is in office (the server's `MeetingAccess.officer`). Anyone else on the committee gets
 * a member's view: the rooms they are invited to.
 */
export function officerOf(forum: ForumResponse): boolean {
  return (
    forum.canManage ||
    forum.myRole === 'CHAIR' ||
    forum.myRole === 'SECRETARY' ||
    (forum.myRole === 'VICE_CHAIR' && !forum.chair)
  )
}

/** Who sees the committee's Review rooms tab (owner, 2026-12-22, Q6): every member and every officer. */
export function seesRoomsTab(forum: ForumResponse): boolean {
  return Boolean(forum.myRole) || forum.canManage
}
