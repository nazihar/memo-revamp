// InboxList (redesign E04 T4, design §4.2): what every Inbox table shares, on the kit's DataTable.
import { useQueryClient } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactElement } from 'react'
import { useIntl } from 'react-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listMyTasksInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { BulkRequest, BulkResponse, InboxItem, InboxPage } from '@/api/generated/types.gen'
import { BulkBarAction } from '@/components/page/BulkBar'
import type { DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpContext } from '@/features/auth/step-up-context'
import { PHONE_QUERY } from '@/lib/use-media-query'
import { API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { memoName } from './team'
import { InboxList, SubjectCell, type InboxListProps } from './InboxList'

const task = (over: Partial<InboxItem> = {}): InboxItem => ({
  taskId: 'k1',
  assignedAt: '2026-11-10T09:00:00Z',
  kind: 'DECIDE',
  memo: { id: 'm1', reference: 'M-2026-00042', subject: 'Office lease extension', restricted: false },
  round: 2,
  shared: false,
  stepName: 'Approve',
  action: 'APPROVE',
  watching: false,
  unread: false,
  ...over,
})

const TASKS: InboxItem[] = [
  task(),
  task({
    taskId: 'k2',
    memo: { id: 'm2', reference: 'M-2026-00031', subject: 'Branch generator replacement', restricted: false },
    shared: true,
  }),
  task({ taskId: 'k3', memo: { id: 'm3', reference: null, subject: null, restricted: true }, blocked: 'NO_CLEARANCE' }),
]

/** Below 640 px, as a 390 px phone. */
function asPhone() {
  const real = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const result = real(query)
    if (query === PHONE_QUERY) Object.defineProperty(result, 'matches', { value: true })
    return result
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

/** `GET /inbox/tasks`: [pages] in turn by cursor; each request's query kept. */
function serveTasks(pages: InboxPage[] = [{ items: TASKS, nextCursor: null }]) {
  const requests: URLSearchParams[] = []
  server.use(
    http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, ({ request }) => {
      const query = new URL(request.url).searchParams
      requests.push(query)
      const at = Number(query.get('cursor') ?? '0')
      return HttpResponse.json<InboxPage>(pages[at] ?? { items: [], nextCursor: null })
    }),
  )
  return requests
}

function bulkHandler(respond: (body: BulkRequest) => BulkResponse) {
  const bodies: BulkRequest[] = []
  server.use(
    http.post(`${API_ORIGIN}/api/v1/inbox/bulk`, async ({ request }) => {
      const body = (await request.json()) as BulkRequest
      bodies.push(body)
      return HttpResponse.json<BulkResponse>(respond(body))
    }),
  )
  return bodies
}

/** With the router (the subject is a link), toasts and a step-up that is never needed. */
function renderList(ui: ReactElement) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => ui }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return renderWithProviders(
    <ToastProvider>
      <StepUpContext.Provider value={{ request: () => Promise.resolve(false) }}>
        <RouterProvider router={router} />
      </StepUpContext.Provider>
    </ToastProvider>,
  )
}

/** The table once its rows are in. */
async function loadedTable() {
  await screen.findAllByText(/M-2026-00042/)
  return screen.getByRole('table', { name: 'My tasks' })
}

const columns = (unread?: (item: InboxItem) => boolean): DataTableColumn<InboxItem>[] => [
  {
    id: 'memo',
    header: 'Memo',
    phone: 'title',
    cell: ({ row }) => {
      const item = row.original
      return (
        <SubjectCell
          memoId={item.memo.id}
          subject={item.memo.subject}
          detail={`${item.memo.reference ?? ''} · Round ${String(item.round)}`}
          note={item.shared ? <span>Shared</span> : undefined}
          unread={unread?.(item)}
          restricted={item.memo.restricted ? { badge: <span>Waiting for reassignment</span> } : undefined}
        />
      )
    },
  },
  { id: 'step', header: 'Your action', phone: 'meta', cell: ({ row }) => row.original.stepName },
]

type Props = Partial<InboxListProps<InboxItem>> & { onDone?: () => void }

/** My tasks as a tab would build it: `useShowMore` on the tasks, Claim in bulk, a row menu. */
function Tasks({ onDone, ...props }: Props) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const tasks = useShowMore(
    (limit) => listMyTasksInfiniteOptions({ query: { limit } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  return (
    <InboxList<InboxItem>
      caption="My tasks"
      list={tasks.table}
      columns={columns()}
      getRowId={(item) => item.taskId}
      rowName={(item) => memoName(intl, item.memo)}
      noun="tasks"
      bulk={{
        onDone: async () => {
          onDone?.()
          await queryClient.invalidateQueries({ queryKey: [{ _id: 'listMyTasks' }] })
        },
        actions: ({ selected, busy, perform, nameOf }) => (
          <BulkBarAction
            disabled={busy}
            onClick={() =>
              void perform(
                'CLAIM',
                selected.map((item) => item.taskId),
                Object.fromEntries(selected.map((item) => [item.taskId, nameOf(item)])),
              )
            }
          >
            Claim
          </BulkBarAction>
        ),
      }}
      menu={(item, perform) =>
        item.shared
          ? [
              <ResponsiveMenuItem
                key="claim"
                onSelect={() => void perform('CLAIM', [item.taskId], { [item.taskId]: memoName(intl, item.memo) })}
              >
                Claim
              </ResponsiveMenuItem>,
            ]
          : []
      }
      total={7}
      empty={<EmptyState title="Nothing is waiting for you." />}
      {...props}
    />
  )
}

describe('InboxList', () => {
  it('shows the subject as the memo’s link with its second line and note; a restricted row has no link', async () => {
    serveTasks()
    const { container } = renderList(<Tasks />)
    const table = await loadedTable()
    const link = within(table).getByRole('link', { name: 'Office lease extension' })
    expect(link).toHaveAttribute('href', '/memos/m1')
    expect(within(table).getByRole('row', { name: /Office lease extension/ })).toHaveTextContent(
      'M-2026-00042 · Round 2',
    )
    expect(within(table).getByRole('row', { name: /Branch generator/ })).toHaveTextContent('Shared')
    const restricted = within(table).getByRole('row', { name: /Restricted memo/ })
    expect(within(restricted).queryByRole('link')).not.toBeInTheDocument()
    expect(restricted).toHaveTextContent('Waiting for reassignment')
    expect(restricted).toHaveTextContent('You are no longer cleared to read it.')
    // Still selectable, for Claim and Release.
    expect(within(restricted).getByRole('checkbox', { name: 'Select Restricted memo' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('names each checkbox "Select {name}" and the header’s "Select all {noun}"; the footer counts the selection', async () => {
    const user = userEvent.setup()
    serveTasks()
    renderList(<Tasks />)
    const table = await loadedTable()
    await user.click(
      within(table).getByRole('checkbox', { name: /^Select .*M-2026-00042.* · Office lease extension$/ }),
    )
    expect(screen.getByText('1 of 7 selected')).toBeInTheDocument()
    await user.click(within(table).getByRole('checkbox', { name: 'Select all tasks' }))
    expect(screen.getByText('3 of 7 selected')).toBeInTheDocument()
    expect(screen.getByRole('toolbar', { name: 'Bulk actions' })).toHaveTextContent('3 selected')
  })

  it('runs a bulk action on the selection: the outcome shows, is said politely, and the selection clears', async () => {
    const user = userEvent.setup()
    serveTasks()
    const bodies = bulkHandler((body) => ({
      results: body.ids.map((id) => ({ id, outcome: id === 'k2' ? 'CHANGED' : 'OK' })),
    }))
    const onDone = vi.fn()
    renderList(<Tasks onDone={onDone} />)
    const table = await loadedTable()
    await user.click(
      within(table).getByRole('checkbox', { name: /^Select .*M-2026-00042.* · Office lease extension$/ }),
    )
    await user.click(
      within(table).getByRole('checkbox', { name: /^Select .*M-2026-00031.* · Branch generator replacement$/ }),
    )
    await user.click(
      within(screen.getByRole('toolbar', { name: 'Bulk actions' })).getByRole('button', { name: 'Claim' }),
    )

    await waitFor(() => {
      expect(onDone).toHaveBeenCalled()
    })
    expect(bodies[0]).toEqual({ action: 'CLAIM', ids: ['k1', 'k2'] })
    const summary = '1 claimed · 1 not changed: it was decided or moved meanwhile'
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent(summary)
    expect(screen.getByRole('list', { name: 'Not done' })).toHaveTextContent(
      /M-2026-00031.* · Branch generator replacement: Not changed: it was decided or moved meanwhile/,
    )
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(within(table).getByRole('checkbox', { name: 'Select all tasks' })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('list', { name: 'Not done' })).not.toBeInTheDocument()
  })

  it('passes the ⋯ menu’s items through, and leaves out the menu of a row with none', async () => {
    const user = userEvent.setup()
    serveTasks()
    renderList(<Tasks />)
    const table = await loadedTable()
    expect(
      within(table).queryByRole('button', { name: /^More actions for .*M-2026-00042.* · Office lease extension$/ }),
    ).not.toBeInTheDocument()
    await user.click(
      within(table).getByRole('button', { name: /^More actions for .*M-2026-00031.* · Branch generator replacement$/ }),
    )
    expect(await screen.findByRole('menuitem', { name: 'Claim' })).toBeInTheDocument()
  })

  it('runs a row menu’s action on that row alone, with its outcome above the list', async () => {
    const user = userEvent.setup()
    serveTasks()
    const bodies = bulkHandler((body) => ({ results: body.ids.map((id) => ({ id, outcome: 'OK' })) }))
    renderList(<Tasks />)
    const table = await loadedTable()
    await user.click(
      within(table).getByRole('button', { name: /^More actions for .*M-2026-00031.* · Branch generator replacement$/ }),
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Claim' }))
    await waitFor(() => {
      expect(bodies).toEqual([{ action: 'CLAIM', ids: ['k2'] }])
    })
    expect(await screen.findByText('1 claimed', { selector: 'p' })).toBeInTheDocument()
  })

  it('asks for 50 rows a batch and shows more by cursor', async () => {
    const user = userEvent.setup()
    const requests = serveTasks([
      { items: TASKS.slice(0, 2), nextCursor: '1' },
      { items: TASKS.slice(2), nextCursor: null },
    ])
    renderList(<Tasks />)
    const table = await loadedTable()
    expect(requests[0]?.get('limit')).toBe('50')
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(4)
    })
    expect(requests[1]?.get('cursor')).toBe('1')
  })

  it('on a phone asks for 25, keeps the checkboxes behind Select, and shows the dark bar once a row is chosen', async () => {
    asPhone()
    const user = userEvent.setup()
    const requests = serveTasks()
    const { container } = renderList(<Tasks />)
    const list = await screen.findByRole('list', { name: 'My tasks' })
    expect(requests[0]?.get('limit')).toBe('25')
    expect(within(list).queryByRole('checkbox')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    await user.click(within(list).getByRole('checkbox', { name: /^Select .*M-2026-00042.* · Office lease extension$/ }))
    expect(screen.getByRole('toolbar', { name: 'Bulk actions' })).toHaveTextContent('1 selected')
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(within(list).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('marks an unread row with a dot, a semibold subject and "Unread: " in the link’s name', async () => {
    serveTasks()
    renderList(<Tasks columns={columns((item) => item.taskId === 'k1')} />)
    const table = await loadedTable()
    const link = within(table).getByRole('link', { name: 'Unread: Office lease extension' })
    expect(link).toHaveClass('font-semibold')
    expect(link.previousElementSibling).toHaveAttribute('aria-hidden', 'true')
    expect(link.previousElementSibling).toHaveClass('rounded-full')
    expect(within(table).getByRole('link', { name: 'Branch generator replacement' })).toHaveClass('font-medium')
  })

  it('shows skeleton rows while loading, then the tab’s empty state', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
        return HttpResponse.json<InboxPage>({ items: [], nextCursor: null })
      }),
    )
    const { container } = renderList(<Tasks />)
    expect(await screen.findByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(container.querySelectorAll('tbody[aria-hidden="true"] tr')).toHaveLength(5)
    expect(await screen.findByText('Nothing is waiting for you.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('with filters on and nothing found, says so and offers Clear filters', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, () => HttpResponse.json<InboxPage>({ items: [], nextCursor: null })),
    )
    const onClear = vi.fn()
    renderList(<Tasks filters={{ active: true, title: 'No task matches.', onClear }} />)
    expect(await screen.findByText('No task matches.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClear).toHaveBeenCalled()
  })

  it('without bulk actions has no checkboxes; the note is the footer', async () => {
    serveTasks()
    renderList(<Tasks bulk={undefined} note="Newest first" />)
    const table = await loadedTable()
    expect(within(table).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByText('Newest first')).toBeInTheDocument()
  })
})
