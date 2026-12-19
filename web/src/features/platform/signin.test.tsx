import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  MfaEnrolment,
  PlatformEnrolment,
  PlatformSession,
  PlatformTenant,
  PlatformTenantPage,
} from '@/api/generated/types.gen'
import { API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

// The operator's sign-in and two-step setup (redesign E08 T1, design §4.1 and §10).

const operator = { id: 'op-1', email: 'owner@memo.example', displayName: 'Owner' }
const tenantAddress = 'https://{slug}.memo.example'
const signedIn: PlatformSession = { state: 'AUTHENTICATED', operator, tenantAddress }

const acme: PlatformTenant = {
  id: 't-1',
  slug: 'acme',
  name: 'Acme Bank',
  status: 'ACTIVE',
  version: 3,
  createdAt: '2026-11-01T09:00:00Z',
  hasAdmin: false,
  address: 'https://acme.memo.example',
}

const enrolment: MfaEnrolment = {
  secret: 'JBSWY3DPEHPK3PXP',
  otpauthUri: 'otpauth://totp/x',
  qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
}

const invalidCredentials = (detail = 'x') =>
  HttpResponse.json({ type: 'urn:memo:problem:invalid-credentials', status: 401, title: 'x', detail }, { status: 401 })

/**
 * The platform API as the sign-in sees it: a session that moves with each step, and every request's path recorded,
 * so a test can say the page asked nothing of the organisation's API.
 */
function platformApi(start: PlatformSession['state'] = 'ANONYMOUS') {
  let session: PlatformSession = { state: start, tenantAddress, ...(start === 'ANONYMOUS' ? {} : { operator }) }
  const paths: string[] = []
  const calls = { login: 0, logout: 0, start: 0 }
  server.events.on('request:start', ({ request }) => {
    paths.push(new URL(request.url).pathname)
  })
  server.use(
    http.get(`${API_ORIGIN}/api/v1/platform/auth/csrf`, () => {
      document.cookie = 'XSRF-TOKEN=test-csrf-token; path=/'
      return new HttpResponse(null, { status: 204 })
    }),
    http.get(`${API_ORIGIN}/api/v1/platform/auth/session`, () => HttpResponse.json(session)),
    http.post(`${API_ORIGIN}/api/v1/platform/auth/login`, async ({ request }) => {
      calls.login += 1
      const body = (await request.json()) as { password: string }
      if (body.password !== 'right password') return invalidCredentials()
      session = { state: 'MFA_REQUIRED', operator, tenantAddress }
      return HttpResponse.json(session)
    }),
    http.post(`${API_ORIGIN}/api/v1/platform/auth/mfa`, async ({ request }) => {
      const body = (await request.json()) as { code: string }
      if (body.code !== '123456') return invalidCredentials('The code is not valid.')
      session = signedIn
      return HttpResponse.json(session)
    }),
    http.post(`${API_ORIGIN}/api/v1/platform/auth/logout`, () => {
      calls.logout += 1
      session = { state: 'ANONYMOUS', tenantAddress }
      return new HttpResponse(null, { status: 204 })
    }),
    http.post(`${API_ORIGIN}/api/v1/platform/auth/mfa/enrolment`, () => {
      calls.start += 1
      return HttpResponse.json(enrolment)
    }),
    http.post(`${API_ORIGIN}/api/v1/platform/auth/mfa/enrolment/confirm`, async ({ request }) => {
      const body = (await request.json()) as { code: string }
      if (body.code !== '123456') return invalidCredentials('The code is not valid.')
      session = signedIn
      return HttpResponse.json(session)
    }),
    http.get(`${API_ORIGIN}/api/v1/platform/tenants`, () => HttpResponse.json<PlatformTenantPage>({ items: [acme] })),
  )
  return {
    paths,
    calls,
    accept: (next: PlatformSession['state']) => {
      session = { state: next, operator, tenantAddress }
      return session
    },
  }
}

/** Nothing but the platform API (and the health check) was asked. */
function expectPlatformOnly(paths: string[]) {
  expect(paths.length).toBeGreaterThan(0)
  expect(paths.filter((p) => !p.startsWith('/api/v1/platform/') && p !== '/api/v1/health')).toEqual([])
}

describe('operator sign-in (redesign E08 T1)', () => {
  /** The page at its address, so the API client takes the console's CSRF endpoint, as it does on the console's host. */
  function open(path: string) {
    window.history.replaceState(null, '', path)
    return renderRoute(path)
  }

  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('is in the organisation’s sign-in frame with the console’s brand and footer, and no dark bar', async () => {
    const api = platformApi()
    const { container } = open('/platform/login')
    expect(await screen.findByRole('heading', { level: 1, name: 'Operator sign-in' })).toBeInTheDocument()
    expect(screen.getByText('Platform operators only. Two-step sign-in is always required.')).toBeInTheDocument()

    const header = screen.getByRole('banner')
    expect(header).not.toHaveClass('platform-bar')
    expect(within(header).getByRole('button', { name: /Change language/ })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: /Change theme/ })).toBeInTheDocument()
    expect(within(header).queryByRole('button', { name: /Sign out/ })).not.toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getByText('Memo & Meetings')).toBeInTheDocument()
    expect(within(main).getByText('Platform administration')).toBeInTheDocument()
    // The configured address with the placeholder, never a real organisation's.
    await waitFor(() => {
      expect(screen.getByTestId('platform-signin-footer')).toHaveTextContent(
        'For the people who run the platform. Organisations sign in at their own address, such as your-organisation.memo.example.',
      )
    })
    await expectNoA11yViolations(container)
    expectPlatformOnly(api.paths)
  })

  it('says "Required." under empty fields with the button enabled, and a wrong password in "Not done", cleared', async () => {
    const user = userEvent.setup()
    const api = platformApi()
    open('/platform/login')
    const submit = await screen.findByRole('button', { name: 'Sign in' })
    await user.click(submit)
    expect(submit).toBeEnabled()
    expect(screen.getByLabelText(/Email/)).toHaveAccessibleDescription('Required.')
    expect(screen.getByLabelText(/Password/)).toHaveAccessibleDescription('Required.')
    expect(screen.getByLabelText(/Email/)).toHaveFocus()
    expect(api.calls.login).toBe(0)

    await user.type(screen.getByLabelText(/Email/), 'owner@memo.example')
    await user.type(screen.getByLabelText(/Password/), 'wrong password')
    await user.click(submit)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('The email or password is incorrect, or the account is locked for a while.')
    expect(screen.getByLabelText(/Password/)).toHaveValue('')
    expect(screen.getByLabelText(/Email/)).toHaveValue('owner@memo.example')
  })

  it('asks for the code; a wrong code is under the boxes; the right one opens Organisations', async () => {
    const user = userEvent.setup()
    const api = platformApi()
    const { container, router } = open('/platform/login')
    await user.type(await screen.findByLabelText(/Email/), 'owner@memo.example')
    await user.type(screen.getByLabelText(/Password/), 'right password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Enter your code' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Lost your authenticator app? Operators have no recovery codes. Ask whoever runs the platform’s servers to reset your two-step sign-in.',
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText(/Code/)).toHaveAccessibleDescription('Required.')
    await user.type(screen.getByLabelText(/Code/), '654321')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => {
      expect(screen.getByLabelText(/Code/)).toHaveAccessibleDescription('That code is not valid. Try the next one.')
    })
    await expectNoA11yViolations(container)

    await user.type(screen.getByLabelText(/Code/), '123456')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/platform')
    // Organisations has the console's bar again.
    expect(screen.getByRole('banner')).toHaveClass('platform-bar')
    expectPlatformOnly(api.paths)
  })

  it('"Sign in as someone else" ends the partial session and shows the first step', async () => {
    const user = userEvent.setup()
    const api = platformApi('MFA_REQUIRED')
    open('/platform/login')
    await user.click(await screen.findByRole('button', { name: 'Sign in as someone else' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Operator sign-in' })).toBeInTheDocument()
    expect(api.calls.logout).toBe(1)
  })

  it('an operator who left before setting up the authenticator sets it up at sign-in', async () => {
    const user = userEvent.setup()
    platformApi('MFA_ENROLMENT_REQUIRED')
    open('/platform/login')
    expect(await screen.findByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'QR code for your authenticator app' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in as someone else' })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Code/), '123456')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('an operator already signed in goes to Organisations', async () => {
    platformApi('AUTHENTICATED')
    const { router } = open('/platform/login')
    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/platform')
  })
})

describe('the operator’s link page (redesign E08 T1)', () => {
  /** Opens the link as the server printed it: the token in the fragment. */
  function openLink(token: string) {
    window.history.replaceState(null, '', `/platform/enrol#${token}`)
    return renderRoute('/platform/enrol')
  }

  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  const lookUp = () =>
    http.post(`${API_ORIGIN}/api/v1/platform/auth/enrolment/lookup`, () =>
      HttpResponse.json<PlatformEnrolment>({ displayName: 'Tahmid Chowdhury', email: 't***@memo.example' }),
    )

  it('sets the password, then shows the QR code beside the key with Copy the key on the same page', async () => {
    const user = userEvent.setup()
    const api = platformApi()
    let accepted = 0
    server.use(
      lookUp(),
      http.post(`${API_ORIGIN}/api/v1/platform/auth/enrolment/accept`, async ({ request }) => {
        accepted += 1
        const body = (await request.json()) as { token: string; password: string }
        expect(body.token).toBe('op-link-1')
        if (body.password.includes('tahmid')) {
          return HttpResponse.json(
            {
              type: 'urn:memo:problem:validation',
              status: 400,
              title: 'x',
              errors: [{ field: 'password', code: 'CONTAINS_NAME', message: 'x' }],
            },
            { status: 400 },
          )
        }
        return HttpResponse.json(api.accept('MFA_ENROLMENT_REQUIRED'))
      }),
    )
    const { container, router } = openLink('op-link-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose your password' })).toBeInTheDocument()
    expect(screen.getByText('Operator account for Tahmid Chowdhury (t***@memo.example).')).toBeInTheDocument()
    // The token leaves the address at once.
    expect(window.location.hash).toBe('')
    await expectNoA11yViolations(container)

    const field = screen.getByLabelText(/New password/)
    const submit = screen.getByRole('button', { name: 'Set password' })
    await user.click(submit)
    expect(submit).toBeEnabled()
    expect(field).toHaveAccessibleDescription('Required.')
    await user.type(field, 'too short')
    await user.click(submit)
    expect(field).toHaveAccessibleDescription('At least 15 characters.')
    const weak = 'This password is on a list of breached passwords or contains your name.'
    expect(accepted).toBe(0)
    await user.type(field, ' tahmid tahmid')
    await user.click(submit)
    await waitFor(() => {
      expect(accepted).toBe(1)
    })
    await waitFor(() => {
      expect(field).toHaveAccessibleDescription(weak)
    })

    await user.clear(field)
    await user.type(field, 'river lantern copper autumn')
    await user.click(submit)
    expect(await screen.findByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'QR code for your authenticator app' })).toBeInTheDocument()
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy the key' }))
    expect(await navigator.clipboard.readText()).toBe('JBSWY3DPEHPK3PXP')
    expect(await screen.findByText('Key copied.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/platform/enrol')
    await expectNoA11yViolations(container)

    await user.type(screen.getByLabelText(/Code/), '654321')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => {
      expect(screen.getByLabelText(/Code/)).toHaveAccessibleDescription('That code is not valid. Try the next one.')
    })
    await user.type(screen.getByLabelText(/Code/), '123456')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    // Started once: a second start would replace the secret behind the QR code shown.
    expect(api.calls.start).toBe(1)
    expectPlatformOnly(api.paths)
  })

  it('a used or expired link says it no longer works, with Go to sign in', async () => {
    platformApi()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/platform/auth/enrolment/lookup`, () => new HttpResponse(null, { status: 404 })),
    )
    const { container } = openLink('op-link-2')
    expect(await screen.findByRole('heading', { level: 1, name: 'This link no longer works' })).toBeInTheDocument()
    expect(
      screen.getByText('This link is no longer valid. Ask for a new one to be generated on the server.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'A link works once, and only for a short time. Whoever runs the platform’s servers can make a new one.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/platform/login')
    await expectNoA11yViolations(container)
  })
})
