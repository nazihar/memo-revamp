import { screen } from '@testing-library/react'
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
