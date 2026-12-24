import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import {
  accessHandler,
  API_ORIGIN,
  inboxSummaryHandler,
  myActionsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { approveTask, queryMyTasks } from '@/api/generated/sdk.gen'
import type { InboxSummary } from '@/api/generated/types.gen'
import { AppShell } from './AppShell'

/** Administration as section entries, the Dashboard's audience and the badge slot (redesign E03 T2, design §4). */
const nav = () => screen.findByRole('navigation', { name: 'Main navigation' })

const linksOf = (group: HTMLElement) =>
  within(group)
    .getAllByRole('link')
    .map((l) => l.textContent)

/** The group of the sidebar under the heading [name]. */
function group(navigation: HTMLElement, name: string): HTMLElement {
  const heading = within(navigation).getByRole('heading', { name })
  const element = heading.parentElement
  if (!element) throw new Error(`no group ${name}`)
  return element
}

const teamView = () =>
  http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json({ items: [], units: [], nextCursor: null }))

describe('AppSidebar', () => {
  it('shows an organisation administrator one entry per section, the section’s entry current on its pages', async () => {
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler([
        'identity.users.manage',
        'authz.roles.manage',
        'authz.classifications.manage',
        'memo.types.manage',
        'forum.types.manage',
        'workflow.definitions.manage',
        'workflow.tasks.reassign',
        'tenant.settings.manage',
        'notification.settings.manage',
        'audit.read',
        'memo.import',
      ]),
    )
    const { container } = renderRoute('/admin/roles')
    const navigation = await nav()
    await within(navigation).findByRole('link', { name: 'People and access' })
    expect(linksOf(group(navigation, 'Administration'))).toEqual([
      'Overview',
      'People and access',
      'Memo types',
      'Committee types',
      'Workflows',
      'Settings',
      'Records',
    ])
    expect(within(navigation).getByRole('link', { name: 'People and access' })).toHaveAttribute('aria-current', 'page')
    expect(navigation.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
    await expectNoA11yViolations(container)
  })

  it('shows someone with only audit.read Overview and Records, and no Memo reports without a unit', async () => {
    server.use(sessionHandler(signedInSession()), accessHandler(['audit.read']))
    renderRoute('/admin/audit')
    const navigation = await nav()
    await within(navigation).findByRole('link', { name: 'Records' })
    expect(linksOf(group(navigation, 'Administration'))).toEqual(['Overview', 'Records'])
    expect(within(navigation).getByRole('link', { name: 'Records' })).toHaveAttribute('aria-current', 'page')
    expect(within(navigation).queryByRole('link', { name: 'Memo reports' })).not.toBeInTheDocument()
  })

  it('shows Memo reports to someone who oversees a unit', async () => {
    server.use(sessionHandler(signedInSession()), accessHandler([]), teamView())
    renderRoute('/inbox')
    const navigation = await nav()
    expect(await within(navigation).findByRole('link', { name: 'Memo reports' })).toHaveAttribute(
      'href',
      '/dashboards/approvals',
    )
  })

  it('shows Memo reports to a holder of memo.dashboard.read, without asking for the team view', async () => {
    let asked = false
    server.use(
      sessionHandler(signedInSession()),
      accessHandler(['memo.dashboard.read']),
      http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => {
        asked = true
        return HttpResponse.json({ status: 403 }, { status: 403 })
      }),
    )
    renderRoute('/patterns')
    const navigation = await nav()
    await within(navigation).findByRole('link', { name: 'Memo reports' })
    expect(asked).toBe(false)
  })

  it('shows a badge at the end of its entry, hidden from screen readers, its words in the link’s name', async () => {
    const root = createRootRoute({
      component: () => (
        <AppShell badges={{ patterns: { text: '4', name: (label) => `${label}, 4 checks failing` } }}>page</AppShell>
      ),
    })
    const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) })
    renderWithProviders(<RouterProvider router={router} />)
    const link = await waitFor(async () =>
      within(await nav()).getByRole('link', { name: 'Patterns, 4 checks failing' }),
    )
    const badge = link.querySelector('[data-slot="sidebar-menu-badge"]')
    expect(badge).toHaveTextContent('4')
    expect(badge).toHaveAttribute('aria-hidden', 'true')
  })
})

/** The entries that depend on the person's own meetings and actions (feature updates, item 31). */
describe('Meetings and Actions', () => {
  it('shows a guest of a meeting Meetings, and someone given an action Actions with what waits', async () => {
    server.use(
      sessionHandler(signedInSession()),
      accessHandler([]),
      http.get(`${API_ORIGIN}/api/v1/me/meetings`, () => HttpResponse.json([{ id: 'm1' }])),
      myActionsHandler({ counts: { mine: 1, toVerify: 1, contributing: 3 } }),
    )
    renderRoute('/patterns')
    const navigation = await nav()
    expect(await within(navigation).findByRole('link', { name: 'Meetings' })).toHaveAttribute('href', '/me/meetings')
    const actions = await within(navigation).findByRole('link', { name: 'Actions, 2 waiting for you' })
    expect(actions).toHaveAttribute('href', '/actions')
    expect(linksOf(group(navigation, 'Your work'))).toHaveLength(4)
  })

  it('shows an administrator without a seat neither', async () => {
    let asked = 0
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['forum.read', 'forums.manage', 'audit.read']),
      http.get(`${API_ORIGIN}/api/v1/me/meetings`, () => {
        asked += 1
        return HttpResponse.json([])
      }),
    )
    renderRoute('/patterns')
    const navigation = await nav()
    await within(navigation).findByRole('link', { name: 'Records' })
    await waitFor(() => {
      expect(asked).toBe(1)
    })
    expect(within(navigation).queryByRole('link', { name: 'Meetings' })).not.toBeInTheDocument()
    expect(within(navigation).queryByRole('link', { name: /^Actions/ })).not.toBeInTheDocument()
  })
})

/** Memos' badge (redesign E04 T11, design §5): the open tasks and the memos sent back, from `GET /inbox/summary`. */
describe('the Memos badge', () => {
  const inbox = async (name: string | RegExp) => within(await nav()).findByRole('link', { name })

  it('names Memos with what waits for the person and shows the count; collapsed, the words stay and the icon has a dot', async () => {
    const user = userEvent.setup()
    server.use(sessionHandler(signedInSession()), inboxSummaryHandler({ tasks: 8 }))
    const { container } = renderRoute('/patterns')
    const link = await inbox('Memos, 8 waiting for you')
    expect(link.querySelector('[data-slot="sidebar-menu-badge"]')).toHaveTextContent(/^8$/)
    expect(link.querySelector('[data-slot="sidebar-menu-dot"]')).toHaveAttribute('aria-hidden', 'true')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Toggle navigation' }))
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toHaveAttribute('data-collapsible', 'icon')
    const collapsed = await inbox('Memos, 8 waiting for you')
    // The label keeps the words when collapsed, so the link and its tooltip (the same words, e2e) still say them.
    expect(collapsed.querySelector('[data-slot="sidebar-menu-dot"]')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Toggle navigation' }))
  })

  it('writes 99+ past 99, the words keeping the count', async () => {
    server.use(sessionHandler(signedInSession()), inboxSummaryHandler({ tasks: 120 }))
    renderRoute('/patterns')
    const link = await inbox('Memos, 120 waiting for you')
    expect(link.querySelector('[data-slot="sidebar-menu-badge"]')).toHaveTextContent(/^99\+$/)
  })

  it('shows nothing at 0, and says one task in the singular', async () => {
    server.use(sessionHandler(signedInSession()), inboxSummaryHandler({ tasks: 0 }))
    const first = renderRoute('/patterns')
    const link = await inbox('Memos')
    expect(link.querySelector('[data-slot="sidebar-menu-badge"]')).toBeNull()
    expect(link.querySelector('[data-slot="sidebar-menu-dot"]')).toBeNull()
    first.unmount()

    server.use(inboxSummaryHandler({ tasks: 1 }))
    renderRoute('/patterns')
    await inbox('Memos, 1 waiting for you')
  })

  it('says it in Arabic, the count in the locale’s digits', async () => {
    server.use(sessionHandler(signedInSession()), inboxSummaryHandler({ tasks: 8 }))
    renderRoute('/patterns', { locale: 'ar' })
    const navigation = await screen.findByRole('navigation', { name: 'التنقل الرئيسي' })
    const link = await within(navigation).findByRole('link', {
      name: `المذكرات، ${new Intl.NumberFormat('ar').format(8)} بانتظارك`,
    })
    expect(link.querySelector('[data-slot="sidebar-menu-badge"]')).toHaveTextContent(
      new Intl.NumberFormat('ar').format(8),
    )
  })

  it('reads the summary again after any change, so the badge moves without a reload; a read leaves it', async () => {
    let tasks = 8
    let asked = 0
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/inbox/summary`, () => {
        asked += 1
        return HttpResponse.json<InboxSummary>({ tasks, overdue: 0, dueThisWeek: 0, inReview: 0, returned: 0 })
      }),
      http.post(`${API_ORIGIN}/api/v1/tasks/:taskId/approve`, () => new HttpResponse(null, { status: 204 })),
    )
    renderRoute('/patterns')
    await inbox('Memos, 8 waiting for you')
    const before = asked

    // A read (My tasks' list) asks nothing more.
    await queryMyTasks({ body: { sort: 'DUE', limit: 5 }, throwOnError: true })
    expect(asked).toBe(before)

    // A decision does: the badge has the new count.
    tasks = 7
    await approveTask({ path: { taskId: 'k1' }, headers: { 'Idempotency-Key': 'i1' }, throwOnError: true })
    await inbox('Memos, 7 waiting for you')
    expect(asked).toBe(before + 1)
  })
})
