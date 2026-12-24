import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query'
import { useRouterState, type HistoryState } from '@tanstack/react-router'
import { useEffect, useMemo } from 'react'
import { queryMyTasks } from '@/api/generated/sdk.gen'
import type { InboxItem, InboxPage, InboxQuery } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useListBatch } from '@/components/page/use-show-more'
import { MAX_WORDS } from '@/lib/list-words'
import {
  asksOf,
  DEFAULT_TASK_SORT,
  DUE_FILTERS,
  MAX_TYPES,
  TASK_SORTS,
  typesOf,
  wordsOf,
  type AskFilter,
  type DueFilter,
  type InboxSearch,
  type TaskSort,
} from './inbox-params'

/**
 * The My tasks view a memo was opened from: the list's sort and filters (redesign E04 design §6, the contract E05 builds
 * on). The words are included: they travel in the browser's history state, never in a URL.
 */
export interface TaskQueue {
  sort: TaskSort
  types: string[]
  due?: DueFilter
  q?: string
  /** "Asks you to": the tasks' actions (Change and resubmit is not a task: it is the memos sent back). */
  asks?: TaskAsk[]
  /** Who handed the task on. */
  from?: string
}

/** "Asks you to" of a task. */
export type TaskAsk = Exclude<AskFilter, 'resubmit'>
const TASK_ASKS: readonly TaskAsk[] = ['approve', 'recommend', 'opinion', 'answer']

/** The id an address or a history entry may carry for [from]. */
const FROM = /^[\w-]{1,64}$/

/** The view My tasks shows for an address: its sort, memo types and Due from the query string, the words from the fragment. */
export function queueOf(search: InboxSearch, hash: string): TaskQueue {
  const q = wordsOf(hash)
  const asks = asksOf(search).filter((a): a is TaskAsk => a !== 'resubmit')
  return {
    sort: TASK_SORTS.find((s) => s === search.sort) ?? DEFAULT_TASK_SORT,
    types: typesOf(search),
    ...(search.due ? { due: search.due } : {}),
    ...(q ? { q } : {}),
    ...(asks.length > 0 ? { asks } : {}),
    ...(search.from ? { from: search.from } : {}),
  }
}

/** Link state for a memo opened from My tasks (or Home's Needs your decision, which is My tasks due first). */
export function queueState(queue: TaskQueue): HistoryState & { queue: TaskQueue } {
  return { queue }
}

/** A queue read back from history state, which anything may have written: well formed, or null. */
export function parseQueue(value: unknown): TaskQueue | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const sort = TASK_SORTS.find((s) => s === raw.sort)
  if (!sort || !Array.isArray(raw.types)) return null
  const types = raw.types.filter((t): t is string => typeof t === 'string' && t.length > 0).slice(0, MAX_TYPES)
  const due = DUE_FILTERS.find((d) => d === raw.due)
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, MAX_WORDS).trim() : ''
  const asks = Array.isArray(raw.asks) ? TASK_ASKS.filter((a) => (raw.asks as unknown[]).includes(a)) : []
  const from = typeof raw.from === 'string' && FROM.test(raw.from) ? raw.from : undefined
  return {
    sort,
    types,
    ...(due ? { due } : {}),
    ...(q ? { q } : {}),
    ...(asks.length > 0 ? { asks } : {}),
    ...(from ? { from } : {}),
  }
}

/**
 * The queue the current memo was opened from, or null when it was opened another way (a notification, search, a typed
 * address or a reload of an address without that history entry's state).
 */
export function useOpenedFrom(): TaskQueue | null {
  const raw = useRouterState({
    select: (state) => (state.location.state as unknown as { queue?: unknown } | undefined)?.queue,
  })
  return useMemo(() => parseQueue(raw), [raw])
}

const SORT = { due: 'DUE', newest: 'NEWEST', oldest: 'OLDEST' } as const
const DUE = { overdue: 'OVERDUE', soon: 'SOON', later: 'LATER', none: 'NONE' } as const
const ASK = { approve: 'APPROVE', recommend: 'RECOMMEND', opinion: 'GIVE_OPINION', answer: 'ANSWER' } as const

/** `POST /inbox/tasks/query`'s body for [queue], [limit] rows a batch (the cursor is added per page). */
export function myTasksBody(queue: TaskQueue, limit: number): InboxQuery {
  return {
    sort: SORT[queue.sort],
    limit,
    ...(queue.types.length > 0 ? { types: queue.types } : {}),
    ...(queue.due ? { due: DUE[queue.due] } : {}),
    ...(queue.q ? { q: queue.q } : {}),
    ...(queue.asks && queue.asks.length > 0 ? { actions: queue.asks.map((a) => ASK[a]) } : {}),
    ...(queue.from ? { from: queue.from } : {}),
  }
}

/**
 * My tasks' query key: `[{ _id: 'queryMyTasks', _infinite, body }]`, the shape of the generated keys, so
 * `invalidateQueries({ queryKey: [{ _id: 'queryMyTasks' }] })` refetches every view of the list.
 */
export function myTasksQueryKey(body: InboxQuery) {
  return [{ _id: 'queryMyTasks', _infinite: true, body }] as const satisfies QueryKey
}

/** The key part that matches every My tasks query, whatever its body. */
export const MY_TASKS_KEY = [{ _id: 'queryMyTasks' }] as const

/**
 * The infinite query behind My tasks and its queue (without the paging, which `useShowMore` and
 * [useMyTasksQueue] add the same way). `queryMyTasks` is a POST, so the words stay out of the address and the access
 * logs; only a mutation is generated for it, hence this hand-made query.
 */
export function myTasksOptions(queue: TaskQueue, batch: number) {
  const body = myTasksBody(queue, batch)
  return {
    queryKey: myTasksQueryKey(body),
    queryFn: async ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await queryMyTasks({ body: page, signal, throwOnError: true })
      return data
    },
    // Refusals (the filter's rate limit, a bad body) would only repeat; a lost connection may not.
    retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
  }
}

/** A task the person can act on from the queue: one whose memo they may read, and not waiting for reassignment. */
export function actionable(item: InboxItem): boolean {
  return !item.memo.restricted && item.blocked === undefined
}

/** How long the queue takes the list's rows as they are. */
const QUEUE_STALE_MS = 5 * 60_000

export interface MyTasksQueue {
  /** The task's place in the list, from 1; none when the list does not hold it (any more). */
  position?: number
  /** The server's count of the list's tasks. */
  total?: number
  /** The actionable task before this one. */
  previous?: InboxItem
  /**
   * The actionable task after this one; when the list no longer holds it (it was just decided), the list's first
   * actionable task.
   */
  next?: InboxItem
  /** The list, or the page that may hold the next task, is still on its way. */
  pending: boolean
}

/**
 * Where [taskId] sits in the My tasks view [queue] (design §6): its position, the server's total, and the previous and
 * next actionable tasks, skipping restricted and blocked ones. It is the list's own infinite query (the same key: the
 * same body and batch), so a memo opened from the list asks for nothing new; when the next task lies past the rows
 * loaded, it fetches the next page by cursor. With no queue (the memo was not opened from My tasks) it asks for nothing.
 */
export function useMyTasksQueue(queue: TaskQueue | null, taskId: string): MyTasksQueue {
  const batch = useListBatch()
  const options = myTasksOptions(queue ?? { sort: DEFAULT_TASK_SORT, types: [] }, batch)
  const query = useInfiniteQuery({
    ...options,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: InboxPage) => last.nextCursor ?? undefined,
    enabled: queue !== null,
    // The rows the list showed, not a refetch when the memo opens: a decision invalidates them (E05), and the cache
    // lets go of them five minutes after the list closes.
    staleTime: QUEUE_STALE_MS,
  })
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
  const index = items.findIndex((item) => item.taskId === taskId)
  const previous = index > 0 ? items.slice(0, index).findLast(actionable) : undefined
  const next = items.slice(index + 1).find((item) => actionable(item) && item.taskId !== taskId)
  const total = query.data?.pages[0]?.total ?? undefined
  // The next task may be on a page not loaded yet: fetch it (one page at a time, while there is no next).
  const lookFurther = queue !== null && query.isSuccess && next === undefined && query.hasNextPage
  const { fetchNextPage, isFetchingNextPage, isFetchNextPageError } = query
  useEffect(() => {
    if (lookFurther && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [lookFurther, isFetchingNextPage, isFetchNextPageError, fetchNextPage])

  return {
    ...(index >= 0 ? { position: index + 1 } : {}),
    ...(total === undefined ? {} : { total }),
    ...(previous ? { previous } : {}),
    ...(next ? { next } : {}),
    pending: queue !== null && (query.isPending || (lookFurther && !isFetchNextPageError)),
  }
}
