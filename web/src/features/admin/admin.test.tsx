import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { SecuritySettingsView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const security: SecuritySettingsView = {
  settings: {
    mfaRequired: 'all',
    idleMinutes: 30,
    absoluteHours: 12,
    stepUpMinutes: 5,
    passwordMinLength: 12,
    throttleAfter: 5,
    lockAfter: 20,
    lockMinutes: 30,
  },
  limits: [{ field: 'idleMinutes', min: 5, max: 480, default: 30 }],
  version: 2,
}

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

describe('security settings', () => {
  it('shows the allowed range and the server’s field error', async () => {
    const user = userEvent.setup()
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['tenant.settings.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/security-settings`, () => HttpResponse.json(security)),
      http.put(`${API_ORIGIN}/api/v1/admin/security-settings`, () =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            errors: [{ field: 'idleMinutes', code: 'OUT_OF_RANGE', message: 'Enter a number from 5 to 480.' }],
          },
          { status: 400 },
        ),
      ),
    )
    const { container } = renderRoute('/admin/security')

    const idle = await screen.findByLabelText(/Sign out after inactivity/)
    expect(screen.getByText('5–480')).toBeInTheDocument()
    await user.clear(idle)
    await user.type(idle, '2')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Out of range is said before sending (FormPage, redesign E02 T6b), with focus on the field.
    expect(await screen.findByText('Between 5 and 480.')).toBeInTheDocument()
    expect(idle).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    await user.clear(idle)
    await user.type(idle, '6')
    expect(screen.queryByText('Between 5 and 480.')).not.toBeInTheDocument()
    // The server is the authority: its refusal goes under the field.
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter a number from 5 to 480.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('chooses who needs two-step sign-in with radios (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    let sent: { mfaRequired?: string } = {}
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['tenant.settings.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/security-settings`, () => HttpResponse.json(security)),
      http.put(`${API_ORIGIN}/api/v1/admin/security-settings`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json(security)
      }),
    )
    const { container } = renderRoute('/admin/security')

    const group = await screen.findByRole('radiogroup', { name: 'Who must use two-step sign-in' })
    expect(within(group).getByRole('radio', { name: 'Everyone' })).toBeChecked()
    await user.click(within(group).getByRole('radio', { name: /Administrators only/ }))
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await screen.findByText('Saved.')
    expect(sent.mfaRequired).toBe('admins')
  })
})

describe('language and terms', () => {
  it('chooses languages with Selects (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    let preferences: { locale?: string } = {}
    const asked: string[] = []
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['tenant.settings.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/preferences`, () =>
        HttpResponse.json({ preferences: { locale: 'en', timeZone: 'Asia/Dhaka' }, version: 1 }),
      ),
      http.put(`${API_ORIGIN}/api/v1/admin/preferences`, async ({ request }) => {
        preferences = (await request.json()) as typeof preferences
        return HttpResponse.json({ preferences: { locale: 'ar', timeZone: 'Asia/Dhaka' }, version: 2 })
      }),
      http.get(`${API_ORIGIN}/api/v1/terms`, ({ request }) => {
        const locale = new URL(request.url).searchParams.get('locale') ?? ''
        asked.push(locale)
        return HttpResponse.json({ locale, terms: [], version: 0 })
      }),
    )
    const { container } = renderRoute('/admin/language')

    const language = await screen.findByRole('combobox', { name: 'Default language' })
    await user.click(language)
    await user.click(await screen.findByRole('option', { name: 'العربية' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(preferences.locale).toBe('ar')

    // The terms' language: Arabic adds the grammatical gender column, a Select per term.
    await user.click(screen.getByRole('combobox', { name: 'Language' }))
    await user.click(await screen.findByRole('option', { name: 'العربية' }))
    expect(await screen.findByRole('columnheader', { name: 'Grammatical gender' })).toBeInTheDocument()
    expect(asked).toContain('ar')
    const genders = screen.getAllByRole('combobox', { name: /Grammatical gender/ })
    expect(genders).toHaveLength(4)
    expect(genders[0]).toHaveTextContent('Masculine')
    await expectNoA11yViolations(container)
  })
})

describe('branding', () => {
  it('reports the contrast of a colour as you type', async () => {
    const user = userEvent.setup()
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['tenant.settings.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/branding`, () =>
        HttpResponse.json({ organisation: 'Bank of Example', version: 0 }),
      ),
    )
    const { container } = renderRoute('/admin/branding')

    const light = await screen.findByLabelText(/Colour, light theme/)
    await user.type(light, '#ffff00')
    expect(await screen.findAllByText('Too little contrast')).not.toHaveLength(0)
    // Readable on the page (4.54:1 on white) but not under the button text (4.35:1 on #fafafa; ADR-0072).
    await user.clear(light)
    await user.type(light, '#767676')
    const button = screen.getByText('Text on buttons').closest('li')
    expect(button).toHaveTextContent('Too little contrast')
    expect(screen.getByText('On the page').closest('li')).toHaveTextContent('Readable')
    await user.clear(light)
    await user.type(light, '#1f4e8c')
    expect(screen.queryByText('Too little contrast')).not.toBeInTheDocument()
    expect(screen.getAllByText('Readable')).toHaveLength(3)
    expect(screen.getByText('On panels')).toBeInTheDocument()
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
