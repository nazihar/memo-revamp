import { useInfiniteQuery } from '@tanstack/react-query'
import { getForumActionsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { GetForumActionsData } from '@/api/generated/types.gen'

export type TrackerQuery = NonNullable<GetForumActionsData['query']>
export type TrackerSort = NonNullable<TrackerQuery['sort']>
/**
 * The Status filter, one choice (the tracker reads one colour and one set of statuses at a time). None chosen: the open
 * actions. A colour keeps the open statuses (blue is "done, to verify", which is open until verified).
 */
export type StatusChoice = 'RED' | 'AMBER' | 'GREEN' | 'BLUE' | 'CLOSED' | 'DRAFT' | 'ALL'

const OPEN: NonNullable<TrackerQuery['status']> = ['OPEN', 'IN_PROGRESS', 'DONE_PENDING']
/** The tracker's page size. */
export const PAGE = 50

/** What the tracker asks the server for a status choice; nothing chosen asks for the open actions, the first view. */
export function statusQuery(status: StatusChoice | undefined): Pick<TrackerQuery, 'status' | 'rag'> {
  if (status === 'ALL') return {}
  if (status === 'CLOSED') return { status: ['CLOSED', 'CANCELLED'] }
  if (status === 'DRAFT') return { status: ['DRAFT'] }
  return { status: OPEN, ...(status ? { rag: status } : {}) }
}

/** The tracker's first view (open actions, due first): the query the committee page's summary shares. */
function firstPage(forumId: string) {
  const page = { path: { forumId }, query: { sort: 'DUE' as TrackerSort, limit: PAGE, ...statusQuery(undefined) } }
  return {
    ...getForumActionsInfiniteOptions(page),
    initialPageParam: page,
    getNextPageParam: (last: { nextCursor?: string | null }) => last.nextCursor ?? undefined,
  }
}

/**
 * The committee's open actions and how many are overdue or off track (red), for the committee page's summary: the
 * tracker's first view, so the two share one read. Undefined while it loads, or for someone with no tracker.
 */
export function useActionTotals(forumId: string): { open: number; overdue: number } | undefined {
  const rows = useInfiniteQuery({ ...firstPage(forumId), retry: false })
  const totals = rows.data?.pages[0]?.totals
  return totals ? { open: totals.all, overdue: totals.red } : undefined
}
