import type { MeetingResponse, MeetingSummaryResponse } from '@/api/generated/types.gen'

/** What a meeting has only with a committee: a meeting without one belongs to its organiser instead (ADR-0085). */
interface OfCommittee {
  forumId: string
  forumName: string
}

/** A committee's meeting, vote in writing or review room: everything its members, its secretaries and its rules bring. */
export type CommitteeMeeting = MeetingResponse & OfCommittee

/** Whether [m] is a committee's. */
export function hasCommittee(m: MeetingResponse): m is CommitteeMeeting
export function hasCommittee(m: MeetingSummaryResponse): m is MeetingSummaryResponse & OfCommittee
export function hasCommittee(m: { forumId?: string | null }): boolean {
  return Boolean(m.forumId)
}

/** [m] when it is a committee's, for a page only a committee's meeting has (its minutes, its votes). */
export function ofCommittee(m: MeetingResponse | undefined): CommitteeMeeting | undefined {
  return m && hasCommittee(m) ? m : undefined
}
