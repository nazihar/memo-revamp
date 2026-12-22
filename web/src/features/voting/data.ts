import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import type { IntlShape } from 'react-intl'
import {
  getMeetingDecisionsQueryKey,
  getMeetingQueryKey,
  getMeetingVotesOptions,
  getMeetingVotesQueryKey,
  getMyVotesQueryKey,
  getVoteOptions,
  getVoteQueryKey,
  listForumMembersOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type {
  LiveQuorumResponse,
  MeetingResponse,
  MeetingVoteLine,
  MemberResponse,
  VoteResponse,
} from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { newIdempotencyKey } from '@/lib/idempotency'
import { useLiveInterval } from '@/lib/live/live'
import { vm } from './messages'

/**
 * While a vote is open its panel and card read it again this often (design §9; E07 T4: at once on a `meeting.votes`
 * hint while the live channel is up, every 5 s otherwise), and stop when it closes.
 */
export const VOTE_POLL_MS = 5_000

/**
 * A circulation out for votes is read again this often while the live channel is not up (it lasts days, not minutes):
 * its votes and the meeting's lines, at once on a hint otherwise.
 */
export const CIRCULATION_POLL_MS = 60_000

/** How often [meeting]'s votes are read while not live: a circulation's slowly, a meeting's every 5 s. */
export function pollMsFor(meeting: Pick<MeetingResponse, 'kind'>): number {
  return meeting.kind === 'CIRCULATION' ? CIRCULATION_POLL_MS : VOTE_POLL_MS
}

export type VoteState = VoteResponse['state']
export type Choice = 'FOR' | 'AGAINST' | 'ABSTAIN'

/** The states in which a vote is still under way: the item's decision waits for it. */
export const ACTIVE: VoteState[] = ['PREPARED', 'OPEN', 'AWAITING_CASTING_VOTE']

/** The item's vote that counts: the one under way, else the newest (ids are time-ordered, UUIDv7). */
export function itemVote(lines: MeetingVoteLine[] | undefined, itemId: string): MeetingVoteLine | undefined {
  const mine = (lines ?? []).filter((l) => l.itemId === itemId)
  return mine.find((l) => ACTIVE.includes(l.state)) ?? [...mine].sort((a, b) => a.id.localeCompare(b.id)).at(-1)
}

/** The meeting's votes, one line each; read again while the meeting runs. */
export function useMeetingVotes(meetingId: string, enabled: boolean, live: boolean, pollMs = VOTE_POLL_MS) {
  const interval = useLiveInterval(pollMs, meetingId)
  return useQuery({
    ...getMeetingVotesOptions({ path: { meetingId } }),
    enabled,
    retry: false,
    refetchInterval: live ? interval : false,
  })
}

/**
 * The meeting is read again when the register (read every few seconds while it runs) says its status changed: a page left
 * open after the meeting ended stops polling what only a meeting in progress needs.
 */
export function useFreshStatus(
  meeting: Pick<MeetingResponse, 'id' | 'status'>,
  status: MeetingResponse['status'] | undefined,
) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (status !== undefined && status !== meeting.status) {
      void queryClient.invalidateQueries({ queryKey: getMeetingQueryKey({ path: { meetingId: meeting.id } }) })
    }
  }, [queryClient, meeting.id, meeting.status, status])
}

/** One vote as the viewer may see it; read again while it is under way, and no longer once it is closed. */
export function useVote(voteId: string | undefined, meetingId: string, pollMs = VOTE_POLL_MS) {
  const interval = useLiveInterval(pollMs, meetingId)
  return useQuery({
    ...getVoteOptions({ path: { voteId: voteId ?? '' } }),
    enabled: voteId != null,
    retry: false,
    refetchInterval: (q) => {
      const state = q.state.data?.state
      return state === 'OPEN' || state === 'AWAITING_CASTING_VOTE' || state === 'PREPARED' ? interval : false
    },
  })
}

/**
 * Reads the meeting's votes, the vote, the decisions, the votes waiting and the meeting again after a change (the last
 * ballot of a circulation ends it: its top no longer says "Out for votes").
 */
export async function refreshVotes(queryClient: QueryClient, meetingId: string, voteId?: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getMeetingQueryKey({ path: { meetingId } }) }),
    queryClient.invalidateQueries({ queryKey: getMeetingVotesQueryKey({ path: { meetingId } }) }),
    voteId ? queryClient.invalidateQueries({ queryKey: getVoteQueryKey({ path: { voteId } }) }) : undefined,
    queryClient.invalidateQueries({ queryKey: getMeetingDecisionsQueryKey({ path: { meetingId } }) }),
    queryClient.invalidateQueries({ queryKey: getMyVotesQueryKey() }),
  ])
}

/**
 * One write with an `Idempotency-Key` that stays the same while its request does (a retry after a lost answer, or after
 * the step-up dialog, is the same write) and is new for another request.
 */
export function useKeyedWrite() {
  const sent = useRef<{ key: string; request: string } | null>(null)
  return useCallback(async <T>(request: unknown, call: (key: string) => Promise<T>): Promise<T> => {
    const text = JSON.stringify(request)
    if (sent.current?.request !== text) sent.current = { key: newIdempotencyKey(), request: text }
    const result = await call(sent.current.key)
    sent.current = null
    return result
  }, [])
}

/** If-Match on a vote's version. */
export function ifMatch(vote: Pick<VoteResponse, 'version'>): { 'If-Match': string } {
  return { 'If-Match': `"${String(vote.version)}"` }
}

/** People's names by user id, from the item's quorum (holders and who fills their seats) and the committee's members. */
export type Names = (userId: string | null | undefined) => string | undefined

/** Names from [quorum]'s seats (a meeting) and [members] (the committee in office, for a circulation). */
export function namesFrom(quorum: LiveQuorumResponse | undefined, members: MemberResponse[] | undefined): Names {
  const map = new Map<string, string>()
  for (const m of members ?? []) {
    if (m.person) map.set(m.person.id, m.person.name)
    if (m.alternate) map.set(m.alternate.id, m.alternate.name)
  }
  for (const seat of quorum?.seats ?? []) {
    map.set(seat.holder.userId, seat.holder.name)
    if (seat.filledBy) map.set(seat.filledBy.userId, seat.filledBy.name)
  }
  return (id) => (id ? map.get(id) : undefined)
}

/** The committee's members in office today, for their names (read by anyone who may see the committee). */
export function useCommitteeMembers(forumId: string, enabled = true) {
  return useQuery({
    ...listForumMembersOptions({ path: { forumId } }),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  })
}

/** The 4xx refusals of a vote's writes in words; field problems are the caller's. */
export function voteRefusal(intl: IntlShape, problem: unknown): string {
  if (!isProblem(problem)) return intl.formatMessage(vm.refusedFailed)
  switch (problem.reason) {
    case 'BALLOT_SEAL_BROKEN':
      return intl.formatMessage(vm.refusedSeal)
    case 'OVERRIDE_NOT_ALLOWED':
      return intl.formatMessage(vm.closeOverrideNever)
    case 'DECIDED':
      return intl.formatMessage(vm.refusedDecided)
    case 'VOTE_OPEN':
      return intl.formatMessage(vm.alreadyVote)
    case 'NOT_QUORATE':
      return intl.formatMessage(vm.refusedNotQuorate)
    case 'SECRET_BALLOT':
      return intl.formatMessage(vm.refusedSecretOnBehalf)
    case 'ON_BEHALF_NOT_ALLOWED':
      return intl.formatMessage(vm.refusedOnBehalfOff)
    case 'ALREADY_VOTED':
      return intl.formatMessage(vm.refusedAlreadyVoted)
    case 'NOT_ELIGIBLE':
      return intl.formatMessage(vm.refusedNotEligible)
    case 'RECUSED':
      return intl.formatMessage(vm.refusedRecused)
    case 'WRONG_STATE':
    case 'VOTE_NOT_OPEN':
    case 'VOTE_NOT_PREPARED':
      return intl.formatMessage(vm.refusedMoved)
  }
  if (problem.status === 412 || problem.status === 409 || problem.status === 428)
    return intl.formatMessage(vm.refusedMoved)
  if (problem.status === 403 || problem.status === 404) return intl.formatMessage(vm.refusedForbidden)
  return intl.formatMessage(vm.refusedFailed)
}

/** Whether a refusal means the screen is behind: read the vote again. */
export function stale(problem: unknown): boolean {
  return isProblem(problem) && (problem.status === 409 || problem.status === 412 || problem.status === 404)
}

/** The field a 422 names with its code, if it names [field]. */
export function fieldCode(problem: unknown, field: string): string | undefined {
  if (!isProblem(problem) || problem.status !== 422) return undefined
  return problem.errors?.find((e) => e.field === field || e.field.startsWith(`${field}/`))?.code ?? undefined
}

/**
 * The meetings (and circulations) whose items carry a vote on the agenda: a meeting while it is in progress (the vote
 * card, board B3); a circulation once out, or for its secretaries while a draft (B4, B5).
 */
export function votesOnAgenda(meeting: Pick<MeetingResponse, 'kind' | 'status' | 'canManage'>): boolean {
  if (meeting.kind === 'CIRCULATION') {
    return meeting.status !== 'CANCELLED' && (meeting.status !== 'DRAFT' || meeting.canManage)
  }
  return meeting.status === 'IN_PROGRESS'
}
