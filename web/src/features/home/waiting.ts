import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import {
  getMyCommitteeWorkOptions,
  listMyCommitteeRequestsOptions,
  listMyMemosOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { queryMyActions } from '@/api/generated/sdk.gen'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useSession } from '@/features/auth/session'
import { myActionsBody, NO_ACTION_FILTER } from '@/features/actions/my-actions'
import { useWaitingSignatures } from '@/features/director/places/reads'
import { allTasksQuery } from '@/features/inbox/next-tasks'
import { useRoomsToReview } from '@/features/rooms/to-review'
import { useVotesWaiting } from '@/features/voting/votes-waiting'
import { committeeItems } from './committee-work'
import {
  actionItems,
  inOrder,
  meetingItems,
  requestItem,
  returnedItem,
  roomItem,
  signatureItem,
  taskItem,
  voteItem,
  type WaitingItem,
} from './waiting-items'

/** How often Home asks again for what no live hint covers. */
const POLL_MS = 60_000
/** How many of a kind Home reads: past it, the rest are counted and are in Memos. */
const MOST = 100

const returnedQuery = listMyMemosOptions({ query: { box: 'sent', status: 'RETURNED', limit: MOST } })

const actionsBody = myActionsBody(['MINE', 'TO_VERIFY'], NO_ACTION_FILTER, MOST)

/** The actions to complete and to verify; its key starts as My actions' lists do, so a change to an action reads it again. */
const actionsQuery = {
  queryKey: [{ _id: 'queryMyActions', home: true, body: actionsBody }] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    (await queryMyActions({ body: actionsBody, signal, throwOnError: true })).data,
  retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
}

export interface Waiting {
  /** Everything that waits for the person, most urgent first. */
  items: WaitingItem[]
  /** How many wait: the lines, and the memos past those read. */
  total: number
  overdue: number
  /** While any of the reads is on its way: the list and its figure come together, never a number that grows. */
  pending: boolean
  /** The first read that failed; what the others gave is still in [items]. */
  error: unknown
  failed: boolean
  retry: () => void
}

/**
 * Everything that waits for the person (feature updates, item 37), one list from the reads its pages use: memos to
 * decide and sent back, votes, review rooms, signatures, meetings to answer, minutes, actions, and a secretary's
 * committee work. The figure at the top counts this same list, so the two always agree.
 */
export function useWaiting(meetings: UseQueryResult<MeetingSummaryResponse[]>): Waiting {
  const intl = useIntl()
  const me = useSession().data?.user?.id
  const poll = { refetchInterval: POLL_MS }
  const tasks = useQuery({ ...allTasksQuery, ...poll })
  const returned = useQuery({ ...returnedQuery, ...poll })
  const votes = useVotesWaiting()
  const rooms = useRoomsToReview()
  const signatures = useWaitingSignatures()
  const actions = useQuery({ ...actionsQuery, ...poll })
  const work = useQuery({ ...getMyCommitteeWorkOptions(), staleTime: 0 })
  const requests = useQuery(listMyCommitteeRequestsOptions())

  const items = inOrder([
    ...votes.rows.map((row) => voteItem(intl, row)),
    ...(tasks.data?.items ?? []).map((t) => taskItem(intl, t, me, tasks.data?.dueSoonBefore)),
    ...(work.data?.committees ?? []).flatMap((c) => committeeItems(intl, c)),
    ...(requests.data ?? []).map((r) => requestItem(intl, r)),
    ...(meetings.data ?? []).flatMap((m) => meetingItems(intl, m)),
    ...(rooms.data?.rooms ?? []).map((room) => roomItem(intl, room)),
    ...(signatures.data?.items ?? []).map((s) => signatureItem(intl, s)),
    ...(returned.data?.items ?? []).map((memo) => returnedItem(intl, memo)),
    ...(actions.data ? actionItems(intl, actions.data) : []),
  ])
  const reads = [tasks, returned, votes.query, rooms, signatures, actions, work, requests, meetings]
  const failures = reads.filter((read) => read.isError && read.data === undefined)
  const unread = Math.max(0, (tasks.data?.total ?? 0) - (tasks.data?.items.length ?? 0))
  return {
    items,
    total: items.length + unread,
    overdue: items.filter((item) => item.when?.tone === 'overdue').length,
    pending: reads.some((read) => read.isPending),
    error: failures[0]?.error,
    failed: failures.length > 0,
    retry: () => {
      for (const read of failures) void read.refetch()
    },
  }
}
