// The queue E05 builds on (redesign E04 T6, design §6): the view a memo was opened from, and where a task sits in it.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { InboxItem, InboxPage, InboxQuery } from '@/api/generated/types.gen'
import { API_ORIGIN, server } from '@/test/msw'
import { media } from '@/test/setup'
import {
  myTasksBody,
  myTasksOptions,
  parseQueue,
  queueOf,
  queueState,
  useMyTasksQueue,
  useOpenedFrom,
  type TaskQueue,
} from './queue'

const item = (taskId: string, over: Partial<InboxItem> = {}): InboxItem => ({
  taskId,
  assignedAt: '2026-11-10T09:00:00Z',
  kind: 'DECIDE',
  memo: { id: `m-${taskId}`, reference: 'M-2026-00042', subject: 'Office lease extension', restricted: false },
  round: 1,
  shared: false,
  action: 'APPROVE',
  watching: false,
  unread: false,
  ...over,
})

const DUE_FIRST: TaskQueue = { sort: 'due', types: [] }

/** `POST /inbox/tasks/query`: [pages] by cursor (none: the first); each body kept. */
function pagesHandler(pages: Record<string, InboxPage>) {
  const bodies: InboxQuery[] = []
  server.use(
    http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, async ({ request }) => {
      const body = (await request.json()) as InboxQuery
      bodies.push(body)
      return HttpResponse.json<InboxPage>(pages[body.cursor ?? ''] ?? { items: [], nextCursor: null })
    }),
  )
  return bodies
}

function withClient(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children)
}

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

beforeEach(() => {
  media.phone = false
})

describe('the view', () => {
  it('reads the address and the fragment, and maps them to the query’s body', () => {
    expect(queueOf({}, '')).toEqual({ sort: 'due', types: [] })
    const queue = queueOf({ tab: 'tasks', sort: 'oldest', type: 'a,b', due: 'soon' }, '#q=Meghna')
    expect(queue).toEqual({ sort: 'oldest', types: ['a', 'b'], due: 'soon', q: 'Meghna' })
    expect(myTasksBody(queue, 50)).toEqual({ sort: 'OLDEST', limit: 50, types: ['a', 'b'], due: 'SOON', q: 'Meghna' })
    expect(myTasksBody(DUE_FIRST, 25)).toEqual({ sort: 'DUE', limit: 25 })
    // The list's key: the body and the batch, in the generated keys' shape.
    expect(myTasksOptions(DUE_FIRST, 50).queryKey).toEqual([
      { _id: 'queryMyTasks', _infinite: true, body: { sort: 'DUE', limit: 50 } },
    ])
  })

  it('puts the view in link state and reads back only a well-formed one', () => {
    const queue: TaskQueue = { sort: 'newest', types: ['a'], due: 'overdue', q: 'lease' }
    expect(queueState(queue)).toEqual({ queue })
    expect(parseQueue(queue)).toEqual(queue)
    expect(parseQueue(undefined)).toBeNull()
    expect(parseQueue({ sort: 'sideways', types: [] })).toBeNull()
    expect(parseQueue({ sort: 'due' })).toBeNull()
    expect(parseQueue({ sort: 'due', types: ['a', 7, ''], due: 'never', q: '  ' })).toEqual({
      sort: 'due',
      types: ['a'],
    })
  })
})

describe('useOpenedFrom', () => {
  function renderAt(state?: object) {
    let opened: TaskQueue | null | undefined
    const root = createRootRoute({ component: Outlet })
    const memo = createRoute({
      getParentRoute: () => root,
      path: '/memos/$memoId',
      component: function MemoPage() {
        opened = useOpenedFrom()
        return null
      },
    })
    const history = createMemoryHistory({ initialEntries: ['/'] })
    const router = createRouter({ routeTree: root.addChildren([memo]), history })
    render(createElement(RouterProvider, { router }))
    return {
      router,
      opened: () => opened,
      open: () => router.navigate({ to: '/memos/$memoId', params: { memoId: 'm1' }, ...(state ? { state } : {}) }),
    }
  }

  it('returns the list’s view for a memo opened from My tasks', async () => {
    const queue: TaskQueue = { sort: 'oldest', types: ['a'], due: 'soon', q: 'lease' }
    const page = renderAt(queueState(queue))
    await act(page.open)
    await waitFor(() => {
      expect(page.opened()).toEqual(queue)
    })
  })

  it('returns null for a memo opened from a plain link', async () => {
    const page = renderAt()
    await act(page.open)
    await waitFor(() => {
      expect(page.router.state.location.pathname).toBe('/memos/m1')
    })
    expect(page.opened()).toBeNull()
  })
})

describe('useMyTasksQueue', () => {
  it('gives the position, the total and the previous and next actionable tasks, from the list’s own cache', async () => {
    const bodies = pagesHandler({
      '': {
        items: [
          item('k1'),
          item('k2', { memo: { id: 'm2', restricted: true } }),
          item('k3'),
          item('k4', { blocked: 'NO_CLEARANCE' }),
          item('k5'),
        ],
        nextCursor: null,
        total: 5,
      },
    })
    const client = newClient()
    // The list fills the cache first, as the My tasks tab does.
    await client.infiniteQuery({
      ...myTasksOptions(DUE_FIRST, 50),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (last: InboxPage) => last.nextCursor ?? undefined,
    })
    expect(bodies).toHaveLength(1)

    const { result } = renderHook(() => useMyTasksQueue(DUE_FIRST, 'k3'), { wrapper: withClient(client) })
    expect(result.current.pending).toBe(false)
    expect(result.current.position).toBe(3)
    expect(result.current.total).toBe(5)
    // Restricted (k2) and blocked (k4) are skipped.
    expect(result.current.previous?.taskId).toBe('k1')
    expect(result.current.next?.taskId).toBe('k5')
    // Nothing new was asked.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(bodies).toHaveLength(1)
  })

  it('fetches the next page by cursor when the next task is past the rows loaded', async () => {
    const bodies = pagesHandler({
      '': { items: [item('k1'), item('k2', { memo: { id: 'm2', restricted: true } })], nextCursor: 'c2', total: 3 },
      c2: { items: [item('k3')], nextCursor: null },
    })
    const client = newClient()
    const { result } = renderHook(() => useMyTasksQueue(DUE_FIRST, 'k1'), { wrapper: withClient(client) })
    expect(result.current.pending).toBe(true)
    await waitFor(() => {
      expect(result.current.next?.taskId).toBe('k3')
    })
    expect(result.current.pending).toBe(false)
    expect(result.current.position).toBe(1)
    expect(result.current.previous).toBeUndefined()
    expect(bodies.map((b) => b.cursor)).toEqual([undefined, 'c2'])
  })

  it('offers the list’s first actionable task once this one has left the list', async () => {
    pagesHandler({ '': { items: [item('k1', { blocked: 'INACTIVE' }), item('k2')], nextCursor: null, total: 2 } })
    const { result } = renderHook(() => useMyTasksQueue(DUE_FIRST, 'gone'), { wrapper: withClient(newClient()) })
    await waitFor(() => {
      expect(result.current.next?.taskId).toBe('k2')
    })
    expect(result.current.position).toBeUndefined()
  })

  it('asks for nothing without a queue', async () => {
    const bodies = pagesHandler({})
    const { result } = renderHook(() => useMyTasksQueue(null, 'k1'), { wrapper: withClient(newClient()) })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toEqual({ pending: false })
    expect(bodies).toEqual([])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
