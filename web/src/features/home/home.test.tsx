import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ENGLISH_FORMATS } from '@/lib/day'
import type {
  ApprovalsDashboard,
  BoxItem,
  BoxPage,
  CommitteeWorkItem,
  CommitteeWorkResponse,
  InboxItem,
  InboxPage,
  InboxSummary,
  MyForumResponse,
  NotificationPage,
  SavedSearchView,
  TeamPage,
} from '@/api/generated/types.gen'
import {
  API_ORIGIN,
  myCommitteeWorkHandler,
  myForumsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { dueWords } from './due'
import { dayPart, firstName, longDay } from './greeting'

const ME = signedInSession().user!.id

const task = (over: Partial<InboxItem> = {}): InboxItem => ({
  taskId: 'k1',
  assignedAt: '2026-11-10T09:00:00Z',
  kind: 'DECIDE',
  memo: { id: 'm1', reference: 'CR/2026/0142', subject: 'Credit line renewal for Meghna Agro', restricted: false },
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
    task({ dueAt: new Date(Date.now() - 2 * 86_400_000).toISOString() }),
    task({
      taskId: 'k2',
      memo: { id: 'm2', reference: 'FIN/2026/0326', subject: 'Credit Risk unit budget, FY2027', restricted: false },
      actingFor: { id: 'p9', name: 'N. Jahan' },
    }),
    task({
      taskId: 'k3',
      kind: 'OPINION',
      action: 'GIVE_OPINION',
      stepName: null,
      memo: { id: 'm3', reference: 'PRC/2026/0087', subject: 'Vendor onboarding', restricted: false },
      claimedBy: { id: ME, name: 'Nadia Karim' },
    }),
    task({
      taskId: 'k4',
      kind: 'CLARIFY',
      action: 'ANSWER',
      memo: { id: 'm4', reference: null, subject: null, restricted: true },
    }),
    task({
      taskId: 'k5',
      memo: { id: 'm5', reference: 'FIN/2026/0298', subject: 'ATM fleet replacement', restricted: false },
      shared: true,
    }),
  ],
  nextCursor: 'next',
  total: 8,
}

/** Farhana's figures (the Home board): 8 tasks, 2 overdue, 3 due this week, 3 memos in review, 1 returned. */
const summary: InboxSummary = { tasks: 8, overdue: 2, dueThisWeek: 3, inReview: 3, returned: 1 }

/** The person's own figures by age (`scope=me`): the oldest task is 6–10 working days old. */
const mine: ApprovalsDashboard = {
  scope: 'me',
  from: '2026-08-24',
  to: '2026-11-17',
  overdue: 2,
  pendingByAge: [
    { bucket: '0-2', count: 4 },
    { bucket: '3-5', count: 2 },
    { bucket: '6-10', count: 2 },
    { bucket: '10+', count: 0 },
  ],
  pendingByPerson: [],
  cycleTimes: [],
  throughput: [],
}

const memo = (over: Partial<BoxItem> = {}): BoxItem => ({
  id: 'r1',
  subject: 'Branch network risk review, Q3',
  reference: 'RSK/2026/0044',
  round: 2,
  status: 'RETURNED',
  holders: [],
  updatedAt: '2026-11-16T10:00:00Z',
  ...over,
})

/** Your memos' three reads: returned, in review, drafts. */
const boxes: Record<string, BoxPage> = {
  RETURNED: {
    items: [
      memo({
        returned: {
          at: new Date(Date.now() - 86_400_000).toISOString(),
          by: { id: 'p1', name: 'Rafiq Chowdhury' },
          remark: 'Add the Sylhet branch figures.',
        },
      }),
    ],
  },
  IN_REVIEW: {
    items: [
      memo({
        id: 'v1',
        subject: 'Credit policy update for SME lending',
        reference: 'POL/2026/0019',
        status: 'IN_REVIEW',
        holders: [{ id: 'p1', name: 'Rafiq Chowdhury' }],
      }),
      memo({
        id: 'v2',
        subject: 'Annual credit risk appetite statement',
        reference: 'RSK/2026/0039',
        status: 'IN_REVIEW',
        withForum: 'Management Credit Committee',
      }),
    ],
  },
  drafts: {
    items: [
      memo({
        id: 'd1',
        subject: 'Credit committee calendar 2027',
        reference: null,
        status: 'DRAFT',
        round: 1,
        updatedAt: new Date(2026, 10, 5, 12).toISOString(),
      }),
      memo({ id: 'd2', subject: 'Second draft', reference: null, status: 'DRAFT', round: 1 }),
    ],
  },
}

const notifications: NotificationPage = {
  items: [
    {
      id: 'n1',
      category: 'ADMINISTRATION',
      kind: 'ROLE_GRANTED',
      params: { role: 'Auditor' },
      link: '/memos/m1',
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'n2',
      category: 'SECURITY',
      kind: 'SIGN_IN_ALERT',
      params: { device: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0' },
      link: null,
      read: true,
      createdAt: '2026-11-01T09:00:00Z',
    },
  ],
}

const saved = (id: string, name: string): SavedSearchView => ({
  id,
  name,
  version: 1,
  createdAt: '2026-11-01T09:00:00Z',
  updatedAt: '2026-11-01T09:00:00Z',
  criteria: { q: 'Meghna', types: [], statuses: [], units: [], sources: [], origins: [], sort: 'RELEVANCE' },
  labels: { types: [], units: [] },
})

const unit: ApprovalsDashboard = {
  scope: 'unit:u1',
  unit: { id: 'u1', name: 'Credit Risk' },
  from: '2026-08-24',
  to: '2026-11-17',
  overdue: 7,
  pendingByAge: [
    { bucket: '0-2', count: 14 },
    { bucket: '3-5', count: 11 },
    { bucket: '6-10', count: 8 },
    { bucket: '10+', count: 5 },
  ],
  pendingByPerson: [
    { person: { id: 'a', name: 'Rafiq Chowdhury' }, overdue: 3, pending: 9 },
    { person: { id: 'b', name: 'Sadia Islam' }, overdue: 3, pending: 6 },
    { person: { id: 'c', name: 'Abdul Kader' }, overdue: 3, pending: 6 },
    { person: { id: 'd', name: 'Mina Das' }, overdue: 1, pending: 12 },
  ],
  cycleTimes: [],
  throughput: [],
}

const seat: MyForumResponse = {
  forumId: 'f1',
  name: 'Management Credit Committee',
  code: 'MCC',
  status: 'ACTIVE',
  role: 'MEMBER',
  voting: true,
  attributes: [],
  state: 'IN_OFFICE',
  startsOn: '2024-01-01',
  termNumber: 1,
  canOpen: true,
}

/** The reads Home makes, each answering [over]'s body, or the default. */
function homeHandlers(
  over: Partial<{
    tasks: InboxPage
    notes: NotificationPage
    saved: SavedSearchView[]
    summary: InboxSummary
    boxes: Record<string, BoxPage>
  }> = {},
  calls: { read: string[]; scopes: (string | null)[]; bodies: unknown[]; boxes: string[]; summaries: number } = {
    read: [],
    scopes: [],
    bodies: [],
    boxes: [],
    summaries: 0,
  },
) {
  server.use(
    http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, async ({ request }) => {
      calls.bodies.push(await request.json())
      return HttpResponse.json<InboxPage>(over.tasks ?? tasks)
    }),
    http.get(`${API_ORIGIN}/api/v1/inbox/summary`, () => {
      calls.summaries += 1
      return HttpResponse.json<InboxSummary>(over.summary ?? summary)
    }),
    http.get(`${API_ORIGIN}/api/v1/memos`, ({ request }) => {
      const url = new URL(request.url)
      calls.boxes.push(url.search)
      const key = url.searchParams.get('status') ?? url.searchParams.get('box') ?? ''
      return HttpResponse.json<BoxPage>((over.boxes ?? boxes)[key] ?? { items: [] })
    }),
    http.get(`${API_ORIGIN}/api/v1/me/notifications`, () =>
      HttpResponse.json<NotificationPage>(over.notes ?? notifications),
    ),
    http.post(`${API_ORIGIN}/api/v1/me/notifications/:id/read`, ({ params }) => {
      calls.read.push(String(params.id))
      return new HttpResponse(null, { status: 204 })
    }),
    http.get(`${API_ORIGIN}/api/v1/saved-searches`, () =>
      HttpResponse.json<SavedSearchView[]>(over.saved ?? [saved('s1', 'Meghna Agro — everything')]),
    ),
    http.get(`${API_ORIGIN}/api/v1/dashboards/approvals`, ({ request }) => {
      // The age line's own figures; the unit's are Your unit's.
      const scope = new URL(request.url).searchParams.get('scope')
      if (scope === 'me') return HttpResponse.json<ApprovalsDashboard>(mine)
      calls.scopes.push(scope)
      return HttpResponse.json<ApprovalsDashboard>(unit)
    }),
  )
  return calls
}

/** A head of Credit Risk who also oversees Corporate Banking (the team view's units). */
const headHandler = () =>
  http.get(`${API_ORIGIN}/api/v1/inbox/team`, () =>
    HttpResponse.json<TeamPage>({
      items: [],
      units: [
        { id: 'u2', name: 'Corporate Banking' },
        { id: 'u1', name: 'Credit Risk' },
      ],
    }),
  )

beforeEach(() => {
  server.use(sessionHandler({ ...signedInSession(), today: '2026-11-17' }))
})

afterEach(() => {
  vi.useRealTimers()
})

/** An element's text without the bidi isolates around references. */
const plain = (el: Element | undefined) =>
  (el?.textContent ?? '').replaceAll(String.fromCharCode(0x2068), '').replaceAll(String.fromCharCode(0x2069), '')

/** The h2 of each card, in the page's order. */
const cardTitles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

describe('Home', () => {
  it('shows the date and the greeting before any card has its data, each card with its skeleton', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 17, 9, 30))
    const pending = async () => {
      await delay('infinite')
      return new HttpResponse(null)
    }
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, pending),
      http.get(`${API_ORIGIN}/api/v1/inbox/summary`, pending),
      http.get(`${API_ORIGIN}/api/v1/memos`, pending),
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, pending),
      http.get(`${API_ORIGIN}/api/v1/saved-searches`, pending),
    )
    renderRoute('/')

    expect(await screen.findByRole('heading', { level: 1, name: 'Good morning, Nadia' })).toBeInTheDocument()
    expect(screen.getByText('Tuesday, 17 November 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')
    for (const name of ['Needs your decision', 'Your memos', 'Notifications', 'Saved searches']) {
      expect(within(await screen.findByRole('region', { name })).getByText('Loading…')).toBeInTheDocument()
    }
  })

  it('greets by the browser’s hour and by the first word of the name, keeping a name whose first word ends in “.”', () => {
    expect(dayPart(new Date(2026, 10, 17, 0, 5))).toBe('morning')
    expect(dayPart(new Date(2026, 10, 17, 11, 59))).toBe('morning')
    expect(dayPart(new Date(2026, 10, 17, 12, 0))).toBe('afternoon')
    expect(dayPart(new Date(2026, 10, 17, 17, 59))).toBe('afternoon')
    expect(dayPart(new Date(2026, 10, 17, 18, 0))).toBe('evening')
    expect(firstName('Farhana Rahman')).toBe('Farhana')
    expect(firstName('  Imran   Hossain ')).toBe('Imran')
    expect(firstName('Md. Abdul  Karim')).toBe('Md. Abdul Karim')
    expect(firstName('Demo')).toBe('Demo')
    const en = createIntl({ locale: 'en' })
    expect(longDay(en, '2026-11-17')).toBe('Tuesday, 17 November 2026')
  })

  it('says good evening after six', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 17, 19, 0))
    homeHandlers()
    renderRoute('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Good evening, Nadia' })).toBeInTheDocument()
  })

  it('lists the next decisions with what to do, the note and the due chip, and says more wait', async () => {
    homeHandlers()
    const { container } = renderRoute('/')

    const card = await screen.findByRole('region', { name: 'Needs your decision' })
    expect(within(card).getByRole('link', { name: 'Open Inbox' })).toHaveAttribute('href', '/inbox')
    const rows = await within(card).findAllByRole('listitem')
    expect(rows).toHaveLength(5)
    expect(within(rows[0]!).getByRole('link', { name: 'Credit line renewal for Meghna Agro' })).toHaveAttribute(
      'href',
      '/memos/m1',
    )
    expect(plain(rows[0])).toContain('CR/2026/0142 · Approve')
    expect(within(rows[0]!).getByText('Overdue 2 days')).toHaveAttribute('data-tone', 'overdue')
    expect(plain(rows[1])).toContain('FIN/2026/0326 · Approve · Acting for N. Jahan')
    expect(plain(rows[2])).toContain('PRC/2026/0087 · Give opinion · Claimed by you')
    // A memo the reader may not see: no subject, no reference, no link.
    expect(rows[3]).toHaveTextContent('Restricted memo')
    expect(rows[3]).toHaveTextContent('Answer')
    expect(within(rows[3]!).queryByRole('link')).toBeNull()
    expect(plain(rows[4])).toContain('FIN/2026/0298 · Approve · Shared')
    // 8 tasks, 5 shown; the 3 due this week are among them (the order is due first).
    expect(await within(card).findByText('3 more in your Inbox, none due this week.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('asks for the five tasks due first', async () => {
    const calls = homeHandlers({ tasks: { items: [task()], nextCursor: null, total: 1 } })
    renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Needs your decision' })
    expect(await within(card).findByText('Nothing else in your Inbox.')).toBeInTheDocument()
    expect(calls.bodies).toEqual([{ sort: 'DUE', limit: 5 }])
  })

  it('words the due chip by the day', () => {
    const intl = createIntl({ locale: ENGLISH_FORMATS, timeZone: undefined })
    const now = new Date(2026, 10, 17, 9, 0)
    const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString()
    expect(dueWords(intl, at(16, 15), now)).toBe('Overdue 1 day')
    expect(dueWords(intl, at(14, 15), now)).toBe('Overdue 3 days')
    expect(dueWords(intl, at(17, 8, 30), now)).toMatch(/^Overdue since 0?8:30/)
    expect(dueWords(intl, at(17, 17), now)).toMatch(/^Due today, (17:00|0?5:00 PM)$/)
    expect(dueWords(intl, at(18, 10), now)).toBe('Due tomorrow')
    expect(dueWords(intl, at(20, 10), now)).toBe('Due in 3 days')
    expect(dueWords(intl, at(28, 10), now)).toBe('Due 28 Nov')
  })

  it('shows each card’s empty state', async () => {
    homeHandlers({ tasks: { items: [], nextCursor: null }, notes: { items: [] }, saved: [] })
    renderRoute('/')
    expect(await screen.findByText('Nothing is waiting for your decision.')).toBeInTheDocument()
    expect(await screen.findByText('You have no notifications.')).toBeInTheDocument()
    expect(await screen.findByText('No saved searches yet. Save one on the Search page.')).toBeInTheDocument()
  })

  it('shows a failed card’s section error with the reference while the other cards stay; Try again reads again', async () => {
    const user = userEvent.setup()
    homeHandlers()
    let fail = true
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, () =>
        fail
          ? HttpResponse.json(
              { type: 'about:blank', title: 'Server error', status: 500, correlationId: 'c0ffee12' },
              { status: 500 },
            )
          : HttpResponse.json<InboxPage>(tasks),
      ),
    )
    renderRoute('/')

    const card = await screen.findByRole('region', { name: 'Needs your decision' })
    const alert = await within(card).findByRole('alert')
    expect(alert).toHaveTextContent('Your tasks could not be loaded.')
    expect(alert).toHaveTextContent('c0ffee12')
    const notes = screen.getByRole('region', { name: 'Notifications' })
    expect(await within(notes).findByRole('link', { name: /^Unread: You were given the role Auditor/ })).toBeVisible()
    expect(screen.getByRole('region', { name: 'Saved searches' })).not.toHaveTextContent('could not be loaded')

    fail = false
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await within(card).findByRole('link', { name: 'Credit line renewal for Meghna Agro' })).toBeInTheDocument()
  })

  it('lists the four latest notifications, the unread in bold, and marks one read when it is opened', async () => {
    const user = userEvent.setup()
    const calls = homeHandlers()
    const asked: string[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('limit') ?? '')
        return HttpResponse.json<NotificationPage>(notifications)
      }),
    )
    const { router } = renderRoute('/')

    const card = await screen.findByRole('region', { name: 'Notifications' })
    expect(within(card).getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/notifications')
    const unread = await within(card).findByRole('link', { name: /^Unread: You were given the role Auditor/ })
    expect(within(card).getByText(/^New sign-in to your account from Firefox/)).not.toHaveClass('font-semibold')
    expect(asked).toContain('4')
    await user.click(unread)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect(calls.read).toEqual(['n1'])
  })

  it('lists saved searches, each opening the Search page with its words in the fragment', async () => {
    homeHandlers({ saved: [1, 2, 3, 4, 5, 6].map((n) => saved(`s${String(n)}`, `Search ${String(n)}`)) })
    renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Saved searches' })
    const links = await within(card).findAllByRole('link', { name: /^Search \d$/ })
    expect(links).toHaveLength(5)
    expect(links[0]).toHaveAttribute('href', '/search#q=Meghna')
    expect(within(card).getByRole('link', { name: 'All' })).toHaveAttribute('href', '/search/saved')
  })

  it('has no Your unit card without a unit scope', async () => {
    const calls = homeHandlers()
    renderRoute('/')
    await screen.findByRole('region', { name: 'Needs your decision' })
    await screen.findByRole('link', { name: /^Unread: / })
    expect(screen.queryByRole('region', { name: 'Your unit' })).toBeNull()
    expect(calls.scopes).toEqual([])
  })

  it('shows a head their first unit’s figures, who is most overdue, and the dashboard for each unit', async () => {
    const calls = homeHandlers()
    server.use(headHandler())
    const { container } = renderRoute('/')

    const card = await screen.findByRole('region', { name: 'Your unit' })
    expect(within(card).getByRole('link', { name: 'Open the dashboard' })).toHaveAttribute(
      'href',
      '/dashboards/approvals?scope=unit%3Au2',
    )
    // The first unit by name.
    expect(calls.scopes).toEqual(['unit:u2'])
    const figures = await within(card).findAllByRole('definition')
    expect(figures.map((f) => f.textContent)).toEqual(['38', '7', '5'])
    expect(
      within(card)
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['Waiting', 'Overdue', 'Over 10 days'])
    const legend = within(card).getByRole('list', { name: 'Waiting by working days' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['0–2 days14', '3–5 days11', '6–10 days8', 'Over 10 days5'])
    // Most overdue, then most waiting, then by name.
    expect(within(card).getByRole('link', { name: /^Most overdue: / })).toHaveTextContent(
      'Most overdue: Rafiq Chowdhury, 3 overdue of 9 waiting',
    )
    expect(within(card).getByRole('link', { name: 'Credit Risk' })).toHaveAttribute(
      'href',
      '/dashboards/approvals?scope=unit%3Au1',
    )
    expect(card).toHaveTextContent('You also see Credit Risk in the dashboard.')
    await expectNoA11yViolations(container)
  })

  it('says nobody is overdue when nobody is', async () => {
    homeHandlers()
    server.use(
      headHandler(),
      http.get(`${API_ORIGIN}/api/v1/dashboards/approvals`, () =>
        HttpResponse.json<ApprovalsDashboard>({
          ...unit,
          overdue: 0,
          pendingByPerson: unit.pendingByPerson.map((p) => ({ ...p, overdue: 0 })),
        }),
      ),
    )
    renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Your unit' })
    expect(await within(card).findByRole('link', { name: 'Nobody is overdue.' })).toBeInTheDocument()
  })

  it('names the committees the person sits on', async () => {
    homeHandlers()
    server.use(myForumsHandler([seat, { ...seat, forumId: 'f2', name: 'Old Committee', state: 'ENDED' }]))
    renderRoute('/')
    const line = await screen.findByRole('link', { name: /^Your committees/ })
    expect(line).toHaveAttribute('href', '/committees')
    expect(line).toHaveTextContent('Management Credit Committee')
    expect(line).not.toHaveTextContent('Old Committee')
  })

  it('on a phone, puts the cards in the HomePhone order without Saved searches', async () => {
    media.phone = true
    homeHandlers()
    server.use(headHandler(), myForumsHandler([seat]))
    const { container } = renderRoute('/')

    await screen.findByRole('region', { name: 'Your unit · Credit Risk' })
    await screen.findByRole('link', { name: /^Your committees/ })
    expect(cardTitles()).toEqual(['Needs your decision', 'Your unit · Credit Risk', 'Your memos', 'Notifications'])
    expect(screen.queryByRole('region', { name: 'Saved searches' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'New memo' })).toBeNull()
    // The compact card: one line of figures, a link to the dashboard.
    const unitCard = screen.getByRole('region', { name: 'Your unit · Credit Risk' })
    expect(within(unitCard).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/dashboards/approvals?scope=unit%3Au2',
    )
    expect(unitCard).toHaveTextContent('38 waiting · 7 overdue · 5 over 10 days')
    await expectNoA11yViolations(container)
  })
})

/** At a glance, Your memos and Needs your decision's figures (redesign E04 T11, design §3.2). */
describe('Home’s counts', () => {
  it('shows At a glance: four tiles, each a link named by its sentence, the oldest age under Waiting for you', async () => {
    homeHandlers()
    const { container } = renderRoute('/')
    const glance = await screen.findByRole('navigation', { name: 'At a glance' })
    const tiles = await within(glance).findAllByRole('link')
    expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual([
      'Waiting for you: 8. Oldest: 6–10 working days',
      'Overdue: 2. Show them',
      'Your memos in review: 3. Ongoing',
      'Returned to you: 1. Change and resubmit',
    ])
    expect(tiles.map((t) => t.getAttribute('href'))).toEqual([
      '/inbox',
      '/inbox?due=overdue',
      '/inbox?tab=progress&part=wrote&status=review',
      // One memo returned: the tile opens it.
      '/memos/r1',
    ])
    expect(tiles[0]).toHaveTextContent('Waiting for you8Oldest: 6–10 working days')
    await expectNoA11yViolations(container)
  })

  it('says nothing overdue and nothing to change at 0, and opens Change and resubmit when more than one is back', async () => {
    homeHandlers({ summary: { tasks: 1, overdue: 0, dueThisWeek: 0, inReview: 0, returned: 2 } })
    renderRoute('/')
    const glance = await screen.findByRole('navigation', { name: 'At a glance' })
    expect(await within(glance).findByRole('link', { name: 'Overdue: 0. Nothing overdue' })).toBeInTheDocument()
    expect(within(glance).getByRole('link', { name: 'Your memos in review: 0. None' })).toBeInTheDocument()
    expect(within(glance).getByRole('link', { name: 'Returned to you: 2. Change and resubmit' })).toHaveAttribute(
      'href',
      '/inbox?tab=tasks&ask=resubmit',
    )
  })

  it('still shows the four figures when the age line’s read fails, with Open Inbox instead', async () => {
    homeHandlers()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/dashboards/approvals`, () =>
        HttpResponse.json({ type: 'about:blank', title: 'Server error', status: 500 }, { status: 500 }),
      ),
    )
    renderRoute('/')
    const glance = await screen.findByRole('navigation', { name: 'At a glance' })
    expect(await within(glance).findByRole('link', { name: 'Waiting for you: 8. Open Inbox' })).toBeInTheDocument()
    expect(within(glance).getAllByRole('link')).toHaveLength(4)
    expect(glance).not.toHaveTextContent('Oldest')
  })

  it('shows its section error when the summary fails, while the cards stay', async () => {
    homeHandlers()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/summary`, () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Server error', status: 500, correlationId: 'f1ee7e57' },
          { status: 500 },
        ),
      ),
    )
    renderRoute('/')
    const alert = await screen.findByText('Your figures could not be loaded.')
    expect(alert.closest('[role="alert"]')).toHaveTextContent('f1ee7e57')
    expect(screen.queryByRole('navigation', { name: 'At a glance' })).toBeNull()
    const card = screen.getByRole('region', { name: 'Needs your decision' })
    expect(await within(card).findByRole('link', { name: 'Credit line renewal for Meghna Agro' })).toBeInTheDocument()
  })

  it('on a phone, puts the four tiles in a 2 × 2 grid with the age line under it', async () => {
    media.phone = true
    homeHandlers()
    renderRoute('/')
    const glance = await screen.findByRole('navigation', { name: 'At a glance' })
    expect(glance).toHaveClass('grid-cols-2')
    expect(await within(glance).findByRole('link', { name: /^Your memos in review: 3/ })).toHaveTextContent(
      'In review3',
    )
    expect(glance.parentElement).toHaveTextContent('Oldest: 6–10 working days')
  })

  it('lists Your memos: returned first with when and the remark, then in review, then drafts, four at most', async () => {
    const calls = homeHandlers()
    const { container } = renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Your memos' })
    expect(within(card).getByRole('link', { name: 'Ongoing' })).toHaveAttribute(
      'href',
      '/inbox?tab=progress&part=wrote',
    )
    const rows = await within(card).findAllByRole('listitem')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]!).getByRole('link', { name: 'Branch network risk review, Q3' })).toHaveAttribute(
      'href',
      '/memos/r1',
    )
    expect(plain(rows[0])).toContain('RSK/2026/0044 · back with you since yesterday: “Add the Sylhet branch figures.”')
    expect(rows[0]).toHaveClass('bg-sidebar')
    expect(rows[0]).toHaveTextContent('Returned')
    expect(plain(rows[1])).toContain('POL/2026/0019 · waiting for Rafiq Chowdhury')
    expect(rows[1]).toHaveTextContent('In review')
    expect(plain(rows[2])).toContain('RSK/2026/0039 · with the Management Credit Committee')
    expect(plain(rows[3])).toContain('Not submitted · changed 5 Nov')
    expect(rows[3]).toHaveTextContent('Draft')
    // Once each (the Returned tile may ask for the same page again: one cache entry).
    expect([...new Set(calls.boxes)].sort()).toEqual([
      '?box=drafts&limit=2',
      '?box=sent&status=IN_REVIEW&limit=4',
      '?box=sent&status=RETURNED&limit=4',
    ])
    await expectNoA11yViolations(container)
  })

  it('says when you have no memos in progress, with New memo', async () => {
    homeHandlers({ boxes: {} })
    renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Your memos' })
    expect(await within(card).findByText('You have no memos in progress.')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')
  })

  it('says how many more wait, and leaves out “none due this week” when some due this week are not shown', async () => {
    homeHandlers({ summary: { ...summary, tasks: 9, dueThisWeek: 7 }, tasks: { ...tasks, total: 9 } })
    renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Needs your decision' })
    expect(await within(card).findByText('4 more in your Inbox.')).toBeInTheDocument()
  })

  it('gives a task due soon the amber chip, and its link the My tasks queue, due first', async () => {
    const user = userEvent.setup()
    const soon = new Date(Date.now() + 3 * 3_600_000).toISOString()
    const later = new Date(Date.now() + 5 * 86_400_000).toISOString()
    homeHandlers({
      tasks: {
        items: [task({ dueAt: soon }), task({ taskId: 'k2', dueAt: later })],
        nextCursor: null,
        total: 2,
        dueSoonBefore: new Date(Date.now() + 86_400_000).toISOString(),
      },
    })
    const { router } = renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Needs your decision' })
    const rows = await within(card).findAllByRole('listitem')
    expect(rows[0]!.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'warn')
    expect(rows[1]!.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'neutral')

    await user.click(within(rows[0]!).getByRole('link', { name: 'Credit line renewal for Meghna Agro' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect((router.state.location.state as { queue?: unknown }).queue).toEqual({ sort: 'due', types: [] })
  })
})

/** Your committee work (web redesign E11 T7, design §5): the secretary's card under Needs your decision. */
describe('Your committee work', () => {
  const none = {
    triage: 0,
    unpublishedAgenda: 0,
    suggestionsToAnswer: 0,
    invitationsUndelivered: 0,
    actionsToVerify: 0,
    lateAwaitingChair: 0,
    draftActions: 0,
    minutesToCirculate: 0,
  }
  const mcc: CommitteeWorkItem = {
    forum: { id: 'f1', name: 'Management Credit Committee', code: 'MCC' },
    nextMeeting: { id: 'g1', startsAt: '2026-11-18T03:00:00Z', timeZone: 'Asia/Dhaka' },
    counts: { ...none, triage: 1, unpublishedAgenda: 1, invitationsUndelivered: 2, actionsToVerify: 3 },
  }
  const quiet: CommitteeWorkItem = {
    forum: { id: 'f2', name: 'Board Risk Committee', code: 'BRC' },
    counts: none,
  }
  const work = (...committees: CommitteeWorkItem[]) => myCommitteeWorkHandler({ committees })
  /** A line's name, from the parts it is labelled by (the count, the words, the next meeting). */
  const named = (link: Element) =>
    (link.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')

  it('lists a line per count above zero, each a link to where it is done, under Needs your decision', async () => {
    homeHandlers()
    server.use(work(mcc, quiet))
    const { container } = renderRoute('/')

    const card = await screen.findByRole('region', { name: 'Your committee work' })
    const main = within(screen.getByRole('main')).getAllByRole('heading', { level: 2 })
    expect(main.map((h) => h.textContent).indexOf('Your committee work')).toBe(
      main.map((h) => h.textContent).indexOf('Needs your decision') + 1,
    )
    // One committee with work: the header opens it; the committee with none is left out.
    expect(within(card).getByRole('link', { name: 'Open the committee' })).toHaveAttribute('href', '/committees/f1')
    expect(within(card).getByRole('heading', { level: 3 })).toHaveTextContent('Management Credit Committee')
    expect(card).toHaveTextContent('You are its secretary')
    expect(card).not.toHaveTextContent('Board Risk Committee')
    expect(card).not.toHaveTextContent(/nothing/i)

    const list = within(card).getByRole('list', { name: 'Management Credit Committee' })
    expect(within(list).getByRole('link', { name: '1 paper waiting for triage' })).toBeInTheDocument()
    const lines = within(list).getAllByRole('link')
    expect(lines.map((l) => named(l).replace(/Next meeting: .*/, 'Next meeting'))).toEqual([
      '1 paper waiting for triage',
      '1 agenda to publish Next meeting',
      '2 invitations not delivered Next meeting',
      '3 actions to verify',
    ])
    expect(lines.map((l) => l.getAttribute('href'))).toEqual([
      '/committees/f1?tab=submissions',
      '/meetings/g1/agenda',
      '/meetings/g1?tab=replies',
      '/committees/f1?tab=actions',
    ])
    await expectNoA11yViolations(container)
  })

  it('names each committee with work and gives no header link for more than one; a meeting line without a next meeting opens the committee’s meetings', async () => {
    homeHandlers()
    server.use(
      work(mcc, {
        ...quiet,
        counts: { ...none, lateAwaitingChair: 1, draftActions: 2, minutesToCirculate: 1, suggestionsToAnswer: 4 },
      }),
    )
    renderRoute('/')

    const card = await screen.findByRole('region', { name: 'Your committee work' })
    expect(within(card).queryByRole('link', { name: 'Open the committee' })).toBeNull()
    expect(
      within(card)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Management Credit Committee', 'Board Risk Committee'])
    const brc = within(within(card).getByRole('list', { name: 'Board Risk Committee' })).getAllByRole('link')
    expect(brc.map((l) => [named(l), l.getAttribute('href')])).toEqual([
      ['4 suggestions on the minutes to answer', '/committees/f2?tab=meetings'],
      ['1 late paper waiting for the chair', '/committees/f2?tab=meetings'],
      ['2 draft actions not sent', '/committees/f2?tab=actions'],
      ['1 minutes ready to circulate', '/committees/f2?tab=meetings'],
    ])
  })

  it('is not shown to someone who runs no committee, when every count is zero, or when the read fails', async () => {
    const calls: string[] = []
    homeHandlers()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/committee-work`, () => {
        calls.push('read')
        return HttpResponse.json<CommitteeWorkResponse>({ committees: [] })
      }),
    )
    const first = renderRoute('/')
    await screen.findByRole('region', { name: 'Needs your decision' })
    await waitFor(() => {
      expect(calls).toEqual(['read'])
    })
    expect(screen.queryByRole('region', { name: 'Your committee work' })).toBeNull()
    first.unmount()

    server.use(work(quiet))
    const second = renderRoute('/')
    await screen.findByRole('region', { name: 'Needs your decision' })
    await screen.findByRole('link', { name: /^Unread: / })
    expect(screen.queryByRole('region', { name: 'Your committee work' })).toBeNull()
    second.unmount()

    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/committee-work`, () => {
        calls.push('failed')
        return HttpResponse.json({ type: 'about:blank', title: 'Forbidden', status: 403 }, { status: 403 })
      }),
    )
    renderRoute('/')
    await screen.findByRole('link', { name: /^Unread: / })
    await waitFor(() => {
      expect(calls).toContain('failed')
    })
    expect(screen.queryByRole('region', { name: 'Your committee work' })).toBeNull()
    expect(screen.queryByText(/committee work could not/i)).toBeNull()
  })
})
