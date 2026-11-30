import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { AppShell } from './AppShell'

/** Administration as section entries, the Dashboard's audience and the badge slot (redesign E03 T2, design §4). */
const nav = () => screen.findByRole('navigation', { name: 'Main navigation' }, { timeout: 5000 })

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
    await within(navigation).findByRole('link', { name: 'Users' }, { timeout: 5000 })
    expect(linksOf(group(navigation, 'Administration'))).toEqual([
      'Overview',
      'Users',
      'Memo types',
      'Committee types',
      'Workflows',
      'Open tasks',
      'Security',
      'Audit',
    ])
    expect(within(navigation).getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
    expect(navigation.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
    await expectNoA11yViolations(container)
  })

  it('shows someone with only audit.read Overview and Audit, and no Dashboard without a unit', async () => {
    server.use(sessionHandler(signedInSession()), accessHandler(['audit.read']))
    renderRoute('/admin/audit')
    const navigation = await nav()
    await within(navigation).findByRole('link', { name: 'Audit' })
    expect(linksOf(group(navigation, 'Administration'))).toEqual(['Overview', 'Audit'])
    expect(within(navigation).getByRole('link', { name: 'Audit' })).toHaveAttribute('aria-current', 'page')
    expect(within(navigation).queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument()
  })

  it('shows Dashboard to someone who oversees a unit', async () => {
    server.use(sessionHandler(signedInSession()), accessHandler([]), teamView())
    renderRoute('/inbox')
    const navigation = await nav()
    expect(await within(navigation).findByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/dashboards/approvals',
    )
  })

  it('shows Dashboard to a holder of memo.dashboard.read, without asking for the team view', async () => {
    let asked = false
    server.use(
      sessionHandler(signedInSession()),
      accessHandler(['memo.dashboard.read']),
      http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => {
        asked = true
        return HttpResponse.json({ status: 403 }, { status: 403 })
      }),
    )
    renderRoute('/status')
    const navigation = await nav()
    await within(navigation).findByRole('link', { name: 'Dashboard' })
    expect(asked).toBe(false)
  })

  it('shows a badge at the end of its entry, as part of the link’s name', async () => {
    const root = createRootRoute({
      component: () => <AppShell badges={{ status: <span>4</span> }}>page</AppShell>,
    })
    const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) })
    renderWithProviders(<RouterProvider router={router} />)
    await waitFor(async () => {
      expect(within(await nav()).getByRole('link', { name: /^Status\s*4$/ })).toBeInTheDocument()
    })
  })
})
