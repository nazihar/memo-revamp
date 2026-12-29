import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  AdminTaskPage,
  ForumTypeResponse,
  MailLogPage,
  MemoType,
  UserCountsResponse,
} from '@/api/generated/types.gen'
import { PHONE_QUERY } from '@/lib/use-media-query'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const DAY = 86_400_000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString()

const nobody: UserCountsResponse = {
  invited: 0,
  active: 12,
  locked: 0,
  deactivated: 3,
  lockedOut: { count: 0, people: [] },
}
const farid = { id: 'u-farid', name: 'Farid Karim' }
const mehnaz = { id: 'u-mehnaz', name: 'Mehnaz Rahman' }
const calm: AdminTaskPage = { items: [], total: 5, blocked: 0, overdue: 0 }

const inReview = (name: string, by: { id: string; name: string }, days: number) =>
  ({
    id: `t-${name}`,
    name,
    code: 'CRP',
    active: true,
    publishedVersion: 4,
    version: 4,
    pending: { number: 5, state: 'IN_REVIEW', submittedBy: by, submittedAt: daysAgo(days) },
  }) as unknown as MemoType
const selina = { id: 'u-selina', name: 'Selina Begum' }

function handlers(
  options: {
    tasks?: Partial<AdminTaskPage>
    failed?: number
    users?: Partial<UserCountsResponse>
    types?: MemoType[]
    forumTypes?: ForumTypeResponse[]
    imports?: string[]
  } = {},
) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler([
      'workflow.tasks.reassign',
      'notification.settings.manage',
      'identity.users.manage',
      'memo.types.approve',
      'forum.types.approve',
      'memo.import',
      'tenant.settings.manage',
      'audit.read',
    ]),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/tasks`, () =>
      HttpResponse.json<AdminTaskPage>({ ...calm, ...options.tasks }),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/mail-log`, ({ request }) => {
      // Only the failed ones of the last week are counted.
      const asked = new URL(request.url).searchParams
      expect([asked.get('status'), asked.get('days')]).toEqual(['FAILED', '7'])
      return HttpResponse.json<MailLogPage>({ entries: [], total: options.failed ?? 0 })
    }),
    http.get(`${API_ORIGIN}/api/v1/admin/users/counts`, () =>
      HttpResponse.json<UserCountsResponse>({ ...nobody, ...options.users }),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types`, () => HttpResponse.json<MemoType[]>(options.types ?? [])),
    http.get(`${API_ORIGIN}/api/v1/admin/forum-types`, () =>
      HttpResponse.json<ForumTypeResponse[]>(options.forumTypes ?? []),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/imports`, () =>
      HttpResponse.json({
        batches: (options.imports ?? []).map((state, i) => ({ id: `b${String(i)}`, name: 'Archive', state })),
      }),
    ),
  ]
}

const waitingRegion = () => screen.findByRole('region', { name: 'Waiting for you' })
const figures = () => screen.findByRole('list', { name: 'Your organisation in figures' })

function onAPhone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query === PHONE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('administration overview', () => {
  it('shows only the areas the viewer may use, in groups, and no figures without the lists behind them', async () => {
    server.use(sessionHandler(signedInSession(true)), accessHandler(['tenant.settings.manage', 'audit.read']))
    const { container } = renderRoute('/admin')

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    const settings = await screen.findByRole('region', { name: 'Settings' })
    expect(within(settings).getByRole('link', { name: 'Security Sign-in, passwords and lockout' })).toBeInTheDocument()
    const records = screen.getByRole('region', { name: 'Records' })
    expect(within(records).getByRole('link', { name: 'Audit Who changed what' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'People and access' })).not.toBeInTheDocument()
    expect(within(await waitingRegion()).getByText('Nothing is waiting for you.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Your organisation in figures' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('says what to do, the most urgent first, and says it once', async () => {
    server.use(
      ...handlers({
        tasks: { blocked: 4, oldestBlockedAt: daysAgo(6) },
        failed: 12,
        users: { locked: 2, lockedOut: { count: 2, since: new Date().toISOString(), people: [farid, mehnaz] } },
        types: [inReview('Credit facility', selina, 1)],
        forumTypes: [
          {
            id: 'f1',
            code: 'BC',
            name: 'Board committee',
            active: true,
            committees: 1,
            openVersion: 2,
            openState: 'IN_REVIEW',
            openSubmittedBy: selina,
            openSubmittedAt: daysAgo(2),
          },
        ],
      }),
    )
    const { container } = renderRoute('/admin')

    const rows = await within(await waitingRegion()).findAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Let back in2 people are locked outFarid Karim and Mehnaz RahmanSince today',
      'Give to someone else4 tasks are stuckTheir approver has left or can’t actOldest: 6 days',
      'Check12 emails could not be deliveredLast 7 days',
      'ReviewBoard committee, version 2Committee type, sent by Selina Begum2 days ago',
      'ReviewCredit facility, version 5Memo type, sent by Selina BegumYesterday',
    ])
    const links = rows.map((row) => within(row).getByRole('link').getAttribute('href'))
    expect(links).toEqual([
      '/admin/users?status=LOCKED',
      '/admin/workflow/tasks?show=BLOCKED',
      '/admin/email?log=failed',
      '/admin/committee-types/f1?version=2',
      '/admin/memo-types/t-Credit facility?version=5'.replace(' ', '%20'),
    ])
    // The counts are not repeated beside the settings.
    expect(screen.getByRole('link', { name: 'Open tasks Give a task to someone else' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Users Invite people, reset sign-in' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('opens the person when one is locked out, and counts those it does not name', async () => {
    const since = new Date().toISOString()
    server.use(...handlers({ users: { locked: 1, lockedOut: { count: 1, since, people: [farid] } } }))
    const { unmount } = renderRoute('/admin')
    expect(await screen.findByRole('link', { name: '1 person is locked out' })).toHaveAttribute(
      'href',
      '/admin/users/u-farid',
    )
    unmount()

    server.use(...handlers({ users: { locked: 5, lockedOut: { count: 5, since, people: [farid, mehnaz] } } }))
    renderRoute('/admin')
    expect(await screen.findByText('Farid Karim, Mehnaz Rahman and 3 more')).toBeInTheDocument()
  })

  it('leaves out what needs nobody: a lock that has run out, one’s own version, a running import', async () => {
    const me = { id: signedInSession().user?.id ?? '', name: 'Nadia Karim' }
    server.use(
      ...handlers({ users: { locked: 1 }, types: [inReview('Mine', me, 1)], imports: ['IMPORTING', 'COMPLETED'] }),
    )
    renderRoute('/admin')

    expect(await within(await waitingRegion()).findByText('Nothing is waiting for you.')).toBeInTheDocument()
    expect(
      await screen.findByRole('link', { name: 'Import · 1 in progress Bring memos from an earlier system' }),
    ).toBeInTheDocument()
  })

  it('shows the three figures, each opening its list', async () => {
    server.use(
      ...handlers({
        tasks: { overdue: 14 },
        users: {
          active: 1310,
          locked: 3,
          invited: 9,
          oldestInvitedAt: daysAgo(22),
          lockedOut: { count: 2, since: new Date().toISOString(), people: [farid, mehnaz] },
        },
      }),
    )
    renderRoute('/admin')

    const links = within(await figures()).getAllByRole('link')
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['People using memo1,313All can sign in, except 2', '/admin/users'],
      ['Invited, not joined yet9Longest: 3 weeks', '/admin/users?status=INVITED'],
      ['Overdue tasks14In the whole organisation', '/admin/workflow/tasks?show=OVERDUE'],
    ])
  })

  it('never says that nothing is waiting when a read failed, and asks again', async () => {
    let broken = true
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/memo-types`, () =>
        broken ? HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 }) : HttpResponse.json([]),
      ),
      ...handlers(),
    )
    const user = userEvent.setup()
    renderRoute('/admin')

    const waiting = await waitingRegion()
    expect(
      await within(waiting).findByText('Some of what may be waiting for you could not be loaded.', undefined, {
        timeout: 5000,
      }),
    ).toBeInTheDocument()
    expect(within(waiting).queryByText('Nothing is waiting for you.')).not.toBeInTheDocument()
    broken = false
    await user.click(within(waiting).getByRole('button', { name: 'Try again' }))
    expect(await within(waiting).findByText('Nothing is waiting for you.')).toBeInTheDocument()
  })

  it('on a phone puts what is waiting before the figures, and opens a group when tapped', async () => {
    onAPhone()
    server.use(...handlers({ failed: 1 }))
    const user = userEvent.setup()
    const { container } = renderRoute('/admin')

    const row = await figures()
    const waiting = await waitingRegion()
    expect(waiting.compareDocumentPosition(row)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    const group = screen.getByRole('button', { name: 'People and access' })
    expect(group).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: /^Users/ })).not.toBeInTheDocument()

    await user.click(group)
    expect(group).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Users Invite people, reset sign-in' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(group)
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /^Users/ })).not.toBeInTheDocument()
    })
  })
})

describe('the lists the overview opens', () => {
  it('open on the tab the link names', async () => {
    server.use(...handlers())
    renderRoute('/admin/workflow/tasks?show=OVERDUE')
    expect(await screen.findByRole('tab', { name: /^Overdue/ })).toHaveAttribute('aria-selected', 'true')
  })
})
