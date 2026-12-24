import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { API_ORIGIN, passwordRulesHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { expectFocused } from '@/test/focus'

/** Opens the reset page as an emailed link does: the token in the fragment, which the page takes out of the address. */
function openLink(token: string) {
  window.history.replaceState(null, '', `/reset-password#${token}`)
  return renderRoute('/reset-password')
}

describe('password reset (redesign E06 T6, the reset, sent, newpw and done screens)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('asks for the email, says what is missing, then says a link is on its way', async () => {
    const user = userEvent.setup()
    const asked: string[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/password-reset`, async ({ request }) => {
        asked.push(((await request.json()) as { email: string }).email)
        return new HttpResponse(null, { status: 202 })
      }),
    )
    const { container } = renderRoute('/reset-password')
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Email me a link' }))
    expect(await screen.findByText('Required.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Required.')
    // The form moves the focus once the error is drawn.
    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toHaveFocus()
    })
    await expectNoA11yViolations(container)

    await user.type(screen.getByLabelText('Email'), ' nadia@bank.example ')
    await user.click(screen.getByRole('button', { name: 'Email me a link' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Check your email' })).toBeInTheDocument()
    expect(screen.getByText(/expires in 30 minutes/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login')
    expect(asked).toEqual(['nadia@bank.example'])
  })

  it('says "Too many requests" when the server limits them', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/password-reset`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:rate-limited', status: 429, title: 'x' }, { status: 429 }),
      ),
    )
    renderRoute('/reset-password')
    await user.type(await screen.findByLabelText('Email'), 'nadia@bank.example')
    await user.click(screen.getByRole('button', { name: 'Email me a link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests.')
  })

  it('reads the minimum from the organisation’s rules, names it when the password is too short, and shows a refusal at the field', async () => {
    const user = userEvent.setup()
    server.use(
      passwordRulesHandler({ minLength: 15, maxLength: 128 }),
      http.post(`${API_ORIGIN}/api/v1/auth/password-reset/complete`, () =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            title: 'x',
            errors: [{ field: 'newPassword', code: 'BREACHED', message: 'x' }],
          },
          { status: 400 },
        ),
      ),
    )
    const { container } = openLink('tok-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })).toBeInTheDocument()
    expect(await screen.findByText(/^Use at least 15 characters\. A long phrase/)).toBeInTheDocument()
    // The token left the address at once.
    expect(window.location.hash).toBe('')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Set password' }))
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('Required.')
    // The minimum is checked as the person types once they have submitted (owner feedback 2026-12-19).
    await user.type(screen.getByLabelText('New password'), 'fourteen chars')
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('At least 15 characters.')
    // The server's refusal goes under the field, with the focus.
    await user.type(screen.getByLabelText('New password'), '!')
    await user.click(screen.getByRole('button', { name: 'Set password' }))
    expect(
      await screen.findByText('This password appears in known data breaches. Choose another one.'),
    ).toBeInTheDocument()
    await expectFocused(screen.getByLabelText('New password'))
  })

  it('says the password changed and the person was signed out everywhere', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/password-reset/complete`, () => new HttpResponse(null, { status: 204 })),
    )
    openLink('tok-2')
    await user.type(await screen.findByLabelText('New password'), 'violet harbour lantern sixteen')
    await user.click(screen.getByRole('button', { name: 'Set password' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Password changed' })).toBeInTheDocument()
    expect(screen.getByText(/You were signed out everywhere/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login')
  })

  it('sends an expired link back to the request, with its notice', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/password-reset/complete`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:invalid-token', status: 400, title: 'x' }, { status: 400 }),
      ),
    )
    openLink('tok-3')
    await user.type(await screen.findByLabelText('New password'), 'violet harbour lantern sixteen')
    await user.click(screen.getByRole('button', { name: 'Set password' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('This link is no longer valid. Ask for a new one.')
  })
})
