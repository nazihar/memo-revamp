import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import type { Invitation } from '@/api/generated/types.gen'
import { API_ORIGIN, passwordRulesHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** Opens the invitation as the emailed link does: the token in the fragment. */
function openLink(token: string) {
  window.history.replaceState(null, '', `/invitation#${token}`)
  return renderRoute('/invitation')
}

const farhana: Invitation = {
  displayName: 'Farhana Rahman',
  email: 'f***@bank.example',
  organisation: 'Bank of Example',
}

describe('an invitation (redesign E06 T6, the invite and expired screens)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('names the organisation and the invitee with the address masked, and gives the organisation’s minimum', async () => {
    const user = userEvent.setup()
    server.use(
      passwordRulesHandler({ minLength: 15, maxLength: 128 }),
      http.post(`${API_ORIGIN}/api/v1/auth/invitations/lookup`, () => HttpResponse.json<Invitation>(farhana)),
      http.post(`${API_ORIGIN}/api/v1/auth/invitations/accept`, () =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            title: 'x',
            errors: [{ field: 'password', code: 'TOO_SHORT', message: 'x', minLength: 15 }],
          },
          { status: 400 },
        ),
      ),
    )
    const { container } = openLink('inv-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Join Bank of Example' })).toBeInTheDocument()
    expect(screen.getByText('You were invited as Farhana Rahman (f***@bank.example). Choose a password to finish.'))
    const field = screen.getByLabelText('Password')
    await screen.findByText(/^At least 15 characters\./)
    expect(field).toHaveAccessibleDescription(
      'At least 15 characters. A long phrase is easier to remember than a complex word.',
    )
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Set password and continue' }))
    expect(field).toHaveAccessibleDescription(expect.stringContaining('Required.'))
    await user.type(field, 'fourteen chars')
    await user.click(screen.getByRole('button', { name: 'Set password and continue' }))
    // The organisation's minimum is checked before the server is asked (owner feedback 2026-12-19).
    expect(field).toHaveAccessibleDescription(expect.stringContaining('At least 15 characters.'))
    expect(field).toHaveFocus()
    // The server's own minimum (here the same) says it the same way, at the field.
    await user.type(field, '!')
    expect(field).not.toHaveAttribute('aria-invalid')
    await user.click(screen.getByRole('button', { name: 'Set password and continue' }))
    expect(await screen.findByText('At least 15 characters.')).toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'true')
  })

  it('says an invitation already used is no longer valid, with the way to sign in', async () => {
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/invitations/lookup`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:invalid-token', status: 400, title: 'x' }, { status: 400 }),
      ),
    )
    const { container } = openLink('inv-2')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This invitation is no longer valid' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login')
    await expectNoA11yViolations(container)
  })
})
