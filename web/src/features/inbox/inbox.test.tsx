import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type {
  BoxItem,
  BoxPage,
  BulkRequest,
  BulkResponse,
  InboxItem,
  InboxPage,
  InboxQuery,
  MyActionsResponse,
  PreferenceView,
  TeamPage,
  TeamTask,
  WatchingPage,
  WatchSettings,
} from '@/api/generated/types.gen'
import { useVisit } from '@/features/memo/since/useVisit'
import { PREFERENCE_KEYS } from '@/lib/preferences'
import { accessHandler, API_ORIGIN, inboxSummaryHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import {
  inboxSearch,
  parseInboxSearch,
  sentStatusOf,
  teamStatusOf,
  typeParam,
  typesOf,
  wordsHash,
  wordsOf,
} from './inbox-params'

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
  ...over,
})

const tasks: InboxPage = {
  items: [
    task(),
    task({
      taskId: 'k2',
      memo: { id: 'm2', reference: 'M-2026-00031', subject: 'Branch generator replacement', restricted: false },
      shared: true,
    }),
    task({ taskId: 'k3', memo: { id: 'm3', reference: null, subject: null, restricted: true } }),
  ],
  nextCursor: null,
}

const teamTask = (over: Partial<TeamTask> = {}): TeamTask => ({
  taskId: 't1',
  memo: { id: 'm1', reference: 'M-2026-00042', subject: 'Office lease extension', restricted: false },
  holder: { id: 'p1', name: 'Demo Head of Credit' },
  unit: { id: 'u1', name: 'Credit Division' },
  stepName: 'Approve · step 1',
  assignedAt: '2026-11-10T09:00:00Z',
  dueAt: '2099-11-20T16:00:00Z',
  overdue: false,
  ageWorkingDays: 3,
  ...over,
})

const team: TeamPage = {
  // Not in due order, as no server sends them: the page keeps the server's order (no client-side sort).
  items: [
    teamTask(),
    teamTask({
      taskId: 't3',
      memo: { id: 'm9', reference: null, subject: null, restricted: true },
      holder: { id: 'p3', name: 'Demo Credit Analyst' },
      stepName: 'Opinion',
      dueAt: null,
      ageWorkingDays: 1,
    }),
    teamTask({
      taskId: 't2',
      memo: { id: 'm2', reference: 'M-2026-00031', subject: 'Branch generator replacement', restricted: false },
      holder: { id: 'p2', name: 'Demo Credit Officer' },
      stepName: 'Approve · step 2',
      dueAt: '2026-11-12T16:00:00Z',
      overdue: true,
      ageWorkingDays: 6,
    }),
  ],
  nextCursor: null,
  total: 7,
  overdue: 3,
  units: [
    { id: 'u1', name: 'Credit Division' },
    { id: 'u2', name: 'Retail Banking' },
  ],
}

/** Every request's URL, to see what the page asked for. */
function recordUrls(path: string) {
  const urls: URL[] = []
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url)
    if (url.pathname === path) urls.push(url)
  })
  return urls
}

/** `POST /inbox/bulk`, answering with [respond] and keeping each body. */
function bulkHandler(respond: (body: BulkRequest) => BulkResponse | Response) {
  const bodies: BulkRequest[] = []
  server.use(
    http.post(`${API_ORIGIN}/api/v1/inbox/bulk`, async ({ request }) => {
      const body = (await request.json()) as BulkRequest
      bodies.push(body)
      const answer = respond(body)
      return answer instanceof Response ? answer : HttpResponse.json<BulkResponse>(answer)
    }),
  )
  return bodies
}

const teamHandler = (page: TeamPage = team) =>
  http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json<TeamPage>(page))

beforeEach(() => {
  server.events.removeAllListeners()
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, () => HttpResponse.json<InboxPage>(tasks)),
  )
})

const box = (over: Partial<BoxItem> = {}): BoxItem => ({
  id: 'm1',
  reference: 'M-2026-00042',
  subject: 'Office lease extension',
  status: 'IN_REVIEW',
  round: 2,
  holders: [{ id: 'p1', name: 'Demo Head of Credit' }],
  updatedAt: '2026-11-16T14:20:00Z',
  ...over,
})

/** `GET /memos?box=…`, answering each box from [pages] by its cursor (none: the first page). */
function boxHandler(pages: Record<string, BoxPage>) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/memos`, ({ request }) => {
      const query = new URL(request.url).searchParams
      const page = pages[`${query.get('box') ?? ''}:${query.get('cursor') ?? ''}`]
      return HttpResponse.json<BoxPage>(page ?? { items: [], nextCursor: null })
    }),
  )
}

const actionCounts: MyActionsResponse = {
  tab: 'MINE',
  counts: { mine: 3, toVerify: 2, contributing: 1 },
  keys: [],
  items: [],
  nextCursor: null,
}

describe('the frame', () => {
  it('shows the tabs segmented in the board’s order, each an address, without Team or My actions by default', async () => {
    const user = userEvent.setup()
    boxHandler({})
    const { container, router } = renderRoute('/inbox')

    expect(await screen.findByRole('heading', { level: 1, name: 'Inbox' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Memos waiting for you, and the memos you write.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')
    await screen.findByRole('link', { name: /Office lease extension/ })
    const list = screen.getByRole('tablist', { name: 'Inbox' })
    expect(list).toHaveAttribute('data-look', 'segmented')
    expect(
      within(list)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['My tasks', 'Drafts', 'Sent', 'Closed', 'Watching'])
    expect(screen.getByRole('tab', { name: 'My tasks' })).toHaveAttribute('aria-selected', 'true')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Drafts' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'drafts' })
    })
    expect(await screen.findByText('You have no drafts.')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'My tasks' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks' })
    })
  })

  it('names a tab with its count, and adds Team last for people with a team view', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/actions`, () => HttpResponse.json<MyActionsResponse>(actionCounts)),
      teamHandler(),
    )
    renderRoute('/inbox')

    // What waits for the person: to do and to verify, as before.
    const actions = await screen.findByRole('tab', { name: 'My actions, 5' }, { timeout: 5000 })
    expect(actions).toHaveTextContent('My actions5')
    await screen.findByRole('tab', { name: 'Team' })
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label') ?? t.textContent)).toEqual([
      'My tasks',
      'My actions, 5',
      'Drafts',
      'Sent',
      'Closed',
      'Watching',
      'Team',
    ])
  })

  it('names My tasks with the open tasks from the summary, the sidebar badge’s figure', async () => {
    server.use(inboxSummaryHandler({ tasks: 8 }))
    renderRoute('/inbox')
    const tab = await screen.findByRole('tab', { name: 'My tasks, 8' }, { timeout: 5000 })
    expect(tab).toHaveTextContent('My tasks8')
  })

  it('shows the tabs as pills on phones', async () => {
    media.phone = true
    const { container } = renderRoute('/inbox')
    await screen.findByRole('link', { name: /Office lease extension/ }, { timeout: 5000 })
    expect(screen.getByRole('tablist', { name: 'Inbox' })).toHaveAttribute('data-look', 'pills')
    await expectNoA11yViolations(container)
  })

  it('opens the Dashboard’s links as before', async () => {
    const sorts: unknown[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, async ({ request }) => {
        sorts.push(((await request.json()) as InboxQuery).sort)
        return HttpResponse.json<InboxPage>(tasks)
      }),
    )
    const first = renderRoute('/inbox?tab=tasks&sort=due')
    await screen.findByRole('link', { name: /Office lease extension/ }, { timeout: 5000 })
    expect(first.router.state.location.search).toEqual({ tab: 'tasks', sort: 'due' })
    expect(sorts).toEqual(['DUE'])
    first.unmount()

    const teams = recordUrls('/api/v1/inbox/team')
    server.use(teamHandler())
    const second = renderRoute('/inbox?tab=team&unit=u1&status=overdue')
    expect(await screen.findByRole('tab', { name: 'Team', selected: true }, { timeout: 5000 })).toBeInTheDocument()
    expect(second.router.state.location.search).toEqual({ tab: 'team', unit: 'u1', status: 'overdue' })
    await waitFor(() => {
      const last = teams.at(-1)
      expect([last?.searchParams.get('unit'), last?.searchParams.get('status')]).toEqual(['u1', 'overdue'])
    })
  })

  it('says what the Team tab is for when it is opened by its address without a team view', async () => {
    renderRoute('/inbox?tab=team')
    expect(
      await screen.findByText(
        'The team view is for unit heads and people given it. You do not oversee a unit.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('tabpanel', { name: 'Team' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Team' })).not.toBeInTheDocument()
  })
})

describe('drafts, sent and closed', () => {
  it('shows Sent as a table with Memo, Status, With and Updated, and Show more by cursor', async () => {
    const user = userEvent.setup()
    const urls = recordUrls('/api/v1/memos')
    boxHandler({
      'sent:': {
        items: [
          box(),
          box({
            id: 'm2',
            reference: 'CR/2026-27/0042',
            subject: 'Term loan, Delta Textiles',
            round: 1,
            holders: [],
            withForum: 'Management Credit Committee',
          }),
        ],
        nextCursor: 'c2',
      },
      'sent:c2': {
        items: [box({ id: 'm3', subject: 'Branch generator replacement', status: 'RETURNED', holders: [] })],
        nextCursor: null,
      },
    })
    const { container } = renderRoute('/inbox?tab=sent')

    const table = await screen.findByRole('table', { name: 'Sent' }, { timeout: 5000 })
    await within(table).findByRole('link', { name: 'Office lease extension' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Memo', 'Status', 'With', 'Updated'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(within(rows[0]!).getByRole('link', { name: 'Office lease extension' })).toHaveAttribute('href', '/memos/m1')
    expect(rows[0]).toHaveTextContent(/M-2026-00042.? · Round 2/)
    expect(within(rows[0]!).getByText('In review')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('Demo Head of Credit')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('With the Management Credit Committee')).toBeInTheDocument()
    // Nobody to choose: a list of memos to open, not to act on.
    expect(within(table).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(urls.map((u) => [u.searchParams.get('box'), u.searchParams.get('limit')])).toEqual([['sent', '50']])
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await within(table).findByRole('link', { name: 'Branch generator replacement' })).toBeInTheDocument()
    expect(urls.at(-1)?.searchParams.get('cursor')).toBe('c2')
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('shows each memo as a card on phones, 25 at a time', async () => {
    media.phone = true
    const urls = recordUrls('/api/v1/memos')
    boxHandler({ 'sent:': { items: [box()], nextCursor: null } })
    renderRoute('/inbox?tab=sent')

    const cards = await screen.findByRole('list', { name: 'Sent' }, { timeout: 5000 })
    const card = within(cards).getByRole('listitem')
    expect(within(card).getByRole('link', { name: 'Office lease extension' })).toBeInTheDocument()
    expect(within(card).getByText('In review')).toBeInTheDocument()
    expect(within(card).getByText(/M-2026-00042/)).toBeInTheDocument()
    expect(within(card).getByText('Demo Head of Credit')).toBeInTheDocument()
    expect(within(card).queryByText(/Round/)).not.toBeInTheDocument()
    expect(urls.map((u) => u.searchParams.get('limit'))).toEqual(['25'])
  })

  it('filters Sent by All, Returned and In review, kept in the address and asked of the server', async () => {
    const user = userEvent.setup()
    const asked: (string | null)[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos`, ({ request }) => {
        const status = new URL(request.url).searchParams.get('status')
        asked.push(status)
        const items =
          status === 'RETURNED'
            ? [box({ id: 'r1', subject: 'Branch network risk review', status: 'RETURNED', holders: [] })]
            : status === 'IN_REVIEW'
              ? [box()]
              : [box(), box({ id: 'r1', subject: 'Branch network risk review', status: 'RETURNED', holders: [] })]
        return HttpResponse.json<BoxPage>({ items, nextCursor: null })
      }),
    )
    // The Returned tile's link on Home.
    const { container, router } = renderRoute('/inbox?tab=sent&status=RETURNED')
    const filter = await screen.findByRole('tablist', { name: 'Which memos' }, { timeout: 5000 })
    expect(
      within(filter)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['All', 'Returned', 'In review'])
    expect(within(filter).getByRole('tab', { name: 'Returned' })).toHaveAttribute('aria-selected', 'true')
    const table = await screen.findByRole('table', { name: 'Sent' })
    await within(table).findByRole('link', { name: 'Branch network risk review' })
    expect(within(table).queryByRole('link', { name: 'Office lease extension' })).toBeNull()
    expect(asked).toEqual(['RETURNED'])
    await expectNoA11yViolations(container)

    await user.click(within(filter).getByRole('tab', { name: 'In review' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'sent', status: 'IN_REVIEW' })
    })
    expect(
      await within(screen.getByRole('table', { name: 'Sent' })).findByRole('link', { name: 'Office lease extension' }),
    ).toBeInTheDocument()

    await user.click(within(filter).getByRole('tab', { name: 'All' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'sent' })
    })
    await waitFor(() => {
      expect(asked).toEqual(['RETURNED', 'IN_REVIEW', null])
    })
  })

  it('says none is back with you when no memo was returned', async () => {
    boxHandler({})
    renderRoute('/inbox?tab=sent&status=RETURNED')
    expect(await screen.findByText('None of your memos is back with you.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(
      screen.getByText('A memo returned to you for changes appears here until you resubmit it.'),
    ).toBeInTheDocument()
  })

  it('says what each box holds when it is empty, with New memo where it helps', async () => {
    boxHandler({})
    const drafts = renderRoute('/inbox?tab=drafts')
    expect(await screen.findByText('You have no drafts.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Memos you start but have not submitted yet appear here.')).toBeInTheDocument()
    expect(within(screen.getByRole('tabpanel')).getByRole('link', { name: 'New memo' })).toHaveAttribute(
      'href',
      '/memos/new',
    )
    drafts.unmount()

    renderRoute('/inbox?tab=closed')
    expect(await screen.findByText('No closed memos yet.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Approved, rejected and withdrawn memos you wrote end up here.')).toBeInTheDocument()
    expect(within(screen.getByRole('tabpanel')).queryByRole('link', { name: 'New memo' })).not.toBeInTheDocument()
  })
})

describe('the address', () => {
  it('keeps each tab’s own parameters, well formed, and drops the rest', () => {
    expect(parseInboxSearch({})).toEqual({})
    expect(parseInboxSearch({ tab: 'nope', sort: 'due' })).toEqual({ sort: 'due' })
    expect(parseInboxSearch({ tab: 'tasks', sort: 'oldest', due: 'soon', task: 'k1', unit: 'u1' })).toEqual({
      tab: 'tasks',
      sort: 'oldest',
      due: 'soon',
      task: 'k1',
    })
    // The old order by assignment is newest first.
    expect(parseInboxSearch({ sort: 'assigned' })).toEqual({ sort: 'newest' })
    expect(parseInboxSearch({ sort: 'later', due: 'tomorrow', task: 'not an id' })).toEqual({})
    expect(parseInboxSearch({ tab: 'sent', status: 'RETURNED', sort: 'due' })).toEqual({
      tab: 'sent',
      status: 'RETURNED',
    })
    expect(parseInboxSearch({ tab: 'sent', status: 'overdue' })).toEqual({ tab: 'sent' })
    expect(parseInboxSearch({ tab: 'team', status: 'overdue', unit: 'u1', person: 'p1', list: 'verify' })).toEqual({
      tab: 'team',
      status: 'overdue',
      unit: 'u1',
      person: 'p1',
    })
    expect(parseInboxSearch({ tab: 'team', status: 'RETURNED', unit: '../x' })).toEqual({ tab: 'team' })
    expect(parseInboxSearch({ tab: 'actions', list: 'involved' })).toEqual({ tab: 'actions', list: 'involved' })
    expect(parseInboxSearch({ tab: 'actions', list: 'mine' })).toEqual({ tab: 'actions' })
    expect(parseInboxSearch({ tab: 'watching', sort: 'due' })).toEqual({ tab: 'watching' })
  })

  it('keeps memo types comma-separated, well formed, once each, at most ten', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `t${String(i)}`)
    expect(parseInboxSearch({ type: 't1,t2,t1, t3,bad id' })).toEqual({ type: 't1,t2,t3' })
    expect(parseInboxSearch({ type: ['t1', 't2'] })).toEqual({ type: 't1,t2' })
    expect(parseInboxSearch({ type: 42 })).toEqual({ type: '42' })
    expect(typesOf(parseInboxSearch({ type: ids.join(',') }))).toEqual(ids.slice(0, 10))
    expect(typeParam(['t2', 't1'])).toBe('t2,t1')
    expect(typeParam([])).toBeUndefined()
  })

  it('builds a tab’s address and reads its filters', () => {
    expect(inboxSearch('tasks')).toEqual({ tab: 'tasks' })
    expect(inboxSearch('team', { unit: 'u2', status: 'overdue', type: 't1' })).toEqual({
      tab: 'team',
      unit: 'u2',
      status: 'overdue',
    })
    expect(teamStatusOf({ tab: 'team' })).toBe('pending')
    expect(teamStatusOf({ tab: 'team', status: 'overdue' })).toBe('overdue')
    expect(sentStatusOf({ tab: 'sent', status: 'IN_REVIEW' })).toBe('IN_REVIEW')
    expect(sentStatusOf({ tab: 'team', status: 'overdue' })).toBeUndefined()
  })

  it('reads My tasks’ words from the fragment, never the query string', () => {
    expect(parseInboxSearch({ q: 'Meghna' })).toEqual({})
    expect(wordsOf('#q=Meghna%20bridge')).toBe('Meghna bridge')
    expect(wordsOf('q=%20%20')).toBeUndefined()
    expect(wordsOf('')).toBeUndefined()
    expect(wordsOf(`q=${'a'.repeat(250)}`)).toHaveLength(200)
    expect(wordsHash(' Meghna bridge ')).toBe('q=Meghna%20bridge')
    expect(wordsHash('')).toBe('')
  })

  it('has the two Inbox preference keys beside the theme, the language and the sidebar', () => {
    expect(Object.values(PREFERENCE_KEYS)).toEqual([
      'memo.theme',
      'memo.locale',
      'memo.sidebar',
      'memo.readingPane',
      'memo.nextTask',
      'memo.editorNote',
    ])
  })
})

describe('my tasks', () => {
  const ME = signedInSession().user!.id
  const DAY_MS = 86_400_000
  const at = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString()

  const board: InboxPage = {
    items: [
      task({
        memo: {
          id: 'm1',
          reference: 'M-2026-00042',
          subject: 'Office lease extension',
          restricted: false,
          type: { id: 'ty1', name: 'Credit proposal' },
        },
        round: 2,
        stepName: 'Approve · step 2',
        from: { id: 'p5', name: 'Meghna Rahman' },
        actingFor: { id: 'p9', name: 'Rahim Uddin' },
        dueAt: at(-3),
      }),
      task({
        taskId: 'k2',
        memo: {
          id: 'm2',
          reference: 'M-2026-00031',
          subject: 'Branch generator replacement',
          restricted: false,
          type: { id: 'ty2', name: 'Procurement' },
        },
        action: 'GIVE_OPINION',
        kind: 'OPINION',
        stepName: 'Opinion',
        shared: true,
        dueAt: at(0.5),
      }),
      task({
        taskId: 'k3',
        memo: { id: 'm3', reference: null, subject: null, restricted: true },
        action: 'RECOMMEND',
        stepName: null,
        dueAt: at(20),
      }),
    ],
    nextCursor: null,
    total: 3,
    dueSoonBefore: at(2),
  }

  /** `POST /inbox/tasks/query`, answering [answer] and keeping each body. */
  function tasksHandler(answer: InboxPage | ((body: InboxQuery) => InboxPage) = board) {
    const bodies: InboxQuery[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, async ({ request }) => {
        const body = (await request.json()) as InboxQuery
        bodies.push(body)
        return HttpResponse.json<InboxPage>(typeof answer === 'function' ? answer(body) : answer)
      }),
    )
    return bodies
  }

  const memoTypesHandler = () =>
    http.get(`${API_ORIGIN}/api/v1/memo-types`, () =>
      HttpResponse.json([
        {
          id: 'ty1',
          name: 'Credit proposal',
          hasFields: false,
          numberingMoment: 'ON_SUBMIT',
          stepUpOnApprove: false,
          template: false,
        },
        {
          id: 'ty2',
          name: 'Procurement',
          hasFields: false,
          numberingMoment: 'ON_SUBMIT',
          stepUpOnApprove: false,
          template: false,
        },
      ]),
    )

  beforeEach(() => {
    server.use(memoTypesHandler())
  })

  it('shows the board’s columns, due first by default, with the action, type, sender and due chip of each task', async () => {
    const bodies = tasksHandler()
    const { container } = renderRoute('/inbox')

    const table = await screen.findByRole('table', { name: 'My tasks' }, { timeout: 5000 })
    await within(table).findByRole('link', { name: 'Office lease extension' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['', 'Memo', 'Your action', 'Type', 'From', 'Received', 'Due', 'Actions'])
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)
    expect(rows[0]).toMatch(
      /Office lease extension.*M-2026-00042.* · Round 2.*Acting for Rahim Uddin.*Approve.*Approve · step 2.*Credit proposal.*Meghna Rahman.*Overdue 3 days/,
    )
    expect(rows[1]).toMatch(/Branch generator replacement.*Shared.*Give opinion.*Procurement.*—.*Due (today|tomorrow)/)
    expect(rows[2]).toMatch(/Restricted memo.*Recommend.*—.*—.*Due (\w+ \d+|\d+ \w+)/)
    // The tones: past is solid overdue, before the server's "soon" amber, later neutral; each has its words.
    expect(within(table).getByText('Overdue 3 days').closest('[data-tone]')).toHaveAttribute('data-tone', 'overdue')
    expect(
      within(table)
        .getByText(/^Due (today|tomorrow)/)
        .closest('[data-tone]'),
    ).toHaveAttribute('data-tone', 'warn')
    expect(
      within(table)
        .getByText(/^Due (\w+ \d+|\d+ \w+)$/)
        .closest('[data-tone]'),
    ).toHaveAttribute('data-tone', 'neutral')
    expect(screen.getByRole('button', { name: 'Sort: Due first' })).toBeInTheDocument()
    expect(bodies[0]).toEqual({ sort: 'DUE', limit: 50 })
    await expectNoA11yViolations(container)
  })

  it('says when nothing waits', async () => {
    tasksHandler({ items: [], nextCursor: null, total: 0 })
    renderRoute('/inbox')
    expect(await screen.findByText('Nothing is waiting for you.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Memos that need your decision, opinion or answer appear here.')).toBeInTheDocument()
  })

  it('keeps the words in the fragment, never the query string, and asks by POST', async () => {
    const user = userEvent.setup()
    const urls: URL[] = []
    server.events.on('request:start', ({ request }) => {
      urls.push(new URL(request.url))
    })
    const bodies = tasksHandler((body) =>
      body.q ? { items: [board.items[0]!], nextCursor: null, total: 1, dueSoonBefore: at(2) } : board,
    )
    const { router } = renderRoute('/inbox')
    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })

    await user.type(screen.getByRole('searchbox', { name: 'Filter tasks' }), 'Meghna')
    await waitFor(() => {
      expect(router.state.location.hash).toBe('q=Meghna')
    })
    expect(router.state.location.search).toEqual({})
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ sort: 'DUE', limit: 50, q: 'Meghna' })
    })
    // Once, after the words rest: not a request per letter.
    expect(bodies.filter((b) => b.q !== undefined)).toHaveLength(1)
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Branch generator replacement' })).not.toBeInTheDocument()
    })
    // The footer's total is the server's, for the same words.
    await user.click(screen.getByRole('checkbox', { name: /^Select .?M-2026-00042.? · Office lease extension$/ }))
    expect(screen.getByText('1 of 1 selected')).toBeInTheDocument()
    expect(urls.some((u) => u.href.includes('Meghna'))).toBe(false)
  })

  it('reads the words of a link, and keeps them when a filter changes', async () => {
    const user = userEvent.setup()
    const bodies = tasksHandler()
    const { router } = renderRoute('/inbox#q=lease')
    expect(await screen.findByRole('searchbox', { name: 'Filter tasks' }, { timeout: 5000 })).toHaveValue('lease')
    await waitFor(() => {
      expect(bodies[0]).toEqual({ sort: 'DUE', limit: 50, q: 'lease' })
    })
    await user.click(await screen.findByRole('button', { name: 'Due' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Due' })).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', due: 'overdue' })
    })
    expect(router.state.location.hash).toBe('q=lease')
  })

  it('keeps Memo type and Due in the address, shows their values, and offers Clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    const bodies = tasksHandler((body) => (body.due === 'LATER' ? { items: [], nextCursor: null, total: 0 } : board))
    const { container, router } = renderRoute('/inbox')
    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })

    await user.click(screen.getByRole('button', { name: 'Memo type' }))
    const types = await screen.findByRole('dialog', { name: 'Memo type' })
    await user.click(await within(types).findByRole('checkbox', { name: 'Credit proposal' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', type: 'ty1' })
    })
    await user.click(within(types).getByRole('checkbox', { name: 'Procurement' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', type: 'ty1,ty2' })
    })
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: /^Memo type: Credit proposal.+Procurement$/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Due' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Due' })).getByRole('radio', { name: 'Later' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', type: 'ty1,ty2', due: 'later' })
    })
    expect(await screen.findByRole('button', { name: 'Due: Later' })).toBeInTheDocument()
    expect(bodies.at(-1)).toEqual({ sort: 'DUE', limit: 50, types: ['ty1', 'ty2'], due: 'LATER' })

    expect(await screen.findByText('No task matches.')).toBeInTheDocument()
    expect(screen.getByText('Change the words, memo type or due date to see more.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks' })
    })
    expect(await screen.findByRole('link', { name: 'Office lease extension' })).toBeInTheDocument()
  })

  it('sorts by the Sort button, keeping the order in the address', async () => {
    const user = userEvent.setup()
    const bodies = tasksHandler()
    const { router } = renderRoute('/inbox')
    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: 'Sort: Due first' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Newest first' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', sort: 'newest' })
    })
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ sort: 'NEWEST', limit: 50 })
    })
    await user.click(screen.getByRole('button', { name: 'Sort: Newest first' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Due first' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks' })
    })
  })

  it('offers Claim and Watch for a shared, unclaimed task, and Release and Stop watching for one I claimed', async () => {
    const user = userEvent.setup()
    const claims: { path: string; key: string | null }[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/tasks/:taskId/claim`, ({ request, params }) => {
        claims.push({ path: String(params.taskId), key: request.headers.get('Idempotency-Key') })
        return HttpResponse.json({})
      }),
    )
    const bodies = tasksHandler({
      ...board,
      items: [
        board.items[0]!,
        board.items[1]!,
        task({
          taskId: 'k4',
          memo: { id: 'm4', reference: 'M-2026-00050', subject: 'Staff loan policy', restricted: false },
          shared: true,
          claimedBy: { id: ME, name: 'Nadia Karim' },
          watching: true,
        }),
        board.items[2]!,
      ],
    })
    renderRoute('/inbox')
    const table = await screen.findByRole('table', { name: 'My tasks' }, { timeout: 5000 })
    await within(table).findByRole('link', { name: 'Branch generator replacement' })
    expect(within(table).getByText('Claimed by you')).toBeInTheDocument()

    const items = async (name: RegExp) => {
      await user.click(within(table).getByRole('button', { name }))
      const shown = (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
      return shown
    }
    expect(await items(/^More actions for .?M-2026-00050.? · Staff loan policy$/)).toEqual(['Release', 'Stop watching'])
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    })
    // A restricted task no one shares has nothing to offer, so no menu.
    expect(within(table).queryByRole('button', { name: 'More actions for Restricted memo' })).not.toBeInTheDocument()

    expect(await items(/^More actions for .?M-2026-00031.? · Branch generator replacement$/)).toEqual([
      'Claim',
      'Watch',
    ])
    const before = bodies.length
    await user.click(screen.getByRole('menuitem', { name: 'Claim' }))
    expect(await screen.findByText('Done.')).toBeInTheDocument()
    expect(claims.map((c) => c.path)).toEqual(['k2'])
    expect(claims[0]?.key).toMatch(/^[0-9a-f-]{36}$/)
    // The list is asked again.
    await waitFor(() => {
      expect(bodies.length).toBeGreaterThan(before)
    })
  })

  it('claims, releases and watches in bulk, with a result per item, and offers no decision', async () => {
    const user = userEvent.setup()
    tasksHandler()
    const bodies = bulkHandler((body) => ({
      results: body.ids.map((id) => ({ id, outcome: id === 'k2' ? 'CHANGED' : 'OK' })),
    }))
    const { container } = renderRoute('/inbox')

    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    expect(screen.queryByRole('toolbar', { name: 'Bulk actions' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /^Select .?M-2026-00042.? · Office lease extension$/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Select .?M-2026-00031.? · Branch generator replacement$/ }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Restricted memo' }))
    expect(screen.getByText('3 of 3 selected')).toBeInTheDocument()

    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual(['Claim', 'Release', 'Watch', 'Clear selection'])
    await expectNoA11yViolations(container)

    await user.click(within(bar).getByRole('button', { name: 'Claim' }))
    expect(
      await screen.findByText('2 claimed · 1 not changed: it was decided or moved meanwhile', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(bodies).toEqual([{ action: 'CLAIM', ids: ['k1', 'k2', 'k3'] }])
    // The selection is cleared after the action.
    expect(screen.queryByRole('toolbar', { name: 'Bulk actions' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Select all tasks' }))
    await user.click(
      within(screen.getByRole('toolbar', { name: 'Bulk actions' })).getByRole('button', { name: 'Watch' }),
    )
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ action: 'WATCH', ids: ['m1', 'm2', 'm3'] })
    })
  })

  it('on a phone keeps Memo type and Due in a Filters sheet, with the sort as a button and Select', async () => {
    media.phone = true
    const user = userEvent.setup()
    const bodies = tasksHandler((body) =>
      body.due === 'OVERDUE' ? { items: [board.items[0]!], nextCursor: null, total: 1, dueSoonBefore: at(2) } : board,
    )
    const { router } = renderRoute('/inbox')
    const cards = await screen.findByRole('list', { name: 'My tasks' }, { timeout: 5000 })
    const card = within(cards)
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes('Office lease extension'))
    expect(card?.textContent).toMatch(
      /Office lease extension.*Approve.*Credit proposal.*from Meghna Rahman.*Overdue 3 days/,
    )
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sort: Due first' })).toBeInTheDocument()
    expect(bodies[0]).toEqual({ sort: 'DUE', limit: 25 })

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filters' })
    expect(within(sheet).getByRole('group', { name: 'Memo type' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks', due: 'overdue' })
    })
    await user.click(await within(sheet).findByRole('button', { name: 'Show 1 task' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Filters (1)' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Filters' })).getByRole('button', { name: 'Clear filters' }),
    )
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks' })
    })
  })

  it('gives every subject link the list’s view, for the memo page’s queue', async () => {
    const user = userEvent.setup()
    tasksHandler()
    const { router } = renderRoute('/inbox?sort=oldest&due=overdue#q=lease')
    const link = await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    expect(link).toHaveAttribute('href', '/memos/m1')
    await user.click(link)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect((router.state.location.state as unknown as { queue: unknown }).queue).toEqual({
      sort: 'oldest',
      types: [],
      due: 'overdue',
      q: 'lease',
    })
  })
})

describe('watching', () => {
  const watching: WatchingPage = {
    items: [
      {
        memoId: 'm1',
        reference: 'M-2026-00042',
        subject: 'Office lease extension',
        reason: 'INITIATED',
        since: '2026-11-12T08:00:00Z',
        status: 'IN_REVIEW',
        unread: false,
      },
      {
        memoId: 'm2',
        reference: 'M-2026-00031',
        subject: 'Branch generator replacement',
        reason: 'MANUAL',
        since: '2026-11-09T08:00:00Z',
        status: 'APPROVED',
        unread: false,
      },
    ],
    nextCursor: null,
  }

  /** The second row’s name, after "Select " or "More actions for " (the reference is isolated for bidi). */
  const second = '.?M-2026-00031.? · Branch generator replacement$'

  /** `GET /inbox/watching`: [pages] in turn by cursor (the first carries the total); each request's query kept. */
  function serveWatching(pages: WatchingPage[] = [{ ...watching, total: 7 }]) {
    const requests: URLSearchParams[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/watching`, ({ request }) => {
        const query = new URL(request.url).searchParams
        requests.push(query)
        return HttpResponse.json<WatchingPage>(pages[Number(query.get('cursor') ?? '0')] ?? { items: [] })
      }),
    )
    return requests
  }

  async function loadedTable() {
    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    return screen.getByRole('table', { name: 'Watching' })
  }

  it('shows the board’s columns: the status badge in words, why, since when, and the footer’s note', async () => {
    const requests = serveWatching()
    const { container } = renderRoute('/inbox?tab=watching')
    const table = await loadedTable()
    expect(screen.getByRole('tab', { name: 'Watching' })).toHaveAttribute('aria-selected', 'true')
    expect(requests[0]?.get('limit')).toBe('50')
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['', 'Memo', 'Status', 'Why you watch it', 'Watching since', 'Actions'])
    expect(within(table).getByRole('checkbox', { name: 'Select all watched memos' })).toBeInTheDocument()
    expect(within(table).getByRole('link', { name: 'Office lease extension' })).toHaveAttribute('href', '/memos/m1')

    const first = within(table).getByRole('row', { name: /Office lease extension/ })
    expect(first).toHaveTextContent('M-2026-00042')
    expect(within(first).getByText('In review')).toHaveAttribute('data-tone', 'warn')
    expect(first).toHaveTextContent('You started it')
    expect(within(first).getByText(/^Nov 12/)).toHaveAttribute('datetime', '2026-11-12T08:00:00Z')
    const other = within(table).getByRole('row', { name: /Branch generator replacement/ })
    expect(within(other).getByText('Approved')).toHaveAttribute('data-tone', 'ok')
    expect(other).toHaveTextContent('You watch it')
    expect(screen.getByText('Newest first · news from these memos reaches you in Notifications')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('stops watching in bulk, and says "{n} of {total} selected" with the server’s total meanwhile', async () => {
    const user = userEvent.setup()
    const requests = serveWatching()
    const bodies = bulkHandler((body) => ({ results: body.ids.map((id) => ({ id, outcome: 'OK' })) }))
    const { container } = renderRoute('/inbox?tab=watching')
    const table = await loadedTable()

    await user.click(within(table).getByRole('checkbox', { name: new RegExp(`^Select ${second}`) }))
    expect(screen.getByText('1 of 7 selected')).toBeInTheDocument()
    expect(screen.queryByText(/^Newest first/)).not.toBeInTheDocument()
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual(['Stop watching', 'Clear selection'])
    await expectNoA11yViolations(container)

    await user.click(within(bar).getByRole('button', { name: 'Stop watching' }))
    // Shown above the list, and said politely.
    expect(await screen.findAllByText('1 no longer watched')).toHaveLength(2)
    expect(bodies).toEqual([{ action: 'UNWATCH', ids: ['m2'] }])
    // The list is asked again.
    await waitFor(() => {
      expect(requests).toHaveLength(2)
    })
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
  })

  it('stops watching one memo from its ⋯ menu', async () => {
    const user = userEvent.setup()
    const requests = serveWatching()
    const deleted: string[] = []
    server.use(
      http.delete(`${API_ORIGIN}/api/v1/memos/:id/watch`, ({ params }) => {
        deleted.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/inbox?tab=watching')
    const table = await loadedTable()

    await user.click(within(table).getByRole('button', { name: new RegExp(`^More actions for ${second}`) }))
    await user.click(await screen.findByRole('menuitem', { name: 'Stop watching' }))
    expect(await screen.findByText('You no longer watch this memo.')).toBeInTheDocument()
    expect(deleted).toEqual(['m2'])
    await waitFor(() => {
      expect(requests).toHaveLength(2)
    })
  })

  it('says so when stopping fails, and keeps the row', async () => {
    const user = userEvent.setup()
    serveWatching()
    server.use(http.delete(`${API_ORIGIN}/api/v1/memos/:id/watch`, () => new HttpResponse(null, { status: 500 })))
    renderRoute('/inbox?tab=watching')
    const table = await loadedTable()
    await user.click(within(table).getByRole('button', { name: new RegExp(`^More actions for ${second}`) }))
    await user.click(await screen.findByRole('menuitem', { name: 'Stop watching' }))
    expect(await screen.findByText('That did not work. Try again.')).toBeInTheDocument()
    expect(within(table).getByRole('row', { name: /Branch generator replacement/ })).toBeInTheDocument()
  })

  it('shows more by cursor, keeping the first page’s total', async () => {
    const user = userEvent.setup()
    const [one, two] = watching.items
    const requests = serveWatching([
      { items: one ? [one] : [], nextCursor: '1', total: 2 },
      { items: two ? [two] : [], nextCursor: null },
    ])
    renderRoute('/inbox?tab=watching')
    const table = await loadedTable()
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await within(table).findByRole('link', { name: 'Branch generator replacement' })
    expect(requests[1]?.get('cursor')).toBe('1')
    await user.click(within(table).getByRole('checkbox', { name: 'Select all watched memos' }))
    expect(screen.getByText('2 of 2 selected')).toBeInTheDocument()
  })

  it('shows each memo as a card on phones: the subject and status, the reference, then why and since when', async () => {
    media.phone = true
    const user = userEvent.setup()
    const requests = serveWatching()
    const { container } = renderRoute('/inbox?tab=watching')
    const list = await screen.findByRole('list', { name: 'Watching' }, { timeout: 5000 })
    expect(requests[0]?.get('limit')).toBe('25')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const card = within(list)
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes('Branch generator replacement'))
    if (!card) throw new Error('No card for the second memo')
    expect(card).toHaveTextContent('M-2026-00031')
    expect(within(card).getByText('Approved')).toBeInTheDocument()
    expect(card).toHaveTextContent(/You watch it.*since Nov 9/)
    expect(within(list).queryByRole('checkbox')).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Select' }))
    await user.click(within(card).getByRole('checkbox'))
    expect(screen.getByRole('toolbar', { name: 'Bulk actions' })).toHaveTextContent('1 selected')
    await expectNoA11yViolations(container)
  })

  it('says how to watch a memo when none is watched', async () => {
    serveWatching([{ items: [], nextCursor: null, total: 0 }])
    renderRoute('/inbox?tab=watching')
    expect(await screen.findByText('You watch no memos.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Open a memo and choose Watch to get its news here.')).toBeInTheDocument()
  })
})

describe('unread', () => {
  /** What the memo page does when it opens (E05 T14's `useVisit`): the visit, then My tasks and Watching read again. */
  function MemoOpened({ memoId }: { memoId: string }) {
    useVisit(memoId)
    return null
  }

  /** Opens [memoId] beside the list, on the list's own query cache, as the memo page would. */
  function open(router: { options: { context: unknown } }, memoId: string) {
    const { queryClient } = router.options.context as { queryClient: QueryClient }
    render(
      <QueryClientProvider client={queryClient}>
        <MemoOpened memoId={memoId} />
      </QueryClientProvider>,
    )
  }

  /** The 7 px dot before a subject link, if any. */
  const dotOf = (link: HTMLElement) => link.parentElement?.querySelector('span.rounded-full.bg-primary')

  it('marks an unread task with the dot, a semibold subject and "Unread: ", until the memo is read', async () => {
    let read = false
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, () =>
        HttpResponse.json<InboxPage>({
          items: [
            task({ unread: !read }),
            task({
              taskId: 'k2',
              memo: { id: 'm2', reference: 'M-2026-00031', subject: 'Branch generator replacement', restricted: false },
            }),
          ],
          nextCursor: null,
          total: 2,
        }),
      ),
    )
    const { container, router } = renderRoute('/inbox')

    const link = await screen.findByRole('link', { name: 'Unread: Office lease extension' }, { timeout: 5000 })
    expect(link).toHaveClass('font-semibold')
    expect(dotOf(link)).toHaveAttribute('aria-hidden', 'true')
    const other = screen.getByRole('link', { name: 'Branch generator replacement' })
    expect(other).toHaveClass('font-medium')
    expect(dotOf(other)).toBeNull()
    await expectNoA11yViolations(container)

    read = true
    open(router, 'm1')
    const cleared = await screen.findByRole('link', { name: 'Office lease extension' })
    expect(cleared).toHaveClass('font-medium')
    expect(dotOf(cleared)).toBeNull()
    expect(screen.queryByRole('link', { name: /^Unread: / })).not.toBeInTheDocument()
  })

  it('marks an unread watched memo the same way, until the memo is read', async () => {
    let read = false
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/watching`, () =>
        HttpResponse.json<WatchingPage>({
          items: [
            {
              memoId: 'm1',
              reference: 'M-2026-00042',
              subject: 'Office lease extension',
              reason: 'INITIATED',
              since: '2026-11-12T08:00:00Z',
              status: 'IN_REVIEW',
              unread: !read,
            },
          ],
          nextCursor: null,
          total: 1,
        }),
      ),
    )
    const { container, router } = renderRoute('/inbox?tab=watching')

    const table = await screen.findByRole('table', { name: 'Watching' }, { timeout: 5000 })
    const link = await within(table).findByRole('link', { name: 'Unread: Office lease extension' })
    expect(link).toHaveClass('font-semibold')
    expect(dotOf(link)).not.toBeNull()
    await expectNoA11yViolations(container)

    read = true
    open(router, 'm1')
    expect(await within(table).findByRole('link', { name: 'Office lease extension' })).toHaveClass('font-medium')
  })

  it('puts no marker on Team rows', async () => {
    server.use(teamHandler())
    renderRoute('/inbox?tab=team')
    const table = await screen.findByRole('table', { name: 'Team' }, { timeout: 5000 })
    await within(table).findByRole('link', { name: 'Office lease extension' })
    expect(within(table).queryByRole('link', { name: /^Unread: / })).not.toBeInTheDocument()
    expect(table.querySelector('span.rounded-full.bg-primary')).toBeNull()
  })
})

describe('team', () => {
  it('hides the Team tab from people who oversee no unit', async () => {
    const urls = recordUrls('/api/v1/inbox/team')
    renderRoute('/inbox')
    await screen.findByRole('link', { name: /Office lease extension/ }, { timeout: 5000 })
    await waitFor(() => {
      expect(urls).toHaveLength(1)
    })
    // Let the 403 settle before reading the tabs.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'My tasks',
      'Drafts',
      'Sent',
      'Closed',
      'Watching',
    ])
  })

  it('says the server’s counts before every row has loaded, and keeps the server’s order', async () => {
    const urls = recordUrls('/api/v1/inbox/team')
    server.use(teamHandler({ ...team, nextCursor: 'c2' }))
    const { container } = renderRoute('/inbox?tab=team')

    expect(await screen.findByRole('tab', { name: 'Team', selected: true }, { timeout: 5000 })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Team' })
    await within(table).findByRole('link', { name: 'Office lease extension' })
    // Three rows of seven are in; the line is the server's.
    expect(screen.getByText('7 tasks · 3 overdue · overdue first, then by due time')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument()
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['', 'Memo', 'Held by', 'Due', 'Waiting', 'Actions'])
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)
    // As the server sent them: nothing is re-sorted here.
    expect(rows[0]).toMatch(
      /Office lease extension.*M-2026-00042.* · Credit Division.*Demo Head of Credit.*Approve · step 1.*Due (Nov 20|20 Nov).*Waiting 3 working days/,
    )
    expect(rows[1]).toMatch(
      /Restricted memo.*Credit Division · you are not cleared to read it; you can still reassign the task.*Demo Credit Analyst.*Opinion.*No due time.*Waiting 1 working day/,
    )
    expect(rows[2]).toMatch(
      /Branch generator replacement.*Demo Credit Officer.*Approve · step 2.*Overdue \d+ days.*Waiting 6 working days/,
    )
    const overdue = within(table).getByText(/^Overdue \d+ days$/)
    // Marked with text and an icon, never colour alone.
    expect(overdue.closest('[data-tone="overdue"]')?.querySelector('svg')).not.toBeNull()
    expect(within(table).getAllByRole('link')).toHaveLength(2)
    expect(urls.at(-1)?.searchParams.get('status')).toBe('pending')
    expect(urls.at(-1)?.searchParams.get('limit')).toBe('50')
    await expectNoA11yViolations(container)
  })

  it('keeps Unit, Status and Person in the address, each a filter button that shows its value', async () => {
    const user = userEvent.setup()
    const urls = recordUrls('/api/v1/inbox/team')
    server.use(
      teamHandler(),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'p7', displayName: 'Demo Credit Manager', email: 'manager@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
    )
    const { container, router } = renderRoute('/inbox?tab=team')
    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })

    await user.click(screen.getByRole('button', { name: 'Unit' }))
    const unit = await screen.findByRole('dialog', { name: 'Unit' })
    await user.click(within(unit).getByRole('combobox', { name: 'Unit' }))
    await user.click(await screen.findByRole('option', { name: 'Retail Banking' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2' })
    })
    expect(await screen.findByRole('button', { name: 'Unit: Retail Banking' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Status' }))
    const status = await screen.findByRole('dialog', { name: 'Status' })
    expect(within(status).getByRole('radio', { name: 'Pending' })).toBeChecked()
    await user.click(within(status).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2', status: 'overdue' })
    })
    expect(await screen.findByRole('button', { name: 'Status: Overdue' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Person' }))
    const person = await screen.findByRole('dialog', { name: 'Person' })
    await typeInPicker(user, within(person).getByRole('combobox', { name: 'Person' }), 'Demo Cr')
    await user.click(await screen.findByRole('option', { name: /Demo Credit Manager/ }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2', status: 'overdue', person: 'p7' })
    })
    expect(await screen.findByRole('button', { name: 'Person: Demo Credit Manager' })).toBeInTheDocument()
    await waitFor(() => {
      const last = urls.at(-1)?.searchParams
      expect([last?.get('unit'), last?.get('status'), last?.get('person')]).toEqual(['u2', 'overdue', 'p7'])
    })
    await expectNoA11yViolations(container)

    // Clear drops that filter alone.
    await user.click(screen.getByRole('button', { name: 'Person: Demo Credit Manager' }))
    const again = await screen.findByRole('dialog', { name: 'Person' })
    await user.click(within(again).getByRole('button', { name: 'Clear' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2', status: 'overdue' })
    })
  })

  it('names the person of a link from their rows, and offers Clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/team`, ({ request }) => {
        const person = new URL(request.url).searchParams.get('person')
        const items = person ? team.items.filter((task) => task.holder.id === person) : team.items
        return HttpResponse.json<TeamPage>({ ...team, items, total: items.length, overdue: 0 })
      }),
    )
    const { router } = renderRoute('/inbox?tab=team&person=p2')
    expect(
      await screen.findByRole('button', { name: 'Person: Demo Credit Officer' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('1 task · 0 overdue · overdue first, then by due time')).toBeInTheDocument()

    await router.navigate({ to: '/inbox', search: { tab: 'team', person: 'p9' } })
    expect(await screen.findByText('Change the unit, status or person to see more.')).toBeInTheDocument()
    expect(screen.getByText('No task matches.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Person: Chosen person' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team' })
    })
    expect(await screen.findByRole('link', { name: 'Office lease extension' })).toBeInTheDocument()
  })

  it('on a phone shows each task as a card: the memo and its unit, the holder and step, the wait, the due chip', async () => {
    media.phone = true
    server.use(teamHandler())
    renderRoute('/inbox?tab=team')
    const cards = await screen.findByRole('list', { name: 'Team' }, { timeout: 5000 })
    const card = within(cards)
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes('Office lease extension'))
    expect(card?.textContent).toMatch(
      /Office lease extension.*M-2026-00042.* · Credit Division.*Demo Head of Credit · Approve · step 1.*Waiting 3 working days.*Due (Nov 20|20 Nov)/,
    )
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
  })

  it('reassigns the selected tasks with a required reason, after a step-up, and shows each result', async () => {
    const user = userEvent.setup()
    let steppedUp = false
    server.use(
      teamHandler(),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'p7', displayName: 'Demo Credit Manager', email: 'manager@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const bodies = bulkHandler((body) =>
      steppedUp
        ? { results: body.ids.map((id) => ({ id, outcome: id === 't3' ? 'FORBIDDEN' : 'OK' })) }
        : HttpResponse.json(
            { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
            { status: 401 },
          ),
    )
    renderRoute('/inbox?tab=team')

    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    await user.click(screen.getByRole('checkbox', { name: /^Select .?M-2026-00031.? · Branch generator replacement$/ }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Restricted memo' }))
    expect(screen.getByText('2 of 7 selected')).toBeInTheDocument()
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual(['Reassign…', 'Watch', 'Clear selection'])
    await user.click(within(bar).getByRole('button', { name: 'Reassign…' }))

    const dialog = await screen.findByRole('dialog', { name: 'Reassign the selected tasks' })
    expect(within(dialog).getByText(/^The 2 tasks go to the person you choose/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }))
    expect(within(dialog).getByText('Choose the new person.')).toBeInTheDocument()
    expect(within(dialog).getByText('A reason is required.')).toBeInTheDocument()
    expect(bodies).toEqual([])

    await typeInPicker(user, within(dialog).getByRole('combobox', { name: 'New person' }), 'Demo Cr')
    await user.click(await screen.findByRole('option', { name: /Demo Credit Manager/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }))
    expect(within(dialog).getByText('A reason is required.')).toBeInTheDocument()
    expect(bodies).toEqual([])
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Covering while on leave')
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }))

    // Step-up comes after Reassign, not before.
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByText('1 reassigned · 1 not allowed', { selector: 'p' })).toBeInTheDocument()
    const sent = { action: 'REASSIGN', ids: ['t3', 't2'], to: 'p7', reason: 'Covering while on leave' }
    expect(bodies).toEqual([sent, sent])
    expect(screen.getByText('Restricted memo: Not allowed')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Reassign the selected tasks' })).not.toBeInTheDocument()
  })

  it('offers Reassign… and Watch in each row’s menu, without Watch on a memo the person may not read', async () => {
    const user = userEvent.setup()
    server.use(teamHandler())
    const bodies = bulkHandler((body) => ({ results: body.ids.map((id) => ({ id, outcome: 'OK' })) }))
    renderRoute('/inbox?tab=team')
    const table = await screen.findByRole('table', { name: 'Team' }, { timeout: 5000 })
    await within(table).findByRole('link', { name: 'Office lease extension' })

    await user.click(within(table).getByRole('button', { name: 'More actions for Restricted memo' }))
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Reassign…'])
    await user.click(screen.getByRole('menuitem', { name: 'Reassign…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Reassign the selected tasks' })
    expect(within(dialog).getByText(/^The task goes to the person you choose/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await user.click(
      within(table).getByRole('button', { name: /^More actions for .?M-2026-00042.? · Office lease extension$/ }),
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Watch' }))
    await waitFor(() => {
      expect(bodies).toEqual([{ action: 'WATCH', ids: ['m1'] }])
    })
    expect(await screen.findByText('1 followed', { selector: 'p' })).toBeInTheDocument()
  })
})

describe('notification settings', () => {
  const preferences: PreferenceView[] = [
    { category: 'WORKFLOW', channel: 'IN_APP', enabled: true, mandatory: false },
    { category: 'WORKFLOW', channel: 'EMAIL', enabled: true, mandatory: false },
  ]

  it('follows memos I create or act on by default, emails a daily digest by default, and saves changes', async () => {
    const user = userEvent.setup()
    const saved: WatchSettings[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/notification-preferences`, () =>
        HttpResponse.json<PreferenceView[]>(preferences),
      ),
      // A person who never chose: the server answers without values, and the page shows the defaults.
      http.get(`${API_ORIGIN}/api/v1/me/watch-settings`, () => HttpResponse.json<WatchSettings>({})),
      http.put(`${API_ORIGIN}/api/v1/me/watch-settings`, async ({ request }) => {
        const body = (await request.json()) as WatchSettings
        saved.push(body)
        return HttpResponse.json<WatchSettings>(body)
      }),
    )
    const { container } = renderRoute('/me/notifications')

    const auto = await screen.findByRole('switch', { name: 'Follow memos I create or act on' }, { timeout: 5000 })
    expect(auto).toBeChecked()
    // The kit's RadioField (E06 T4): a radiogroup whose choices carry a hint after their name.
    const email = screen.getByRole('radiogroup', { name: 'Email me about followed memos' })
    expect(within(email).getByRole('radio', { name: /^Daily digest \(default\)/ })).toBeChecked()
    expect(within(email).getAllByRole('radio')).toHaveLength(3)
    expect(within(email).getByRole('radio', { name: /^Never/ })).not.toBeChecked()
    await expectNoA11yViolations(container)

    await user.click(auto)
    await waitFor(() => {
      expect(saved).toEqual([{ autoWatch: false, email: 'DIGEST' }])
    })
    await waitFor(() => {
      expect(auto).not.toBeChecked()
    })
    await user.click(within(email).getByRole('radio', { name: /^At once/ }))
    await waitFor(() => {
      expect(saved.at(-1)).toEqual({ autoWatch: false, email: 'IMMEDIATE' })
    })
    expect(within(email).getByRole('radio', { name: /^At once/ })).toBeChecked()
  })
})
