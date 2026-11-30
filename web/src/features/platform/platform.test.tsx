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

const platformCsrf = http.get(`${API_ORIGIN}/api/v1/platform/auth/csrf`, () => {
  document.cookie = 'XSRF-TOKEN=test-csrf-token; path=/'
  return new HttpResponse(null, { status: 204 })
})

describe('operator sign-in', () => {
  it('asks for the code after the password, then lands on the organisations', async () => {
    const user = userEvent.setup()
    let session: PlatformSession = { state: 'ANONYMOUS' }
    server.use(
      platformCsrf,
      http.get(`${API_ORIGIN}/api/v1/platform/auth/session`, () => HttpResponse.json(session)),
      http.post(`${API_ORIGIN}/api/v1/platform/auth/login`, () => {
        session = { state: 'MFA_REQUIRED', operator: operator.operator }
        return HttpResponse.json(session)
      }),
      http.post(`${API_ORIGIN}/api/v1/platform/auth/mfa`, () => {
        session = operator
        return HttpResponse.json(session)
      }),
      http.get(`${API_ORIGIN}/api/v1/platform/tenants`, () => HttpResponse.json<PlatformTenantPage>({ items: [acme] })),
    )
    const { container } = renderRoute('/platform/login')

    await user.type(await screen.findByLabelText(/Email/), 'owner@memo.example')
    await user.type(screen.getByLabelText(/Password/), 'a long operator password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.type(await screen.findByLabelText(/Code/), '123456')
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
  })
})

describe('organisation page', () => {
  it('confirms suspension with the effects spelled out and sends the version', async () => {
    const user = userEvent.setup()
    const sent: (string | null)[] = []
    server.use(
      platformCsrf,
      platformSessionHandler(operator),
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => HttpResponse.json(acme)),
      http.post(`${API_ORIGIN}/api/v1/platform/tenants/:id/suspend`, ({ request }) => {
        sent.push(request.headers.get('If-Match'))
        return HttpResponse.json({ ...acme, status: 'SUSPENDED', version: 4 })
      }),
    )
    const { container } = renderRoute('/platform/tenants/t-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Bank' })).toBeInTheDocument()
    expect(screen.getByText('No administrator yet')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Invite the first administrator' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Suspend' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Suspend this organisation?' })
    expect(within(dialog).getByText(/Nobody can sign in/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    await screen.findByText('Organisation suspended.')
    expect(sent).toEqual(['"3"'])
  })
})

describe('new organisation', () => {
  it('checks the fields on submit, then sends the form (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    let body: Record<string, string> = {}
    server.use(
      platformCsrf,
      platformSessionHandler(operator),
      http.post(`${API_ORIGIN}/api/v1/platform/tenants`, async ({ request }) => {
        body = (await request.json()) as Record<string, string>
        return HttpResponse.json(
          { type: 'urn:memo:problem:validation', status: 400, errors: [{ field: 'slug', message: 'Taken.' }] },
          { status: 400 },
        )
      }),
    )
    const { container } = renderRoute('/platform/tenants/new')

    const create = await screen.findByRole('button', { name: 'Create and invite' }, { timeout: 5000 })
    await user.click(create)
    // Four empty fields say so; focus is on the first; the button stays enabled (Rules §6).
    expect(screen.getAllByText('Required.')).toHaveLength(4)
    expect(screen.getByLabelText(/^Name/)).toHaveFocus()
    expect(create).toBeEnabled()

    await user.type(screen.getByLabelText(/^Name/), 'Beta Bank')
    await user.type(screen.getByLabelText(/^Address/), 'Beta-')
    await user.type(screen.getByLabelText(/administrator’s name/), 'Rana Das')
    await user.type(screen.getByLabelText(/administrator’s email/), 'rana@beta.example')
    expect(screen.getByLabelText(/^Address/)).toHaveValue('beta-')
    await user.click(create)
    expect(screen.getByLabelText(/^Address/)).toHaveAttribute('aria-invalid', 'true')
    expect(body).toEqual({})

    await user.type(screen.getByLabelText(/^Address/), 'x')
    await user.click(create)
    expect(await screen.findByText('Taken.')).toBeInTheDocument()
    expect(body).toMatchObject({ name: 'Beta Bank', slug: 'beta-x', locale: 'en', adminEmail: 'rana@beta.example' })
    expect(screen.getByRole('alert')).toHaveTextContent('Check the highlighted fields.')
    await expectNoA11yViolations(container)
  })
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
    const { container } = renderRoute('/platform/tenants/t-1')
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
  })

  it('signed out, the bar keeps the name, language and theme, and nothing else', async () => {
    server.use(platformCsrf, platformSessionHandler({ state: 'ANONYMOUS' }))
    renderRoute('/platform/login')
    const bar = await screen.findByRole('banner')
    expect(await screen.findByRole('heading', { level: 1, name: 'Operator sign-in' })).toBeInTheDocument()
    expect(within(bar).getByText('Platform administration')).toBeInTheDocument()
    expect(within(bar).queryByRole('navigation')).not.toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: /Sign out/ })).not.toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Change language/ })).toBeInTheDocument()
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
  })
})
