// The Inbox's memo lists and Waiting for you's new filters (2026-12-14): Drafts, Ongoing and Ended from
// `POST /inbox/memos/query`, their filters in the address and the words in the fragment and the body only; the bell;
// the memos sent back above the tasks; Asks you to and From.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { InboxItem, InboxPage, InboxQuery, MemoListQuery, MyMemoItem, MyMemoPage } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const memo = (over: Partial<MyMemoItem> = {}): MyMemoItem => ({
  id: 'm1',
  reference: 'M-2026-00042',
  subject: 'Office lease extension',
  type: { id: 'ty1', name: 'Credit proposal' },
  status: 'IN_REVIEW',
  round: 1,
  part: 'APPROVER',
  waiting: true,
  mentioned: false,
  initiator: { id: 'p9', name: 'Meghna Rahman' },
  holders: [{ id: 'p1', name: 'Demo Head of Credit' }],
  stepName: 'Approve',
  updatedAt: '2026-12-10T09:00:00Z',
  watching: false,
  authored: false,
  unread: false,
  ...over,
})

/** `POST /inbox/memos/query`, answering [answer] and keeping each body. */
function memosHandler(answer: (body: MemoListQuery) => MyMemoPage) {
  const bodies: MemoListQuery[] = []
  server.use(
    http.post(`${API_ORIGIN}/api/v1/inbox/memos/query`, async ({ request }) => {
      const body = (await request.json()) as MemoListQuery
      bodies.push(body)
      return HttpResponse.json<MyMemoPage>(answer(body))
    }),
  )
  return bodies
}

/** Every request's URL, to check that no word reaches one. */
function recordUrls() {
  const urls: string[] = []
  server.events.on('request:start', ({ request }) => {
    urls.push(request.url)
  })
  return urls
}

const page = (items: MyMemoItem[]): MyMemoPage => ({ items, nextCursor: null, total: items.length })

beforeEach(() => {
  server.events.removeAllListeners()
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.get(`${API_ORIGIN}/api/v1/memo-types`, () => HttpResponse.json([])),
  )
})

describe('ongoing', () => {
  it('lists every memo the reader has a part in, with their part, where it is now and the bell', async () => {
    const user = userEvent.setup()
    const watched: string[] = []
    server.use(
      http.put(`${API_ORIGIN}/api/v1/memos/:id/watch`, ({ params }) => {
        watched.push(String(params.id))
        return HttpResponse.json({ watching: true, reason: 'MANUAL' })
      }),
    )
    const bodies = memosHandler((body) =>
      body.view === 'ONGOING'
        ? page([
            memo(),
            memo({
              id: 'm2',
              reference: 'M-2026-00031',
              subject: 'Branch generator replacement',
              part: 'INITIATOR',
              waiting: false,
              authored: true,
              watching: true,
              lastAction: 'SUBMIT',
              lastActionAt: '2026-12-08T09:00:00Z',
              initiator: null,
            }),
            memo({
              id: 'm3',
              reference: 'M-2026-00050',
              subject: 'Vendor onboarding',
              status: 'RETURNED',
              part: 'APPROVER',
              waiting: false,
              lastAction: 'RETURN',
              lastActionAt: '2026-12-09T09:00:00Z',
            }),
          ])
        : page([]),
    )
    const { container } = renderRoute('/inbox?tab=progress')

    const table = await screen.findByRole('table', { name: 'Ongoing' })
    await within(table).findByRole('link', { name: 'Office lease extension' })
    expect(bodies.find((b) => b.view === 'ONGOING')).toEqual({ view: 'ONGOING', limit: 50 })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent(/Decider.*Waiting for you.*In review.*Approve: Demo Head of Credit/)
    expect(rows[1]).toHaveTextContent(/You started it.*You sent it · 8 Dec/)
    expect(rows[2]).toHaveTextContent(/You returned it · 9 Dec.*Returned.*Sent back to Meghna Rahman/)
    // The bell on others' memos; authors always follow, so none on theirs.
    expect(within(rows[1]!).queryByRole('button', { name: /^Watch / })).toBeNull()
    const bell = within(rows[0]!).getByRole('button', { name: /^Watch .*M-2026-00042.* · Office lease extension$/ })
    expect(bell).toHaveAttribute('aria-pressed', 'false')
    await expectNoA11yViolations(container)

    await user.click(bell)
    await waitFor(() => {
      expect(watched).toEqual(['m1'])
    })
    expect(await screen.findByText('You’ll get this memo’s updates.')).toBeInTheDocument()
  })

  it('keeps Your part, Status and Updates in the address and the words in the fragment and the body only', async () => {
    const user = userEvent.setup()
    const urls = recordUrls()
    const bodies = memosHandler((body) => (body.q === 'nothing' ? page([]) : page([memo()])))
    const { router } = renderRoute('/inbox?tab=progress')
    await screen.findByRole('link', { name: 'Office lease extension' })

    await user.click(screen.getByRole('button', { name: 'Your part' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Your part' })).getByRole('radio', { name: 'I decided' }),
    )
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'progress', part: 'decided' })
    })
    await user.click(screen.getByRole('button', { name: 'Updates' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Updates' })).getByRole('radio', { name: 'Not watching' }),
    )
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'progress', part: 'decided', updates: 'off' })
    })
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ view: 'ONGOING', limit: 50, parts: ['DECIDED'], watching: false })
    })

    await user.type(screen.getByRole('searchbox', { name: 'Search memos' }), 'nothing')
    await waitFor(() => {
      expect(bodies.at(-1)?.q).toBe('nothing')
    })
    expect(router.state.location.hash).toBe('q=nothing')
    expect(urls.some((u) => u.includes('nothing'))).toBe(false)
    expect(await screen.findByText('Nothing matches.')).toBeInTheDocument()
  })
})

describe('ended and drafts', () => {
  it('asks Ended for its outcomes and when they ended, and Drafts for who started them', async () => {
    const user = userEvent.setup()
    const bodies = memosHandler(() =>
      page([
        memo({
          status: 'APPROVED',
          waiting: false,
          endedAt: '2026-12-11T10:00:00Z',
          lastAction: 'APPROVE',
          lastActionAt: '2026-12-11T09:00:00Z',
        }),
      ]),
    )
    const first = renderRoute('/inbox?tab=done&outcome=rejected,approved&ended=90')
    const table = await screen.findByRole('table', { name: 'Ended' })
    await within(table).findByRole('link', { name: 'Office lease extension' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(/You approved it.*Approved/)
    expect(bodies.at(-1)).toEqual({
      view: 'ENDED',
      limit: 50,
      statuses: ['APPROVED', 'REJECTED'],
      endedWithinDays: 90,
    })
    expect(screen.getByRole('button', { name: /^Outcome: Approved.+Rejected$/ })).toBeInTheDocument()
    first.unmount()

    const second = renderRoute('/inbox?tab=drafts')
    await screen.findByRole('table', { name: 'Drafts' })
    await user.click(screen.getByRole('button', { name: 'Started by' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Started by' })).getByRole('radio', {
        name: 'Someone else, you co-write it',
      }),
    )
    await waitFor(() => {
      expect(second.router.state.location.search).toEqual({ tab: 'drafts', by: 'others' })
    })
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ view: 'DRAFTS', limit: 50, parts: ['COAUTHORED'] })
    })
  })
})

describe('discarded drafts (owner’s update 29)', () => {
  it('are behind a link on Drafts with how many there are; their author restores one, and a co-author cannot', async () => {
    const user = userEvent.setup()
    let gone = [
      memo({
        id: 'd1',
        reference: null,
        subject: 'Old printer lease',
        status: 'DISCARDED',
        part: 'INITIATOR',
        initiator: null,
        waiting: false,
        endedAt: '2026-12-11T09:00:00Z',
      }),
      memo({
        id: 'd2',
        reference: null,
        subject: 'Canteen vendor',
        status: 'DISCARDED',
        part: 'COAUTHOR',
        waiting: false,
      }),
    ]
    memosHandler((body) => (body.view === 'DISCARDED' ? page(gone) : page([])))
    server.use(
      http.post(`${API_ORIGIN}/api/v1/memos/d1/restore`, () => {
        gone = gone.slice(1)
        return HttpResponse.json({ id: 'd1', status: 'DRAFT' })
      }),
    )
    const { container, router } = renderRoute('/inbox?tab=drafts')
    await user.click(await screen.findByRole('link', { name: 'Discarded drafts (2)' }))
    expect(router.state.location.search).toEqual({ tab: 'drafts', show: 'discarded' })

    const table = await screen.findByRole('table', { name: 'Discarded drafts' })
    await within(table).findByRole('link', { name: 'Old printer lease' })
    expect(within(table).getByRole('columnheader', { name: 'Discarded' })).toBeInTheDocument()
    expect(within(table).queryByRole('button', { name: 'Restore Canteen vendor' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(table).getByRole('button', { name: 'Restore Old printer lease' }))
    expect(await screen.findByText('Restored. It is in your drafts again.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Old printer lease' })).not.toBeInTheDocument()
    })
    await user.click(screen.getByRole('link', { name: 'Back to Drafts' }))
    expect(await screen.findByRole('link', { name: 'Discarded drafts (1)' })).toBeInTheDocument()
  })
})

describe('waiting for you', () => {
  const task = (over: Partial<InboxItem> = {}): InboxItem => ({
    taskId: 'k1',
    assignedAt: '2026-11-10T09:00:00Z',
    kind: 'DECIDE',
    memo: { id: 'm1', reference: 'M-2026-00042', subject: 'Office lease extension', restricted: false },
    round: 1,
    shared: false,
    stepName: 'Approve',
    action: 'APPROVE',
    watching: false,
    unread: false,
    from: { id: 'p7', name: 'Rahim Uddin' },
    ...over,
  })

  function tasksHandler() {
    const bodies: InboxQuery[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, async ({ request }) => {
        bodies.push((await request.json()) as InboxQuery)
        return HttpResponse.json<InboxPage>({ items: [task()], nextCursor: null, total: 1 })
      }),
    )
    return bodies
  }

  const returned = memo({
    id: 'm5',
    reference: 'M-2026-00060',
    subject: 'Fleet renewal',
    status: 'RETURNED',
    part: 'INITIATOR',
    authored: true,
    waiting: true,
    returned: { at: '2026-12-12T09:00:00Z', by: { id: 'p2', name: 'Demo Credit Officer' }, remark: 'Add the quotes' },
  })

  /** The data rows of Waiting for you, by subject. */
  async function subjects() {
    const table = await screen.findByRole('table', { name: 'Waiting for you' })
    return within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).queryAllByRole('link')[0]?.textContent)
  }

  it('lists a memo sent back as a row of the same list: Change and resubmit, Returned to you, who and when', async () => {
    tasksHandler()
    const bodies = memosHandler((body) => (body.view === 'RETURNED' ? page([returned]) : page([])))
    const { container } = renderRoute('/inbox')

    // Due first: neither has a due time, so the earlier one comes first (the task came on 10 Nov).
    await waitFor(async () => {
      expect(await subjects()).toEqual(['Office lease extension', 'Fleet renewal'])
    })
    const row = screen.getAllByRole('row').find((r) => within(r).queryByRole('link', { name: 'Fleet renewal' }))!
    expect(row).toHaveTextContent(
      /M-2026-00060.*Change and resubmit.*Returned to you.*Demo Credit Officer.*No due date/,
    )
    expect(within(row).getByRole('link', { name: 'Fleet renewal' })).toHaveAttribute('href', '/memos/m5')
    // No task to claim, and its author always follows it: no ⋯ menu.
    expect(within(row).queryByRole('button', { name: /^More actions for/ })).toBeNull()
    expect(screen.queryByRole('region', { name: /Sent back to you/ })).toBeNull()
    expect(bodies[0]).toEqual({ view: 'RETURNED', limit: 100 })
    await expectNoA11yViolations(container)
  })

  it('narrows by Asks you to and From, and Change and resubmit alone lists only the memos sent back', async () => {
    const user = userEvent.setup()
    const tasks = tasksHandler()
    memosHandler((body) => (body.view === 'RETURNED' ? page([returned]) : page([])))
    const { router } = renderRoute('/inbox')
    await screen.findByRole('link', { name: 'Fleet renewal' })

    // From lists who sent a memo back too; the memo sent back stays with its sender.
    await user.click(screen.getByRole('button', { name: 'From' }))
    const from = await screen.findByRole('dialog', { name: 'From' })
    expect(within(from).getByRole('radio', { name: 'Demo Credit Officer' })).toBeInTheDocument()
    await user.click(within(from).getByRole('radio', { name: 'Rahim Uddin' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', from: 'p7' })
    })
    await waitFor(() => {
      expect(tasks.at(-1)).toEqual({ sort: 'DUE', limit: 50, from: 'p7' })
    })
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Fleet renewal' })).toBeNull()
    })

    await router.navigate({ to: '/inbox', search: { tab: 'tasks', ask: 'approve' } })
    await waitFor(() => {
      expect(tasks.at(-1)).toEqual({ sort: 'DUE', limit: 50, actions: ['APPROVE'] })
    })
    expect(screen.queryByRole('link', { name: 'Fleet renewal' })).toBeNull()

    await router.navigate({ to: '/inbox', search: { tab: 'tasks', ask: 'resubmit' } })
    await waitFor(async () => {
      expect(await subjects()).toEqual(['Fleet renewal'])
    })
  })

  it('says "Nothing matches." when only Change and resubmit is asked for and nothing is sent back', async () => {
    const user = userEvent.setup()
    tasksHandler()
    memosHandler(() => page([]))
    const { container, router } = renderRoute('/inbox?tab=tasks&ask=resubmit')

    expect(await screen.findByText('Nothing matches.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Office lease extension' })).toBeNull()
    await expectNoA11yViolations(container)
    // Clear filters is in the toolbar and in the empty state's words.
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' }).at(-1)!)
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks' })
    })
    expect(await screen.findByRole('table', { name: 'Waiting for you' })).toBeInTheDocument()
  })
})
