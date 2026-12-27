import { useQuery, type QueryKey } from '@tanstack/react-query'
import { getMyActionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { queryMyActions } from '@/api/generated/sdk.gen'
import type { MyActionCounts, MyActionsQuery } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useLiveInterval } from '@/lib/live/live'

const COUNTS_POLL_MS = 60_000

const total = (c: MyActionCounts | undefined) => (c ? c.mine + c.toVerify + c.contributing : 0)

/**
 * The counts for the menu's Actions entry (feature updates, item 31), asked with the smallest page: `waiting` is what the
 * person has to do or verify, and `any` whether they have a part in any open action, which shows the entry to someone
 * without a committee seat. Never filtered: the page's filters narrow its list, not the entry's count. Kept fresh as the
 * Memos count is (a live hint, else every minute while the page is visible).
 */
export function useMyActionCounts(enabled = true): { waiting: number; any: boolean } {
  const refetchInterval = useLiveInterval(COUNTS_POLL_MS)
  const counts = useQuery({
    ...getMyActionsOptions({ query: { tab: 'MINE', limit: 1 } }),
    enabled,
    staleTime: COUNTS_POLL_MS,
    refetchInterval,
    refetchIntervalInBackground: false,
  }).data?.counts
  return { waiting: counts ? counts.mine + counts.toVerify : 0, any: total(counts) > 0 }
}

/** The words the Status filter offers (2026-12-14): the word each action shows today. */
export type ActionRagFilter = 'OVERDUE' | 'DUE_SOON' | 'AT_RISK' | 'ON_TRACK' | 'TO_VERIFY'
export const ACTION_RAG_FILTERS: readonly ActionRagFilter[] = [
  'OVERDUE',
  'DUE_SOON',
  'AT_RISK',
  'ON_TRACK',
  'TO_VERIFY',
]

/** What narrows My actions: where they are from, the words shown and the person's words (each off when absent). */
export interface MyActionsFilter {
  forumId?: string
  /** Only actions without a committee, given at a meeting or from a memo. */
  origin?: 'MEETING' | 'MEMO'
  rags: readonly ActionRagFilter[]
  q?: string
}

/** Nothing narrows the list. */
export const NO_ACTION_FILTER: MyActionsFilter = { rags: [] }

/** Whether [filter] narrows the list at all. */
export function isFiltered(filter: MyActionsFilter): boolean {
  return (
    filter.forumId !== undefined || filter.origin !== undefined || filter.rags.length > 0 || (filter.q ?? '') !== ''
  )
}

/** The reader's part in an action: they own or hold it, they verify it, or they are named on it. */
export type ActionPart = NonNullable<MyActionsQuery['tab']>

/** The order of the list: due first, or the latest update first. */
export type ActionSort = NonNullable<MyActionsQuery['sort']>

/**
 * `POST /me/actions/query`'s body for the parts [parts] (one table, 2026-12-15) narrowed by [filter], in [sort] order,
 * [limit] rows a batch (the cursor is added per page). The words go in the body, never in a URL (AGENTS.md §3.4).
 */
export function myActionsBody(
  parts: readonly ActionPart[],
  filter: MyActionsFilter,
  limit: number,
  sort: ActionSort = 'DUE',
): MyActionsQuery {
  return {
    parts: [...parts],
    limit,
    ...(sort === 'DUE' ? {} : { sort }),
    ...(filter.forumId ? { forumId: filter.forumId } : {}),
    ...(filter.origin ? { origin: filter.origin } : {}),
    ...(filter.rags.length > 0 ? { rags: [...filter.rags] } : {}),
    ...(filter.q ? { q: filter.q } : {}),
  }
}

/**
 * The key part that matches every My actions list asked by POST, whatever its body. Whatever invalidates `getMyActions`
 * (a change to an action) invalidates this too.
 */
export const MY_ACTIONS_QUERY_KEY = [{ _id: 'queryMyActions' }] as const

/** A My actions list's query key, the shape of the generated keys. */
export function myActionsQueryKey(body: MyActionsQuery) {
  return [{ _id: 'queryMyActions', _infinite: true, body }] as const satisfies QueryKey
}

/**
 * The infinite query behind My actions in the Inbox (without the paging, which `useShowMore` adds). `queryMyActions` is
 * a POST, so the words stay out of the address and the access logs; only a mutation is generated for it, hence this
 * hand-made query.
 */
export function myActionsOptions(body: MyActionsQuery) {
  return {
    queryKey: myActionsQueryKey(body),
    queryFn: async ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await queryMyActions({ body: page, signal, throwOnError: true })
      return data
    },
    // Refusals (the words' rate limit, a bad body) would only repeat; a lost connection may not.
    retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
  }
}
