import {
  useInfiniteQuery,
  type DefaultError,
  type InfiniteData,
  type QueryKey,
  type UseInfiniteQueryOptions,
} from '@tanstack/react-query'
import { useState } from 'react'
import { PHONE_QUERY } from '@/lib/use-media-query'

/** Rows per batch (NOTES): 50 on desktop, 25 on phones. */
export const BATCH = { desktop: 50, phone: 25 } as const

/**
 * The batch size for a list, read once when the list mounts: turning a tablet or resizing the window later does not
 * reload what is shown.
 */
export function useListBatch(): number {
  const [batch] = useState<number>(() =>
    typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches ? BATCH.phone : BATCH.desktop,
  )
  return batch
}

/** What `DataTable` needs to show the footer's Show more (Rules §6, §9). */
export interface ShowMoreState {
  /** The server has another batch after the rows shown. */
  hasMore: boolean
  /** The next batch is on its way. */
  loading: boolean
  /** The last Show more failed; the rows already shown stay, and Show more tries again. */
  failed?: boolean
  onShowMore: () => void
}

/** A generated `…InfiniteOptions(…)` result (the TanStack Query plugin), before the paging is added. */
export type ShowMoreQueryOptions<TPage, TKey extends QueryKey, TParam> = Omit<
  UseInfiniteQueryOptions<TPage, DefaultError, InfiniteData<TPage>, TKey, TParam>,
  'initialPageParam' | 'getNextPageParam'
>

/**
 * A cursor list that grows with Show more: the first batch, then each next one appended (TanStack Query's
 * `useInfiniteQuery`). [options] gets the batch size (50, or 25 on phones) to put in the request; [page] reads one
 * response's rows and the cursor of the next batch (none at the end). Changing the request (a filter, a sort) is a new
 * query key, so the list starts again from its first batch.
 *
 * ```tsx
 * const users = useShowMore(
 *   (limit) => listUsersInfiniteOptions({ query: { limit, q } }),
 *   (page) => ({ items: page.items, next: page.nextCursor }),
 * )
 * <DataTable … {...users.table} />
 * ```
 */
export function useShowMore<TPage, TItem, TKey extends QueryKey, TParam>(
  options: (batch: number) => ShowMoreQueryOptions<TPage, TKey, TParam>,
  page: (page: TPage) => { items: TItem[]; next?: TParam | null },
) {
  const batch = useListBatch()
  const query = useInfiniteQuery({
    ...options(batch),
    // The generated query function reads a missing cursor as "the first batch".
    initialPageParam: undefined as TParam,
    getNextPageParam: (last: TPage) => page(last).next ?? undefined,
  })
  const rows = query.data?.pages.flatMap((p) => page(p).items) ?? []
  const state: 'loading' | 'error' | 'ready' = query.isPending
    ? 'loading'
    : query.isError && !query.data
      ? 'error'
      : 'ready'
  const more: ShowMoreState = {
    hasMore: query.hasNextPage,
    loading: query.isFetchingNextPage,
    failed: query.isFetchNextPageError,
    onShowMore: () => {
      if (!query.isFetchingNextPage) void query.fetchNextPage()
    },
  }
  return {
    query,
    batch,
    rows,
    /** Spread into `DataTable`: rows, state, the retry and Show more. */
    table: { rows, state, error: { onRetry: () => void query.refetch() }, more },
  }
}
