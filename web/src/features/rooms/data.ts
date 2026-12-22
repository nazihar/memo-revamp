import type { QueryClient } from '@tanstack/react-query'
import type { IntlShape } from 'react-intl'
import type { ForumResponse, MemberAgendaResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { rm, rmv } from './messages'

/**
 * The tracker and the room's summary are read again this often while the live channel is down (design §2: "re-read on
 * E07's `changed` message for the meeting …, else every 60 s"); at once on a hint otherwise.
 */
export const ROOM_POLL_MS = 60_000

/** The reads a change of a room can alter: lists, the summary, the tracker, invitees, the meeting and its agenda. */
const READS = new Set([
  'listForumReviewRooms',
  'listMyReviewRooms',
  'getReviewRoom',
  'getReviewRoomTracker',
  'listRoomInvitees',
  'getMeeting',
  'getAgendaDraft',
  'getMeetingAgenda',
  'listReadySubmissions',
])

/** Reads every room query again after a change. */
export function refreshRooms(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (q) => READS.has((q.queryKey[0] as { _id?: string } | undefined)?._id ?? ''),
  })
}

/** A refusal of a room's change in words (design §1.3, §3). */
export function roomRefusal(intl: IntlShape, problem: unknown): string {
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
      return intl.formatMessage(rmv.remindedRecently, { time: inAnHour(intl) })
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

/** "12:05": an hour from now, when "Remind those pending" works again (at most; the server knows the exact time). */
function inAnHour(intl: IntlShape): string {
  return intl.formatTime(Date.now() + 3_600_000, { hour: '2-digit', minute: '2-digit' })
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

/** Who sees the committee's Review rooms tab (owner, 2026-12-22, Q6): every member and every officer. */
export function seesRoomsTab(forum: ForumResponse): boolean {
  return Boolean(forum.myRole) || forum.canManage
}
