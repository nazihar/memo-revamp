import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { MailSettingsView, NotificationPage, PreferenceView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, unreadHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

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
      params: { device: 'Firefox on Windows' },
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
    { ...page.items[1]!, id: 'n4', params: { device: 'Safari on macOS' } },
    { ...page.items[1]!, id: 'n5', params: { device: 'Edge on Windows' } },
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

    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }, { timeout: 5000 }))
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

    const bell = await screen.findByRole('button', { name: 'Notifications' }, { timeout: 5000 })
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

    const bell = await screen.findByRole('link', { name: 'Notifications, 3 unread' }, { timeout: 5000 })
    expect(bell).toHaveAttribute('href', '/notifications')
    expect(bell.querySelector('[data-slot="unread-dot"]')).not.toBeNull()
  })
})

describe('notifications page', () => {
  it('lists my notifications, marks unread ones, and marks one read when I open it', async () => {
    const user = userEvent.setup()
    const read: string[] = []
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/me/notifications`, () => HttpResponse.json<NotificationPage>(page)),
      http.post(`${API_ORIGIN}/api/v1/me/notifications/:id/read`, ({ params }) => {
        read.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/notifications')

    const unread = await screen.findByRole(
      'button',
      { name: /^Unread: You were given the role Auditor/ },
      { timeout: 5000 },
    )
    expect(
      screen.getByRole('button', { name: /^New sign-in to your account from Firefox on Windows/ }),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(unread)
    expect(read).toEqual(['n1'])
  })
})

describe('notification settings', () => {
  it('keeps security notices on and saves other choices', async () => {
    const user = userEvent.setup()
    const saved: unknown[] = []
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/me/notification-preferences`, () =>
        HttpResponse.json<PreferenceView[]>(preferences),
      ),
      http.put(`${API_ORIGIN}/api/v1/me/notification-preferences`, async ({ request }) => {
        saved.push(await request.json())
        return HttpResponse.json<PreferenceView[]>(
          preferences.map((p) =>
            p.category === 'ADMINISTRATION' && p.channel === 'EMAIL' ? { ...p, enabled: false } : p,
          ),
        )
      }),
    )
    const { container } = renderRoute('/me/notifications')

    const securityEmail = await screen.findByRole('checkbox', { name: 'Security: Email' }, { timeout: 5000 })
    expect(securityEmail).toHaveAttribute('aria-disabled', 'true')
    expect(securityEmail).toBeChecked()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('checkbox', { name: 'Access and administration: Email' }))
    expect(saved).toEqual([[{ category: 'ADMINISTRATION', channel: 'EMAIL', enabled: false }]])
  })
})

describe('email settings', () => {
  it('shows the stored relay without its password and saves changes with the version it saw', async () => {
    const user = userEvent.setup()
    const relay: MailSettingsView = {
      host: 'smtp.bank.example',
      port: 587,
      tlsMode: 'STARTTLS',
      username: 'memo',
      passwordSet: true,
      fromAddress: 'board@bank.example',
      version: 3,
    }
    let sent: { ifMatch: string | null; body: unknown } | undefined
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['notification.settings.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/mail-settings`, () => HttpResponse.json<MailSettingsView>(relay)),
      http.get(`${API_ORIGIN}/api/v1/admin/mail-log`, () => HttpResponse.json({ entries: [] })),
      http.put(`${API_ORIGIN}/api/v1/admin/mail-settings`, async ({ request }) => {
        sent = { ifMatch: request.headers.get('If-Match'), body: await request.json() }
        return HttpResponse.json<MailSettingsView>({ ...relay, version: 4 })
      }),
    )
    const { container } = renderRoute('/admin/email')

    const host = await screen.findByLabelText('Mail server', {}, { timeout: 5000 })
    expect(host).toHaveValue('smtp.bank.example')
    expect(screen.getByLabelText(/Password/)).toHaveValue('')
    expect(screen.getByText('A password is stored. Leave empty to keep it.')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.clear(host)
    await user.type(host, 'mail.bank.example')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(sent?.ifMatch).toBe('"3"')
    expect(sent?.body).toMatchObject({ host: 'mail.bank.example', port: 587, tlsMode: 'STARTTLS' })
    expect(sent?.body).not.toHaveProperty('password')
  })
})
