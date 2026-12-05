import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

describe('administration overview', () => {
  it('shows only the areas the viewer may use', async () => {
    server.use(sessionHandler(signedInSession(true)), accessHandler(['tenant.settings.manage', 'audit.read']))
    const { container } = renderRoute('/admin')

    expect(await screen.findByRole('heading', { level: 1, name: 'Administration' })).toBeInTheDocument()
    // The cards' accessible names include their descriptions; the menu's links do not.
    expect(await screen.findByRole('link', { name: /Two-step sign-in, session length/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /a verifiable export/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Invite people/ })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })
})

describe('suspended organisation', () => {
  it('shows a full-page notice instead of the app', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/auth/session`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:tenant-suspended', status: 403, detail: 'This organisation is suspended.' },
          { status: 403 },
        ),
      ),
    )
    renderRoute('/')

    expect(await screen.findByRole('heading', { name: 'This organisation is suspended' })).toBeInTheDocument()
  })
})

describe('users', () => {
  it('says what the invitation lacks, in the dialog (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    let sent = 0
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['identity.users.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/users`, () => HttpResponse.json({ items: [] })),
      http.post(`${API_ORIGIN}/api/v1/admin/users`, () => {
        sent += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderRoute('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Invite user' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Invite a user' })
    const send = within(dialog).getByRole('button', { name: 'Send invitation' })
    await user.click(send)
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    expect(within(dialog).getByLabelText('Work email')).toHaveFocus()
    expect(send).toBeEnabled()
    expect(within(dialog).getByRole('checkbox', { name: 'Administrator of the organisation' })).not.toBeChecked()
    await expectNoA11yViolations(dialog)
    expect(sent).toBe(0)
  })
})
