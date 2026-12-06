import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { PlatformSession, PlatformTenant, PlatformTenantPage } from '@/api/generated/types.gen'
import { API_ORIGIN, platformSessionHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const operator: PlatformSession = {
  state: 'AUTHENTICATED',
  operator: { id: 'op-1', email: 'owner@memo.example', displayName: 'Owner' },
}

const acme: PlatformTenant = {
  id: 't-1',
  slug: 'acme',
  name: 'Acme Bank',
  status: 'ACTIVE',
  version: 3,
  createdAt: '2026-11-01T09:00:00Z',
  hasAdmin: false,
}

/**
 * Waits until the router has finished loading: a navigation still running when the test ends would reach React after
 * the environment is torn down ("window is not defined" in Vitest's unhandled errors).
 */
async function settled(router: ReturnType<typeof renderRoute>['router']) {
  await waitFor(() => {
    expect(router.state.status).toBe('idle')
    expect(router.state.isLoading).toBe(false)
  })
}

const platformCsrf = http.get(`${API_ORIGIN}/api/v1/platform/auth/csrf`, () => {
  document.cookie = 'XSRF-TOKEN=test-csrf-token; path=/'
  return new HttpResponse(null, { status: 204 })
})

describe('the operator bar (redesign E03 T7)', () => {
  const signedIn = () => {
    server.use(
      platformCsrf,
      platformSessionHandler(operator),
      http.get(`${API_ORIGIN}/api/v1/platform/tenants`, () => HttpResponse.json<PlatformTenantPage>({ items: [acme] })),
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => HttpResponse.json(acme)),
      http.get(`${API_ORIGIN}/api/v1/platform/audit`, () => HttpResponse.json({ items: [] })),
    )
  }

  it('says "Memo & Meetings · Platform administration", marks the current page and shows the operator', async () => {
    signedIn()
    const { container, router } = renderRoute('/platform/tenants/t-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Bank' })).toBeInTheDocument()

    const bar = screen.getByRole('banner')
    expect(bar).toHaveClass('platform-bar')
    expect(within(bar).getByText('Memo & Meetings')).toBeInTheDocument()
    expect(within(bar).getByText('Platform administration')).toBeInTheDocument()
    const nav = within(bar).getByRole('navigation', { name: 'Platform administration' })
    // An organisation's page belongs to Organisations.
    expect(within(nav).getByRole('link', { name: 'Organisations' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Platform audit' })).not.toHaveAttribute('aria-current')
    expect(within(bar).getByText('Owner')).toBeInTheDocument()
    expect(within(bar).getByText('Operator · owner@memo.example')).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Change language/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Change theme/ })).toBeInTheDocument()
    // Full width: the page is no longer capped.
    expect(screen.getByRole('main').className).not.toMatch(/max-w-/)
    await expectNoA11yViolations(container)
    await settled(router)
  })

  it('the first stop skips the bar to the page (E10 T2)', async () => {
    signedIn()
    const { router } = renderRoute('/platform')
    expect(await screen.findByRole('heading', { level: 1, name: 'Organisations' })).toBeInTheDocument()
    await userEvent.tab()
    const skip = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skip).toHaveFocus()
    expect(skip).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1')
    await settled(router)
  })

  // Sign-in and the link page have the organisation's sign-in frame instead (redesign E08 T1, signin.test.tsx).
  it('signed out, the bar keeps the name, language and theme, and nothing else', async () => {
    server.use(platformCsrf, platformSessionHandler({ state: 'ANONYMOUS' }))
    const { router } = renderRoute('/platform/no-such-page')
    const bar = await screen.findByRole('banner')
    expect(bar).toHaveClass('platform-bar')
    expect(await screen.findByRole('link', { name: 'Go to Organisations' })).toBeInTheDocument()
    expect(within(bar).getByText('Platform administration')).toBeInTheDocument()
    expect(within(bar).queryByRole('navigation')).not.toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: /Sign out/ })).not.toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Change language/ })).toBeInTheDocument()
    await settled(router)
  })

  it('on a phone the pages, language and theme are in the ⋯ sheet, and Sign out names the operator', async () => {
    media.phone = true
    const user = userEvent.setup()
    signedIn()
    const { router } = renderRoute('/platform')
    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    const bar = screen.getByRole('banner')
    expect(within(bar).queryByRole('navigation')).not.toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Sign out, Owner' })).toBeInTheDocument()

    await user.click(within(bar).getByRole('button', { name: 'Pages, language and theme' }))
    const sheet = await screen.findByRole('dialog', { name: 'Pages, language and theme' })
    expect(within(sheet).getByRole('button', { name: 'Organisations, current' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'English, current' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'System, current' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Platform audit' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/platform/audit')
    })
    // The audit route loads its page lazily: the test ends only once it is on screen.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Platform audit' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    await settled(router)
  })
})
