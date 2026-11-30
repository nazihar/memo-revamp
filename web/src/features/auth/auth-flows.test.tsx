import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { AdminUser, AdminUserPage, Me, Session } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import StepUpDialog from './StepUpDialog'

const mfaRequired: Session = { state: 'MFA_REQUIRED', organisation: 'Bank of Example' }

/** The session endpoint follows the sign-in: each step changes what it answers. */
function sessionSequence(initial: Session) {
  let current = initial
  server.use(http.get(`${API_ORIGIN}/api/v1/auth/session`, () => HttpResponse.json<Session>(current)))
  return (next: Session) => {
    current = next
  }
}

describe('sign-in', () => {
  it('sends an anonymous visitor to sign-in and back, with the CSRF token on the request', async () => {
    const user = userEvent.setup()
    const setSession = sessionSequence({ state: 'ANONYMOUS', organisation: 'Bank of Example' })
    const csrfHeaders: (string | null)[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/login`, ({ request }) => {
        csrfHeaders.push(request.headers.get('X-XSRF-TOKEN'))
        setSession(signedInSession())
        return HttpResponse.json<Session>(signedInSession())
      }),
    )
    const { container } = renderRoute('/')

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText('Bank of Example')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.type(screen.getByLabelText('Email'), 'nadia@bank.example')
    await user.type(screen.getByLabelText('Password'), 'violet harbour lantern sixteen')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Nadia$/ }),
    ).toBeInTheDocument()
    expect(csrfHeaders).toEqual(['test-csrf-token'])
  })

  it('says the same thing for every wrong-credentials answer and clears the password', async () => {
    const user = userEvent.setup()
    sessionSequence({ state: 'ANONYMOUS', organisation: 'Bank of Example' })
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/login`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:invalid-credentials', status: 401, title: 'x' }, { status: 401 }),
      ),
    )
    renderRoute('/login')

    await user.type(await screen.findByLabelText('Email'), 'nadia@bank.example')
    await user.type(screen.getByLabelText('Password'), 'wrong password here')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is incorrect, or the account is temporarily locked.',
    )
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  it('continues with a code when the session needs one, and explains a wrong code', async () => {
    const user = userEvent.setup()
    const setSession = sessionSequence(mfaRequired)
    let attempts = 0
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/mfa`, async ({ request }) => {
        attempts += 1
        const body = (await request.json()) as { code: string }
        if (body.code !== '123456') {
          return HttpResponse.json({ type: 'urn:memo:problem:invalid-credentials', status: 401 }, { status: 401 })
        }
        setSession(signedInSession())
        return HttpResponse.json<Session>(signedInSession())
      }),
    )
    renderRoute('/login?next=/me/security')

    expect(await screen.findByRole('heading', { level: 1, name: 'Enter your code' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Code'), '000000')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not valid.')

    await user.click(screen.getByRole('button', { name: 'Use a recovery code instead' }))
    expect(screen.getByLabelText('Recovery code')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Use the code from my app' }))
    await user.type(screen.getByLabelText('Code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'My security' })).toBeInTheDocument()
    expect(attempts).toBe(2)
  })

  it('keeps people with a pending enrolment out of the app', async () => {
    sessionSequence({ state: 'MFA_ENROLMENT_REQUIRED', organisation: 'Bank of Example' })
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/mfa/enrolment`, () =>
        HttpResponse.json({
          secret: 'JBSWY3DPEHPK3PXP',
          otpauthUri: 'otpauth://totp/x',
          qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
        }),
      ),
    )
    renderRoute('/')

    expect(await screen.findByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeInTheDocument()
    expect(await screen.findByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()
  })
})

const nadia: AdminUser = {
  id: '01900000-0000-7000-8000-0000000000bb',
  email: 'omar@bank.example',
  displayName: 'Omar Haddad',
  status: 'ACTIVE',
  tenantAdmin: false,
  mfaEnrolled: true,
  version: 3,
}

function adminBackend() {
  server.use(
    sessionHandler(signedInSession(true)),
    accessHandler(['identity.users.manage']),
    http.get(`${API_ORIGIN}/api/v1/me`, () =>
      HttpResponse.json<Me>({
        id: '01900000-0000-7000-8000-0000000000aa',
        email: 'nadia@bank.example',
        displayName: 'Nadia Karim',
        tenantAdmin: true,
        mfaEnrolled: true,
      }),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/users`, () => HttpResponse.json<AdminUserPage>({ items: [nadia] })),
  )
}

describe('user administration', () => {
  it('asks for a step-up when the server wants one, then retries the action once with If-Match', async () => {
    const user = userEvent.setup()
    adminBackend()
    const ifMatch: (string | null)[] = []
    let steppedUp = false
    server.use(
      http.post(`${API_ORIGIN}/api/v1/admin/users/:id/deactivate`, ({ request }) => {
        ifMatch.push(request.headers.get('If-Match'))
        if (!steppedUp) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
            { status: 401 },
          )
        }
        return HttpResponse.json<AdminUser>({ ...nadia, status: 'DEACTIVATED', version: 4 })
      }),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Actions for Omar Haddad' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Deactivate' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Deactivate Omar Haddad?' })
    await user.click(within(confirm).getByRole('button', { name: 'Deactivate' }))

    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByText('Done.')).toBeInTheDocument()
    expect(ifMatch).toEqual(['"3"', '"3"'])
  })

  it('invites with an Idempotency-Key and shows a taken email on its field', async () => {
    const user = userEvent.setup()
    adminBackend()
    const keys: (string | null)[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/admin/users`, ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        return HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 409,
            errors: [{ field: 'email', code: 'TAKEN', message: 'x' }],
          },
          { status: 409 },
        )
      }),
    )
    renderRoute('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Invite user' }))
    const dialog = await screen.findByRole('dialog', { name: 'Invite a user' })
    await user.type(within(dialog).getByLabelText('Work email'), 'omar@bank.example')
    await user.type(within(dialog).getByLabelText('Full name'), 'Omar Haddad')
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))

    expect(await within(dialog).findByText('An account with this email already exists.')).toBeInTheDocument()
    await waitFor(() => {
      expect(keys).toHaveLength(1)
    })
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('step-up states (redesign E05 T9, the StepUp board)', () => {
  const wrong = () =>
    HttpResponse.json({ type: 'urn:memo:problem:invalid-code', status: 401, title: 'x' }, { status: 401 })
  const tooMany = () =>
    HttpResponse.json({ type: 'urn:memo:problem:rate-limited', status: 429, title: 'x' }, { status: 429 })

  function open(withCode = true) {
    const onDone = vi.fn()
    const view = renderWithProviders(<StepUpDialog platform={false} withCode={withCode} onDone={onDone} />)
    return { onDone, container: view.container }
  }

  /** The six boxes hold one digit each; the code is what they hold together. */
  const typed = (dialog: HTMLElement) =>
    Array.from(dialog.querySelectorAll<HTMLInputElement>('[data-slot="input-otp-slot"]'))
      .map((box) => box.value)
      .join('')

  it('locks the code and says "Checking…" while the server checks, then carries on', async () => {
    const user = userEvent.setup()
    let answer: (() => void) | undefined
    const bodies: unknown[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, async ({ request }) => {
        bodies.push(await request.json())
        await new Promise<void>((resolve) => {
          answer = resolve
        })
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { onDone, container } = open()
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(dialog).findByLabelText('Code'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    const checking = await within(dialog).findByRole('button', { name: 'Checking…' })
    expect(checking).toBeDisabled()
    expect(within(dialog).getByLabelText('Code')).toBeDisabled()
    await expectNoA11yViolations(container)
    await waitFor(() => {
      expect(answer).toBeDefined()
    })
    answer?.()
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith(true)
    })
    expect(bodies).toEqual([{ code: '123456' }])
  }, 20_000)

  it('keeps a wrong code in the boxes and says so under them', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, async ({ request }) => {
        bodies.push(await request.json())
        return bodies.length === 1 ? wrong() : new HttpResponse(null, { status: 204 })
      }),
    )
    const { onDone, container } = open()
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(dialog).findByLabelText('Code'), '481209')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    const code = within(dialog).getByLabelText('Code')
    expect(await within(dialog).findByText('That did not match. Try again.')).toBeInTheDocument()
    expect(typed(dialog)).toBe('481209')
    expect(code).toHaveAttribute('aria-invalid', 'true')
    expect(code).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeEnabled()
    expect(onDone).not.toHaveBeenCalled()
    await expectNoA11yViolations(container)

    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith(true)
    })
    expect(bodies).toEqual([{ code: '481209' }, { code: '481209' }])
  }, 20_000)

  it('says "Too many attempts" in an alert in the dialog, and Confirm still works', async () => {
    const user = userEvent.setup()
    let sent = 0
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        sent += 1
        return sent < 3 ? tooMany() : new HttpResponse(null, { status: 204 })
      }),
    )
    const { onDone, container } = open()
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(dialog).findByLabelText('Code'), '481209')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('Too many attempts. Wait a minute and try again.')
    expect(typed(dialog)).toBe('481209')
    // The field gets the focus back once the check is over.
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Code')).toHaveFocus()
    })
    await expectNoA11yViolations(container)

    // Pressing Confirm again asks again: the same answer until the minute is up, then the code goes through.
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(sent).toBe(2)
    })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Too many attempts.')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith(true)
    })
  }, 20_000)

  it('asks for the password without an authenticator app, keeps a wrong one, and Cancel says no', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, async ({ request }) => {
        bodies.push(await request.json())
        return wrong()
      }),
    )
    const { onDone, container } = open(false)
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    expect(within(dialog).getByText('Enter your password to continue.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(bodies).toEqual([])

    await user.type(within(dialog).getByLabelText('Password'), 'violet harbour')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(await within(dialog).findByText('That did not match. Try again.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Password')).toHaveValue('violet harbour')
    expect(bodies).toEqual([{ password: 'violet harbour' }])
    await expectNoA11yViolations(container)

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(onDone).toHaveBeenCalledWith(false)
  }, 20_000)
})
