import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type {
  BulkRequest,
  BulkResponse,
  InboxItem,
  InboxPage,
  InboxQuery,
  MyActionsResponse,
  PreferenceView,
  TeamPage,
  TeamQuery,
  TeamTask,
  WatchSettings,
} from '@/api/generated/types.gen'
import { useVisit } from '@/features/memo/since/useVisit'
import { PREFERENCE_KEYS } from '@/lib/preferences'
import { accessHandler, API_ORIGIN, inboxSummaryHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import {
  actionListParam,
  actionListsOf,
  inboxSearch,
  parseInboxSearch,
  ongoingStatusOf,
  outcomesOf,
  asksOf,
  listParam,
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

/**
 * The team view: its probe (`GET /inbox/team`, which shows the Team tab) and the Team tab's list
 * (`POST /inbox/team/query`), answering [answer] and keeping each body.
 */
function teamHandler(answer: TeamPage | ((body: TeamQuery) => TeamPage) = team) {
  const bodies: TeamQuery[] = []
  const pageFor = (body: TeamQuery) => (typeof answer === 'function' ? answer(body) : answer)
  server.use(
    http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json<TeamPage>(pageFor({}))),
    http.post(`${API_ORIGIN}/api/v1/inbox/team/query`, async ({ request }) => {
      const body = (await request.json()) as TeamQuery
      bodies.push(body)
      return HttpResponse.json<TeamPage>(pageFor(body))
    }),
  )
  return bodies
}

beforeEach(() => {
  server.events.removeAllListeners()
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, () => HttpResponse.json<InboxPage>(tasks)),
  )
})

const actionCounts: MyActionsResponse = {
  tab: 'MINE',
  counts: { mine: 3, toVerify: 2, contributing: 1 },
  keys: [],
  items: [],
  nextCursor: null,
  parts: {},
  total: 0,
  markedDone: {},
}

describe('the frame', () => {
  it('shows the tabs segmented in the board’s order, each an address, without Team or Committee actions by default', async () => {
    const user = userEvent.setup()
    const { container, router } = renderRoute('/inbox')

    expect(await screen.findByRole('heading', { level: 1, name: 'Inbox' }, { timeout: 5000 })).toBeInTheDocument()
    expect(
      screen.getByText('What waits for you, your drafts, and every memo you have a part in, ongoing or ended.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')
    await screen.findByRole('link', { name: /Office lease extension/ })
    const list = screen.getByRole('tablist', { name: 'Inbox' })
    expect(list).toHaveAttribute('data-look', 'segmented')
    expect(
      within(list)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Waiting for you', 'Drafts', 'Ongoing', 'Ended'])
    expect(screen.getByRole('tab', { name: 'Waiting for you' })).toHaveAttribute('aria-selected', 'true')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Drafts' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'drafts' })
    })
    expect(await screen.findByText('No drafts')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Waiting for you' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'tasks' })
    })
  })

  it('names a tab with its count, and adds Team last for people with a team view', async () => {
    server.use(http.get(`${API_ORIGIN}/api/v1/me/actions`, () => HttpResponse.json<MyActionsResponse>(actionCounts)))
    teamHandler()
    renderRoute('/inbox')

    // What waits for the person: to do and to verify, as before.
    const actions = await screen.findByRole('tab', { name: 'Committee actions, 5' }, { timeout: 5000 })
    expect(actions).toHaveTextContent('Committee actions5')
    await screen.findByRole('tab', { name: 'Team' })
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label') ?? t.textContent)).toEqual([
      'Waiting for you',
      'Drafts',
      'Ongoing',
      'Ended',
      'Committee actions, 5',
      'Team',
    ])
  })

  it('counts in Waiting for you the open tasks and the memos sent back, from the summary', async () => {
    server.use(inboxSummaryHandler({ tasks: 8, returned: 2 }))
    renderRoute('/inbox')
    const tab = await screen.findByRole('tab', { name: 'Waiting for you, 10' }, { timeout: 5000 })
    expect(tab).toHaveTextContent('Waiting for you10')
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

    const teams = teamHandler()
    const second = renderRoute('/inbox?tab=team&unit=u1&status=overdue')
    expect(await screen.findByRole('tab', { name: 'Team', selected: true }, { timeout: 5000 })).toBeInTheDocument()
    expect(second.router.state.location.search).toEqual({ tab: 'team', unit: 'u1', status: 'overdue' })
    await waitFor(() => {
      const last = teams.at(-1)
      expect([last?.unit, last?.status]).toEqual(['u1', 'OVERDUE'])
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

describe('the address', () => {
  it('keeps each tab’s own parameters, well formed, and drops the rest', () => {
    expect(parseInboxSearch({})).toEqual({})
    expect(parseInboxSearch({ tab: 'nope', sort: 'due' })).toEqual({ sort: 'due' })
    expect(
      parseInboxSearch({
        tab: 'tasks',
        sort: 'oldest',
        due: 'soon',
        task: 'k1',
        unit: 'u1',
        ask: 'answer,nope,approve',
        from: 'p1',
      }),
    ).toEqual({ tab: 'tasks', sort: 'oldest', due: 'soon', task: 'k1', ask: 'approve,answer', from: 'p1' })
    // The old order by assignment is newest first.
    expect(parseInboxSearch({ sort: 'assigned' })).toEqual({ sort: 'newest' })
    expect(parseInboxSearch({ sort: 'later', due: 'tomorrow', task: 'not an id' })).toEqual({})
    expect(parseInboxSearch({ tab: 'drafts', by: 'others', part: 'wrote', type: 't1' })).toEqual({
      tab: 'drafts',
      by: 'others',
      type: 't1',
    })
    expect(
      parseInboxSearch({ tab: 'progress', part: 'decided', status: 'returned', updates: 'on', outcome: 'closed' }),
    ).toEqual({
      tab: 'progress',
      part: 'decided',
      status: 'returned',
      updates: 'on',
    })
    expect(
      parseInboxSearch({ tab: 'done', part: 'copy', outcome: 'closed,approved,x', ended: 90, status: 'review' }),
    ).toEqual({
      tab: 'done',
      part: 'copy',
      outcome: 'approved,closed',
      ended: '90',
    })
    // The tabs that are gone open the tabs that took their place; Sent's filter reads as Ongoing's.
    expect(parseInboxSearch({ tab: 'sent', status: 'RETURNED', sort: 'due' })).toEqual({
      tab: 'progress',
      status: 'returned',
    })
    expect(parseInboxSearch({ tab: 'closed' })).toEqual({ tab: 'done' })
    expect(parseInboxSearch({ tab: 'watching', sort: 'due' })).toEqual({ tab: 'progress' })
    expect(parseInboxSearch({ tab: 'team', status: 'overdue', unit: 'u1', person: 'p1', list: 'verify' })).toEqual({
      tab: 'team',
      status: 'overdue',
      unit: 'u1',
      person: 'p1',
    })
    expect(parseInboxSearch({ tab: 'team', status: 'RETURNED', unit: '../x' })).toEqual({ tab: 'team' })
    expect(parseInboxSearch({ tab: 'actions', list: 'involved' })).toEqual({ tab: 'actions', list: 'involved' })
    // Your part: given to you and to verify when absent; `all` when none is chosen; in the parts' order, once each.
    expect(parseInboxSearch({ tab: 'actions', list: 'mine' })).toEqual({ tab: 'actions', list: 'mine' })
    expect(parseInboxSearch({ tab: 'actions', list: 'verify,mine' })).toEqual({ tab: 'actions' })
    expect(parseInboxSearch({ tab: 'actions', list: 'all', sort: 'changed' })).toEqual({
      tab: 'actions',
      list: 'all',
      sort: 'changed',
    })
    expect(parseInboxSearch({ tab: 'actions', list: 'nope', sort: 'due' })).toEqual({ tab: 'actions' })
    expect(actionListsOf({ tab: 'actions' })).toEqual(['mine', 'verify'])
    expect(actionListsOf({ tab: 'actions', list: 'all' })).toEqual([])
    expect(actionListParam(['involved', 'mine'])).toBe('mine,involved')
    expect(actionListParam(['verify', 'mine'])).toBeUndefined()
    expect(actionListParam([])).toBe('all')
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
    expect(ongoingStatusOf({ tab: 'progress', status: 'review' })).toBe('review')
    expect(ongoingStatusOf({ tab: 'team', status: 'overdue' })).toBeUndefined()
    expect(asksOf({ tab: 'tasks', ask: 'resubmit,approve' })).toEqual(['approve', 'resubmit'])
    expect(outcomesOf({ tab: 'done', outcome: 'rejected' })).toEqual(['rejected'])
    expect(listParam([])).toBeUndefined()
  })

  it('reads a tab’s words from the fragment, never the query string', () => {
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

    const table = await screen.findByRole('table', { name: 'Waiting for you' }, { timeout: 5000 })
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

    await user.type(screen.getByRole('searchbox', { name: 'Search what waits for you' }), 'Meghna')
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
    expect(await screen.findByRole('searchbox', { name: 'Search what waits for you' }, { timeout: 5000 })).toHaveValue(
      'lease',
    )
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

    expect(await screen.findByText('Nothing matches.')).toBeInTheDocument()
    expect(screen.getByText('Try other words, or clear the filters.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    // The toolbar's Clear filters, and the empty list's.
    expect(screen.getAllByRole('button', { name: 'Clear filters' })).toHaveLength(2)
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[1]!)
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
    const table = await screen.findByRole('table', { name: 'Waiting for you' }, { timeout: 5000 })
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
    const cards = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 5000 })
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

describe('unread', () => {
  /** What the memo page does when it opens (E05 T14's `useVisit`): the visit, then My tasks and the memo lists read again. */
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

  it('puts no marker on Team rows', async () => {
    teamHandler()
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
    // Let the 403 settle before reading the tabs (their order is the frame's tests' to check).
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getAllByRole('tab').length).toBeGreaterThan(0)
    expect(screen.queryByRole('tab', { name: 'Team' })).not.toBeInTheDocument()
  })

  it('says the server’s counts before every row has loaded, and keeps the server’s order', async () => {
    const bodies = teamHandler({ ...team, nextCursor: 'c2' })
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
    expect(bodies.at(-1)).toEqual({ status: 'PENDING', limit: 50 })
    await expectNoA11yViolations(container)
  })

  it('keeps Unit, Due and Person in the address, each a filter button that shows its value', async () => {
    const user = userEvent.setup()
    const bodies = teamHandler()
    server.use(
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

    expect(screen.getByRole('search', { name: 'Search and filter your team’s tasks' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Unit' }))
    const unit = await screen.findByRole('dialog', { name: 'Unit' })
    await user.click(within(unit).getByRole('radio', { name: 'Retail Banking' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2' })
    })
    expect(await screen.findByRole('button', { name: 'Unit: Retail Banking' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Due' }))
    const due = await screen.findByRole('dialog', { name: 'Due' })
    expect(within(due).getByRole('radio', { name: 'All open' })).not.toBeChecked()
    await user.click(within(due).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2', status: 'overdue' })
    })
    expect(await screen.findByRole('button', { name: 'Due: Overdue' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Person' }))
    const person = await screen.findByRole('dialog', { name: 'Person' })
    await typeInPicker(user, within(person).getByRole('combobox', { name: 'Person' }), 'Demo Cr')
    await user.click(await screen.findByRole('option', { name: /Demo Credit Manager/ }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2', status: 'overdue', person: 'p7' })
    })
    expect(await screen.findByRole('button', { name: 'Person: Demo Credit Manager' })).toBeInTheDocument()
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ status: 'OVERDUE', limit: 50, unit: 'u2', person: 'p7' })
    })
    await expectNoA11yViolations(container)

    // Clear drops that filter alone.
    await user.click(screen.getByRole('button', { name: 'Person: Demo Credit Manager' }))
    const again = await screen.findByRole('dialog', { name: 'Person' })
    await user.click(within(again).getByRole('button', { name: 'Clear' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', unit: 'u2', status: 'overdue' })
    })

    // The toolbar's Clear filters drops the rest.
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team' })
    })
  })

  it('sends the words in the POST body, keeps them in the fragment, never in a URL, and keeps them as a filter changes', async () => {
    const user = userEvent.setup()
    const urls: URL[] = []
    server.events.on('request:start', ({ request }) => {
      urls.push(new URL(request.url))
    })
    const bodies = teamHandler((body) => (body.q ? { ...team, items: [team.items[0]!], total: 1, overdue: 0 } : team))
    const { router } = renderRoute('/inbox?tab=team')
    await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    const field = screen.getByRole('searchbox', { name: 'Search your team’s tasks' })
    expect(field).toHaveAttribute('placeholder', 'Search subject or reference…')

    await user.type(field, 'Meghna')
    await waitFor(() => {
      expect(router.state.location.hash).toBe('q=Meghna')
    })
    expect(router.state.location.search).toEqual({ tab: 'team' })
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ status: 'PENDING', limit: 50, q: 'Meghna' })
    })
    // Once, after the words rest: not a request per letter.
    expect(bodies.filter((b) => b.q !== undefined)).toHaveLength(1)
    expect(await screen.findByText('1 task · 0 overdue · overdue first, then by due time')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Branch generator replacement' })).not.toBeInTheDocument()
    })

    // A filter goes into the address; the words stay in the fragment.
    await user.click(screen.getByRole('button', { name: 'Due' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Due' })).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', status: 'overdue' })
    })
    expect(router.state.location.hash).toBe('q=Meghna')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ status: 'OVERDUE', limit: 50, q: 'Meghna' })
    })
    expect(urls.some((u) => u.href.includes('Meghna'))).toBe(false)
  })

  it('reads the words of a link into the field and the body', async () => {
    const bodies = teamHandler()
    renderRoute('/inbox?tab=team#q=lease')
    expect(await screen.findByRole('searchbox', { name: 'Search your team’s tasks' }, { timeout: 5000 })).toHaveValue(
      'lease',
    )
    await waitFor(() => {
      expect(bodies[0]).toEqual({ status: 'PENDING', limit: 50, q: 'lease' })
    })
  })

  it('names the person of a link from their rows, and offers Clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    teamHandler((body) => {
      const items = body.person ? team.items.filter((task) => task.holder.id === body.person) : team.items
      return { ...team, items, total: items.length, overdue: 0 }
    })
    const { router } = renderRoute('/inbox?tab=team&person=p2')
    expect(
      await screen.findByRole('button', { name: 'Person: Demo Credit Officer' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('1 task · 0 overdue · overdue first, then by due time')).toBeInTheDocument()

    await router.navigate({ to: '/inbox', search: { tab: 'team', person: 'p9' } })
    expect(await screen.findByText('Try other words, or clear the filters.')).toBeInTheDocument()
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Person: Chosen person' })).toBeInTheDocument()
    // The toolbar's Clear filters counts Person too; the empty list has its own.
    expect(screen.getAllByRole('button', { name: 'Clear filters' })).toHaveLength(2)
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[1]!)
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team' })
    })
    expect(await screen.findByRole('link', { name: 'Office lease extension' })).toBeInTheDocument()
  })

  it('on a phone shows each task as a card: the memo and its unit, the holder and step, the wait, the due chip', async () => {
    const user = userEvent.setup()
    media.phone = true
    teamHandler()
    const { router } = renderRoute('/inbox?tab=team')
    const cards = await screen.findByRole('list', { name: 'Team' }, { timeout: 5000 })
    const card = within(cards)
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes('Office lease extension'))
    expect(card?.textContent).toMatch(
      /Office lease extension.*M-2026-00042.* · Credit Division.*Demo Head of Credit · Approve · step 1.*Waiting 3 working days.*Due (Nov 20|20 Nov)/,
    )
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
    // The words on their own row; Unit and Due in the Filters sheet; Person beside it.
    expect(screen.getByRole('searchbox', { name: 'Search your team’s tasks' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Person' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unit' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filters' })
    await user.click(within(sheet).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'team', status: 'overdue' })
    })
    expect(within(sheet).getByRole('button', { name: 'Show 7 tasks' })).toBeInTheDocument()
  })

  it('reassigns the selected tasks with a required reason, after a step-up, and shows each result', async () => {
    const user = userEvent.setup()
    let steppedUp = false
    const lists = teamHandler()
    server.use(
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
    ).toEqual(['Reassign', 'Watch', 'Clear selection'])
    await user.click(within(bar).getByRole('button', { name: 'Reassign' }))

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
    // The list is asked again.
    await waitFor(() => {
      expect(lists.length).toBeGreaterThan(1)
    })
  })

  it('offers Reassign and Watch in each row’s menu, without Watch on a memo the person may not read', async () => {
    const user = userEvent.setup()
    teamHandler()
    const bodies = bulkHandler((body) => ({ results: body.ids.map((id) => ({ id, outcome: 'OK' })) }))
    renderRoute('/inbox?tab=team')
    const table = await screen.findByRole('table', { name: 'Team' }, { timeout: 5000 })
    await within(table).findByRole('link', { name: 'Office lease extension' })

    await user.click(within(table).getByRole('button', { name: 'More actions for Restricted memo' }))
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Reassign'])
    await user.click(screen.getByRole('menuitem', { name: 'Reassign' }))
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

  it('follows memos I act on by default, emails a daily digest by default, and saves changes', async () => {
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

    const auto = await screen.findByRole('switch', { name: 'Follow memos I act on' }, { timeout: 5000 })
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
