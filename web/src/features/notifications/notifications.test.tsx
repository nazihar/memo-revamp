import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NotificationPage, PreferenceView } from '@/api/generated/types.gen'
import { API_ORIGIN, server, sessionHandler, signedInSession, unreadHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { expectFocused } from '@/test/focus'

const page: NotificationPage = {
  items: [
    {
      id: 'n1',
      kind: 'ROLE_GRANTED',
      category: 'ADMINISTRATION',
      params: { role: 'Auditor' },
      createdAt: '2026-11-05T09:00:00Z',
      read: false,
    },
    {
      id: 'n2',
      kind: 'SIGN_IN_ALERT',
      category: 'SECURITY',
      params: { device: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0' },
      createdAt: '2026-11-04T09:00:00Z',
      read: true,
    },
  ],
}

const preferences: PreferenceView[] = [
  { category: 'SECURITY', channel: 'IN_APP', enabled: true, mandatory: true },
  { category: 'SECURITY', channel: 'EMAIL', enabled: true, mandatory: true },
  { category: 'ADMINISTRATION', channel: 'IN_APP', enabled: true, mandatory: false },
  { category: 'ADMINISTRATION', channel: 'EMAIL', enabled: true, mandatory: false },
]

/** Five notifications, the first two unread; the first leads to a memo. */
const latest: NotificationPage = {
  items: [
    { ...page.items[0]!, link: '/memos/m1' },
    { ...page.items[0]!, id: 'n3', params: { role: 'Viewer' } },
    page.items[1]!,
    {
      ...page.items[1]!,
      id: 'n4',
      params: {
        device:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      },
    },
    {
      ...page.items[1]!,
      id: 'n5',
      params: {
        device:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
      },
    },
  ],
}

describe('notification bell', () => {
  /** The bell's list, the read marks and the "read all" calls it makes. */
  function bellHandlers(unread: number) {
    const calls = { limits: [] as (string | null)[], read: [] as string[], readAll: 0 }
    let count = unread
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/me/notifications/unread-count`, () => HttpResponse.json({ count })),
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, ({ request }) => {
        calls.limits.push(new URL(request.url).searchParams.get('limit'))
        return HttpResponse.json<NotificationPage>(
          count === 0 ? { items: latest.items.map((item) => ({ ...item, read: true })) } : latest,
        )
      }),
      http.post(`${API_ORIGIN}/api/v1/me/notifications/read-all`, () => {
        calls.readAll += 1
        count = 0
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${API_ORIGIN}/api/v1/me/notifications/:id/read`, ({ params }) => {
        calls.read.push(String(params.id))
        count = Math.max(0, count - 1)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    return calls
  }

  it('has a dot and names the count; on desktop it opens the five latest with Mark all, See all and settings', async () => {
    const user = userEvent.setup()
    const calls = bellHandlers(12)
    const { container } = renderRoute('/')

    const bell = await screen.findByRole('button', { name: 'Notifications, 12 unread' }, { timeout: 10_000 })
    expect(bell).toHaveAttribute('aria-haspopup', 'dialog')
    expect(bell.querySelector('[data-slot="unread-dot"]')).not.toBeNull()
    await user.click(bell)

    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    const items = await within(panel).findAllByRole('listitem')
    expect(items).toHaveLength(5)
    // The bell asks for five; Home's own Notifications card, on the same page, asks for four.
    expect(calls.limits.filter((limit) => limit !== '4')).toEqual(['5'])
    expect(within(panel).getByRole('link', { name: /^Unread: You were given the role Auditor/ })).toHaveAttribute(
      'href',
      '/memos/m1',
    )
    expect(within(panel).getByRole('button', { name: /^New sign-in to your account from Firefox/ })).toBeVisible()
    expect(within(panel).getByRole('link', { name: 'See all notifications' })).toHaveAttribute('href', '/notifications')
    expect(within(panel).getByRole('link', { name: 'Notification settings' })).toHaveAttribute(
      'href',
      '/me/notifications',
    )
    await expectNoA11yViolations(container)

    await user.click(within(panel).getByRole('button', { name: 'Mark all as read' }))
    await waitFor(() => {
      expect(within(panel).getByRole('button', { name: 'Mark all as read' })).toBeDisabled()
    })
    expect(calls.readAll).toBe(1)
    // The bell the panel opened from (its stand-in, drawn until the panel's code had loaded, is gone).
    const opened = await screen.findByRole('button', { name: 'Notifications', expanded: true })
    expect(opened.querySelector('[data-slot="unread-dot"]')).toBeNull()

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument()
    })
    expect(opened).toHaveFocus()
  })

  it('marks a notification read when it is opened, and goes to its page', async () => {
    const user = userEvent.setup()
    const calls = bellHandlers(2)
    const { router } = renderRoute('/')

    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    await user.click(await within(panel).findByRole('link', { name: /^Unread: You were given the role Auditor/ }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect(calls.read).toEqual(['n1'])
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument()
  })

  it('has no dot and Mark all as read is off with nothing unread', async () => {
    const user = userEvent.setup()
    bellHandlers(0)
    renderRoute('/')

    const bell = await screen.findByRole('button', { name: 'Notifications' })
    expect(bell.querySelector('[data-slot="unread-dot"]')).toBeNull()
    await user.click(bell)
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(await within(panel).findAllByRole('listitem')).toHaveLength(5)
    expect(within(panel).getByRole('button', { name: 'Mark all as read' })).toBeDisabled()
  })

  it('is a link to the Notifications page on phones', async () => {
    media.phone = true
    server.use(sessionHandler(signedInSession()), unreadHandler(3))
    renderRoute('/')

    const bell = await screen.findByRole('link', { name: 'Notifications, 3 unread' })
    expect(bell).toHaveAttribute('href', '/notifications')
    expect(bell.querySelector('[data-slot="unread-dot"]')).not.toBeNull()
  })
})

describe('notifications page', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Today 17 Nov 2026 09:30 in the browser's zone; the rows are today, yesterday, this week and older. */
  const now = new Date(2026, 10, 17, 9, 30)
  const at = (days: number, hour: number) => new Date(2026, 10, 17 - days, hour, 0).toISOString()
  const rows: NotificationPage = {
    items: [
      {
        id: 't1',
        kind: 'TASK_ASSIGNED',
        category: 'WORKFLOW',
        params: { reference: 'CR/2026/0142' },
        link: '/memos/m1',
        createdAt: at(0, 9),
        read: false,
        context: { subject: 'Credit line renewal', step: 'Head of Credit review' },
      },
      {
        id: 't2',
        kind: 'TASK_OVERDUE',
        category: 'WORKFLOW',
        params: { reference: 'CR/2026/0099' },
        createdAt: at(0, 8),
        read: false,
      },
      {
        id: 'i1',
        kind: 'MEETING_INVITATION',
        category: 'CALENDAR',
        params: { committee: 'Board Risk Committee', date: '2026-12-03' },
        createdAt: at(1, 17),
        read: true,
        context: { meeting: 'BRC 6/2026', guest: true },
      },
      {
        id: 's1',
        kind: 'SIGN_IN_ALERT',
        category: 'SECURITY',
        params: { device: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' },
        createdAt: at(3, 8),
        read: true,
      },
      {
        id: 'r1',
        kind: 'ROLE_GRANTED',
        category: 'ADMINISTRATION',
        params: { role: 'Auditor' },
        createdAt: at(20, 9),
        read: true,
        context: { unit: 'Credit Risk' },
      },
    ],
    nextCursor: 'c2',
  }
  const more: NotificationPage = {
    items: [
      {
        id: 'o1',
        kind: 'MEMO_APPROVED',
        category: 'WORKFLOW',
        params: { reference: 'FIN/2026/0001' },
        createdAt: at(40, 9),
        read: true,
      },
    ],
  }

  function pageHandlers(unread = 2) {
    const calls = { queries: [] as URLSearchParams[], read: [] as string[], readAll: 0 }
    let count = unread
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/me/notifications/unread-count`, () => HttpResponse.json({ count })),
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, ({ request }) => {
        const query = new URL(request.url).searchParams
        calls.queries.push(query)
        if (query.get('cursor') === 'c2') return HttpResponse.json<NotificationPage>(more)
        if (query.get('unread') === 'true') {
          return HttpResponse.json<NotificationPage>({ items: rows.items.filter((n) => !n.read) })
        }
        return HttpResponse.json<NotificationPage>(rows)
      }),
      http.post(`${API_ORIGIN}/api/v1/me/notifications/:id/read`, ({ params }) => {
        calls.read.push(String(params.id))
        count = Math.max(0, count - 1)
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${API_ORIGIN}/api/v1/me/notifications/read-all`, () => {
        calls.readAll += 1
        count = 0
        return new HttpResponse(null, { status: 204 })
      }),
    )
    return calls
  }

  it('groups by day, gives each row its second line, and shows more by cursor', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    const user = userEvent.setup()
    const calls = pageHandlers()
    const { container } = renderRoute('/notifications')

    const task = await screen.findByRole('link', { name: /^Unread: Memo CR\/2026\/0142 is waiting for your approval/ })
    expect(task).toHaveAttribute('href', '/memos/m1?from=notifications')
    expect(task).toHaveTextContent('Credit line renewal · Head of Credit review')
    expect(calls.queries[0]?.get('limit')).toBe('50')
    expect(calls.queries[0]?.has('unread')).toBe(false)
    expect(calls.queries[0]?.has('category')).toBe(false)

    const groups = within(screen.getByRole('main'))
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent)
    expect(groups).toEqual(['Today', 'Yesterday', 'Earlier this week', 'Older'])
    const today = screen.getByRole('region', { name: 'Today' })
    expect(within(today).getAllByRole('listitem')).toHaveLength(2)
    // No context, no second line: the overdue task without a link is its text alone.
    const overdue = within(today).getAllByRole('listitem')[1]!
    expect(overdue.querySelector('[data-slot="context-line"]')).toBeNull()
    expect(overdue.querySelector('[data-slot="unread-dot"]')).toHaveAttribute('data-urgent')
    expect(screen.getByRole('region', { name: 'Yesterday' })).toHaveTextContent('BRC 6/2026')
    expect(screen.getByRole('region', { name: 'Earlier this week' })).toHaveTextContent(
      'Chrome on Windows · Check your devices',
    )
    expect(screen.getByRole('region', { name: 'Older' })).toHaveTextContent('For Credit Risk')
    expect(screen.getByRole('tab', { name: 'Unread 2' })).toBeInTheDocument()
    // Kind is a filter of the list kit (owner feedback 2026-12-19), off; the last group ends in the list's foot.
    expect(
      within(screen.getByRole('search', { name: 'Filter notifications' })).getByRole('button', { name: 'Kind' }),
    ).toBeInTheDocument()
    expect(screen.getByText('5 shown')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/me/notifications')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByText('Memo FIN/2026/0001 was approved')).toBeInTheDocument()
    expect(calls.queries.at(-1)?.get('cursor')).toBe('c2')
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('puts Unread and a category in the address and asks the server for them', async () => {
    const user = userEvent.setup()
    const calls = pageHandlers()
    const { router } = renderRoute('/notifications')

    await user.click(await screen.findByRole('tab', { name: /^Unread/ }))
    await user.click(screen.getByRole('button', { name: 'Kind' }))
    await user.click(await screen.findByRole('radio', { name: 'Meeting invitations' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ show: 'unread', category: 'CALENDAR' })
    })
    await waitFor(() => {
      const last = calls.queries.at(-1)
      expect(last?.get('unread')).toBe('true')
      expect(last?.getAll('category')).toEqual(['CALENDAR'])
    })
    expect(screen.getByRole('tab', { name: /^Unread/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Kind: Meeting invitations' })).toBeInTheDocument()
  })

  it('reads an address with a category and drops words it does not know', async () => {
    const user = userEvent.setup()
    pageHandlers()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, () => HttpResponse.json<NotificationPage>({ items: [] })),
    )
    const { router } = renderRoute('/notifications?show=everything&category=SECURITY')
    expect(await screen.findByText('No Security notifications.')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Kind: Security' })).toBeInTheDocument()
    // Nothing of that kind: the empty state offers Clear filters, as does the toolbar.
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    expect(clear).toHaveLength(2)
    await user.click(clear[1]!)
    await waitFor(() => {
      expect(router.state.location.search).not.toHaveProperty('category')
    })
    expect(await screen.findByRole('button', { name: 'Kind' })).toBeInTheDocument()
  })

  it('says Nothing unread. on Unread with nothing left', async () => {
    pageHandlers(0)
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, () => HttpResponse.json<NotificationPage>({ items: [] })),
    )
    renderRoute('/notifications?show=unread')
    expect(await screen.findByText('Nothing unread.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled()
  })

  it('marks one row read: the dot goes, the count drops and the focus stays in the row', async () => {
    const user = userEvent.setup()
    const calls = pageHandlers()
    renderRoute('/notifications')

    const mark = await screen.findByRole('button', {
      name: 'Mark as read: Memo CR/2026/0142 is waiting for your approval',
    })
    await user.click(mark)
    expect(calls.read).toEqual(['t1'])
    const link = await screen.findByRole('link', { name: /^Memo CR\/2026\/0142 is waiting for your approval/ })
    await expectFocused(link)
    expect(link.closest('li')?.querySelector('[data-unread]')).toBeNull()
    expect(await screen.findByRole('tab', { name: 'Unread 1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Mark as read: Memo CR\/2026\/0142/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))
    expect(calls.readAll).toBe(1)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled()
    })
  })

  it('marks a row read when it is opened', async () => {
    const user = userEvent.setup()
    const calls = pageHandlers()
    const { router } = renderRoute('/notifications')
    await user.click(await screen.findByRole('link', { name: /^Unread: Memo CR\/2026\/0142/ }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect(calls.read).toEqual(['t1'])
  })

  it('on phones has pill tabs, Kind in the Filters sheet, 25 a batch and the category and time under each row', async () => {
    media.phone = true
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    const calls = pageHandlers()
    const { container } = renderRoute('/notifications')

    const task = await screen.findByRole('link', { name: /^Unread: Memo CR\/2026\/0142/ })
    expect(task).toHaveTextContent(/Memo approvals · \d\d:\d\d/)
    expect(calls.queries[0]?.get('limit')).toBe('25')
    expect(screen.getByRole('tablist', { name: 'Show' })).toHaveAttribute('data-look', 'pills')
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Kind' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Notification settings' })).toHaveAttribute('href', '/me/notifications')
    await expectNoA11yViolations(container)
  })

  it('shows the error state with Try again when the list fails', async () => {
    pageHandlers()
    server.use(http.get(`${API_ORIGIN}/api/v1/me/notifications`, () => new HttpResponse(null, { status: 500 })))
    renderRoute('/notifications')
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('notification settings', () => {
  const me = { id: 'u1', displayName: 'Nadia Karim', email: 'nadia@example.org', mfaEnrolled: true, tenantAdmin: false }

  function prefsHandlers(put: (body: unknown) => Response | Promise<Response>) {
    const saved: unknown[] = []
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/me`, () => HttpResponse.json(me)),
      http.get(`${API_ORIGIN}/api/v1/me/notification-preferences`, () =>
        HttpResponse.json<PreferenceView[]>(preferences),
      ),
      http.put(`${API_ORIGIN}/api/v1/me/notification-preferences`, async ({ request }) => {
        const body = await request.json()
        saved.push(body)
        return put(body)
      }),
    )
    return saved
  }

  it('locks Security on with the reason, describes each kind, says where emails go and saves a switch', async () => {
    const user = userEvent.setup()
    const saved = prefsHandlers(() =>
      HttpResponse.json<PreferenceView[]>(
        preferences.map((p) =>
          p.category === 'ADMINISTRATION' && p.channel === 'EMAIL' ? { ...p, enabled: false } : p,
        ),
      ),
    )
    const { container } = renderRoute('/me/notifications')

    const securityEmail = await screen.findByRole('switch', { name: 'Security: Email' })
    expect(securityEmail).toHaveAttribute('aria-disabled', 'true')
    expect(securityEmail).toBeChecked()
    expect(securityEmail).toHaveAccessibleDescription('Always on, to protect your account')
    expect(screen.getByText('Roles given to you, and your committee seats and terms of office')).toBeInTheDocument()
    expect(
      await screen.findByText('Emails go to nadia@example.org. Changes save as you make them.'),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('switch', { name: 'Access and administration: Email' }))
    expect(saved).toEqual([[{ category: 'ADMINISTRATION', channel: 'EMAIL', enabled: false }]])
    expect(await screen.findByText('Notification settings saved.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Access and administration: Email' })).not.toBeChecked()
  })

  it('turns a switch back and says so in its row when it fails to save', async () => {
    const user = userEvent.setup()
    prefsHandlers(() => new HttpResponse(null, { status: 500 }))
    renderRoute('/me/notifications')

    const adminEmail = await screen.findByRole('switch', { name: 'Access and administration: Email' })
    await user.click(adminEmail)
    const row = adminEmail.closest('tr')!
    expect(await within(row).findByRole('alert')).toHaveTextContent('That was not saved. Try again.')
    expect(adminEmail).toBeChecked()
  })

  it('offers the phone while one gets notifications, and follows what is off in memo', async () => {
    const user = userEvent.setup()
    const withPhone: PreferenceView[] = [
      ...preferences,
      { category: 'SECURITY', channel: 'PUSH', enabled: true, mandatory: true },
      { category: 'ADMINISTRATION', channel: 'PUSH', enabled: true, mandatory: false },
    ]
    const saved = prefsHandlers((body) => {
      const [change] = body as { category: string; channel: string; enabled: boolean }[]
      return HttpResponse.json<PreferenceView[]>(
        withPhone.map((p) =>
          p.category === change?.category && p.channel === change.channel ? { ...p, enabled: change.enabled } : p,
        ),
      )
    })
    server.use(http.get(`${API_ORIGIN}/api/v1/me/notification-preferences`, () => HttpResponse.json(withPhone)))
    const { container } = renderRoute('/me/notifications')

    const phone = await screen.findByRole('switch', { name: 'Access and administration: Phone' })
    expect(phone).toBeChecked()
    expect(screen.getByText(/Your phone only says how many new items you have/)).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(phone)
    expect(saved).toEqual([[{ category: 'ADMINISTRATION', channel: 'PUSH', enabled: false }]])

    await user.click(screen.getByRole('switch', { name: 'Access and administration: In memo' }))
    await waitFor(() => {
      expect(phone).toHaveAttribute('aria-disabled', 'true')
    })
    expect(phone).not.toBeChecked()
  })

  it('has no Phone column without one', async () => {
    prefsHandlers(() => HttpResponse.json<PreferenceView[]>(preferences))
    renderRoute('/me/notifications')
    await screen.findByRole('switch', { name: 'Security: Email' })
    expect(screen.queryByRole('columnheader', { name: 'Phone' })).not.toBeInTheDocument()
  })

  it('gives Memos you follow its email by the radios, with their hints', async () => {
    const user = userEvent.setup()
    const watched: unknown[] = []
    prefsHandlers(() => HttpResponse.json<PreferenceView[]>(preferences))
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/notification-preferences`, () =>
        HttpResponse.json<PreferenceView[]>([
          ...preferences,
          { category: 'WATCHING', channel: 'IN_APP', enabled: true, mandatory: false },
          { category: 'WATCHING', channel: 'EMAIL', enabled: true, mandatory: false },
        ]),
      ),
      http.put(`${API_ORIGIN}/api/v1/me/watch-settings`, async ({ request }) => {
        const body = await request.json()
        watched.push(body)
        return HttpResponse.json(body)
      }),
    )
    const { container } = renderRoute('/me/notifications')

    const cell = await screen.findByRole('button', { name: 'Daily digest (default), set below' })
    expect(screen.queryByRole('switch', { name: 'Memos you follow: Email' })).not.toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Memos you follow: In memo' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Follow memos I act on' })).toBeChecked()
    expect(screen.getByText('An email for each update')).toBeInTheDocument()
    await user.click(cell)
    expect(screen.getByRole('radio', { name: /^Daily digest \(default\)/ })).toHaveFocus()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('radio', { name: /^At once/ }))
    await waitFor(() => {
      expect(watched).toEqual([{ autoWatch: true, email: 'IMMEDIATE' }])
    })
  })

  it('shows one card per kind on phones', async () => {
    media.phone = true
    prefsHandlers(() => HttpResponse.json<PreferenceView[]>(preferences))
    const { container } = renderRoute('/me/notifications')
    expect(await screen.findByRole('heading', { level: 2, name: 'Security' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Security: In memo' })).toHaveAttribute('aria-disabled', 'true')
    await expectNoA11yViolations(container)
  })
})
