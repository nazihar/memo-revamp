import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ApprovalsDashboard,
  InboxItem,
  InboxPage,
  MyForumResponse,
  NotificationPage,
  SavedSearchView,
  TeamPage,
} from '@/api/generated/types.gen'
import { API_ORIGIN, myForumsHandler, server, sessionHandler, signedInSession } from '@/test/msw'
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
      stepName: null,
      memo: { id: 'm3', reference: 'PRC/2026/0087', subject: 'Vendor onboarding', restricted: false },
      claimedBy: { id: ME, name: 'Nadia Karim' },
    }),
    task({ taskId: 'k4', kind: 'CLARIFY', memo: { id: 'm4', reference: null, subject: null, restricted: true } }),
    task({
      taskId: 'k5',
      memo: { id: 'm5', reference: 'FIN/2026/0298', subject: 'ATM fleet replacement', restricted: false },
      shared: true,
    }),
  ],
  nextCursor: 'next',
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
      params: { device: 'Firefox on Windows' },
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
  over: Partial<{ tasks: InboxPage; notes: NotificationPage; saved: SavedSearchView[] }> = {},
  calls: { read: string[]; scopes: (string | null)[] } = { read: [], scopes: [] },
) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, () => HttpResponse.json<InboxPage>(over.tasks ?? tasks)),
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
      const url = new URL(request.url)
      calls.scopes.push(url.searchParams.get('scope'))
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
      http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, pending),
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, pending),
      http.get(`${API_ORIGIN}/api/v1/saved-searches`, pending),
    )
    renderRoute('/')

    expect(await screen.findByRole('heading', { level: 1, name: 'Good morning, Nadia' })).toBeInTheDocument()
    expect(screen.getByText('Tuesday, 17 November 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')
    for (const name of ['Needs your decision', 'Notifications', 'Saved searches']) {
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
    expect(within(card).getByText('More are waiting in your Inbox.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('asks for the five tasks due first', async () => {
    const asked: string[] = []
    homeHandlers()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, ({ request }) => {
        asked.push(new URL(request.url).search)
        return HttpResponse.json<InboxPage>({ items: [task()], nextCursor: null })
      }),
    )
    renderRoute('/')
    const card = await screen.findByRole('region', { name: 'Needs your decision' })
    expect(await within(card).findByText('Nothing else in your Inbox.')).toBeInTheDocument()
    expect(asked).toEqual(['?sort=due&limit=5'])
  })

  it('words the due chip by the day', () => {
    const intl = createIntl({ locale: 'en', timeZone: undefined })
    const now = new Date(2026, 10, 17, 9, 0)
    const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString()
    expect(dueWords(intl, at(16, 15), now)).toBe('Overdue 1 day')
    expect(dueWords(intl, at(14, 15), now)).toBe('Overdue 3 days')
    expect(dueWords(intl, at(17, 8, 30), now)).toMatch(/^Overdue since 0?8:30/)
    expect(dueWords(intl, at(17, 17), now)).toMatch(/^Due today, (17:00|0?5:00 PM)$/)
    expect(dueWords(intl, at(18, 10), now)).toBe('Due tomorrow')
    expect(dueWords(intl, at(20, 10), now)).toBe('Due in 3 days')
    expect(dueWords(intl, at(28, 10), now)).toBe('Due Nov 28')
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
      http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, () =>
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
    const line = await screen.findByRole('link', { name: /^My committees/ })
    expect(line).toHaveAttribute('href', '/me/committees')
    expect(line).toHaveTextContent('Management Credit Committee')
    expect(line).not.toHaveTextContent('Old Committee')
  })

  it('on a phone, puts the cards in the HomePhone order without Saved searches', async () => {
    media.phone = true
    homeHandlers()
    server.use(headHandler(), myForumsHandler([seat]))
    const { container } = renderRoute('/')

    await screen.findByRole('region', { name: 'Your unit · Credit Risk' })
    await screen.findByRole('link', { name: /^My committees/ })
    expect(cardTitles()).toEqual(['Needs your decision', 'Your unit · Credit Risk', 'Notifications'])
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
