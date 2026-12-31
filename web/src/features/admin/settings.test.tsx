// The Settings section (redesign E07 T10, design §4.8): Security, Email, Branding, Language and terms.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { MailLogEntry, MailLogSearch, MailSettingsView, SecuritySettingsView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { expectFocused } from '@/test/focus'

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
    biometricStepUp: true,
    phoneNotifications: true,
    phoneScreenshots: true,
    savedMemoDays: 7,
  },
  limits: [
    { field: 'idleMinutes', min: 5, max: 480, default: 30 },
    { field: 'stepUpMinutes', min: 1, max: 30, default: 5 },
  ],
  version: 2,
}

const STEP_UP = { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 }

function asAdmin(permission: string) {
  server.use(sessionHandler(signedInSession(true)), accessHandler([permission]))
}

const saveBar = (name: string) => screen.getByRole('region', { name })

describe('security settings', () => {
  it('shows the allowed range and the server’s field error', async () => {
    const user = userEvent.setup()
    asAdmin('tenant.settings.manage')
    server.use(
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
    // The cards, and what people will notice.
    expect(screen.getByRole('heading', { level: 2, name: 'Sessions' })).toBeInTheDocument()
    const notice = screen.getByRole('complementary', { name: 'What people will notice' })
    expect(notice).toHaveTextContent('People are signed out after 30 minutes without activity, and after 12 hours')
    await user.clear(idle)
    await user.type(idle, '2')
    await user.click(within(saveBar('Save the security settings')).getByRole('button', { name: 'Save' }))

    // Out of range is said before sending, with focus on the field.
    expect(await screen.findByText('Between 5 and 480.')).toBeInTheDocument()
    await expectFocused(idle)
    await user.clear(idle)
    await user.type(idle, '120')
    expect(screen.queryByText('Between 5 and 480.')).not.toBeInTheDocument()
    expect(notice).toHaveTextContent('signed out after 2 hours without activity')
    // The server is the authority: its refusal goes under the field.
    await user.click(within(saveBar('Save the security settings')).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter a number from 5 to 480.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('warns what two-step sign-in for everyone does, and saves through step-up', async () => {
    const user = userEvent.setup()
    let sent: { mfaRequired?: string } = {}
    let steppedUp = false
    asAdmin('tenant.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/security-settings`, () =>
        HttpResponse.json({ ...security, settings: { ...security.settings, mfaRequired: 'admins' } }),
      ),
      http.put(`${API_ORIGIN}/api/v1/admin/security-settings`, async ({ request }) => {
        if (!steppedUp) return HttpResponse.json(STEP_UP, { status: 401 })
        sent = (await request.json()) as typeof sent
        return HttpResponse.json(security)
      }),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/admin/security')

    const group = await screen.findByRole('radiogroup', { name: 'Who must use two-step sign-in' })
    expect(within(group).getByRole('radio', { name: /Administrators only/ })).toBeChecked()
    await user.click(within(group).getByRole('radio', { name: 'Everyone' }))
    const bar = saveBar('Save the security settings')
    expect(bar).toHaveTextContent('Everyone who has not set up two-step sign-in will have to at their next sign-in.')
    await expectNoA11yViolations(container)

    await user.click(within(bar).getByRole('button', { name: 'Save' }))
    const confirm = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(confirm).findByLabelText('Code'), '123456')
    await user.click(within(confirm).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(sent.mfaRequired).toBe('all')
  })

  it('turns off Face ID, notifications, screenshots and saved memos on phones', async () => {
    const user = userEvent.setup()
    let sent: {
      biometricStepUp?: boolean
      phoneNotifications?: boolean
      phoneScreenshots?: boolean
      savedMemoDays?: number
    } = {}
    asAdmin('tenant.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/security-settings`, () => HttpResponse.json(security)),
      http.put(`${API_ORIGIN}/api/v1/admin/security-settings`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json(security)
      }),
    )
    renderRoute('/admin/security')
    const face = await screen.findByRole('checkbox', { name: /Face ID or a fingerprint/ })
    expect(face).toBeChecked()
    await user.click(face)
    await user.click(screen.getByRole('checkbox', { name: /Phones show a notification/ }))
    await user.click(screen.getByRole('checkbox', { name: /take screenshots of memos/ }))
    const days = screen.getByLabelText(/Days an opened memo can be read/)
    await user.clear(days)
    await user.type(days, '0')
    const notices = screen.getByRole('complementary', { name: 'What people will notice' })
    expect(notices).toHaveTextContent('On a phone, people type their code to confirm a decision.')
    expect(notices).toHaveTextContent('Their phone shows no notifications.')
    await user.click(within(saveBar('Save the security settings')).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(sent).toMatchObject({
      biometricStepUp: false,
      phoneNotifications: false,
      phoneScreenshots: false,
      savedMemoDays: 0,
    })
  })

  it('asks before leaving with unsaved changes; a cancelled step-up changes nothing and says nothing', async () => {
    const user = userEvent.setup()
    let puts = 0
    asAdmin('tenant.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/security-settings`, () => HttpResponse.json(security)),
      http.put(`${API_ORIGIN}/api/v1/admin/security-settings`, () => {
        puts += 1
        return HttpResponse.json(STEP_UP, { status: 401 })
      }),
    )
    const { router } = renderRoute('/admin/security')

    const confirmation = await screen.findByLabelText('A confirmation lasts (minutes)')
    await user.clear(confirmation)
    await user.type(confirmation, '1')
    void router.navigate({ to: '/admin' })
    const leave = await screen.findByRole('alertdialog', { name: 'Leave without saving?' })
    await user.click(within(leave).getByRole('button', { name: 'Stay on this page' }))
    expect(router.state.location.pathname).toBe('/admin/security')

    await user.click(within(saveBar('Save the security settings')).getByRole('button', { name: 'Save' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.click(within(stepUp).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).not.toBeInTheDocument()
    })
    expect(puts).toBe(1)
    expect(confirmation).toHaveValue('1')
    expect(screen.queryByText('Not done')).not.toBeInTheDocument()
    expect(saveBar('Save the security settings')).toHaveTextContent('Unsaved changes.')
  })
})

describe('email', () => {
  it('says the platform’s server sends the emails when the organisation has none of its own (item 15)', async () => {
    asAdmin('notification.settings.manage')
    server.use(
      // The server's "none": 204, which the client hands over as an empty object.
      http.get(`${API_ORIGIN}/api/v1/admin/mail-settings`, () => new HttpResponse(null, { status: 204 })),
      http.post(`${API_ORIGIN}/api/v1/admin/mail-log/query`, () => HttpResponse.json({ entries: [] })),
    )
    renderRoute('/admin/email')
    expect(
      await screen.findByRole('heading', { level: 2, name: 'The platform’s mail server' }, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('undefined')
    expect(screen.getByRole('button', { name: 'Use your own mail server' })).toBeInTheDocument()
  }, 20_000)

  const relay: MailSettingsView = {
    host: 'smtp.bank.example',
    port: 587,
    tlsMode: 'STARTTLS',
    username: 'memo',
    passwordSet: true,
    fromAddress: 'board@bank.example',
    fromName: 'Board office',
    version: 3,
  }
  const entry = (id: string, status: string): MailLogEntry => ({
    id,
    to: `${id}@bank.example`,
    template: 'INVITATION',
    status,
    attempts: status === 'FAILED' ? 8 : 1,
    createdAt: '2026-11-20T08:40:00Z',
  })

  it('shows the server in a summary and changes it in a dialog, with the version it saw', async () => {
    const user = userEvent.setup()
    let sent: { ifMatch: string | null; body: unknown } | undefined
    asAdmin('notification.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/mail-settings`, () => HttpResponse.json<MailSettingsView>(relay)),
      http.post(`${API_ORIGIN}/api/v1/admin/mail-log/query`, () => HttpResponse.json({ entries: [] })),
      http.put(`${API_ORIGIN}/api/v1/admin/mail-settings`, async ({ request }) => {
        sent = { ifMatch: request.headers.get('If-Match'), body: await request.json() }
        return HttpResponse.json<MailSettingsView>({ ...relay, version: 4 })
      }),
    )
    const { container } = renderRoute('/admin/email')

    expect(await screen.findByRole('heading', { level: 2, name: 'Your own mail server' }))
    expect(screen.getByText('In use')).toBeInTheDocument()
    expect(screen.getByText('smtp.bank.example:587')).toBeInTheDocument()
    expect(screen.getByText(/Board office/)).toHaveTextContent('Board office <board@bank.example>')
    expect(screen.getByText('A failed email is tried again, up to 8 attempts in all.')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = await screen.findByRole('dialog', { name: 'Change the mail server' })
    expect(dialog).toHaveTextContent('send a test email to check that the server accepts them')
    const host = within(dialog).getByLabelText(/Mail server/)
    expect(host).toHaveValue('smtp.bank.example')
    expect(within(dialog).getByLabelText(/Password/)).toHaveValue('')
    expect(within(dialog).getByText('A password is stored. Leave empty to keep it.')).toBeInTheDocument()
    await expectNoA11yViolations(dialog)

    await user.clear(host)
    await user.type(host, 'mail.bank.example')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Mail server saved.')).toBeInTheDocument()
    expect(sent?.ifMatch).toBe('"3"')
    expect(sent?.body).toMatchObject({ host: 'mail.bank.example', port: 587, tlsMode: 'STARTTLS' })
    expect(sent?.body).not.toHaveProperty('password')
  })

  it('goes back to the platform’s server after a confirmation', async () => {
    const user = userEvent.setup()
    let removed = 0
    asAdmin('notification.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/mail-settings`, () =>
        removed ? new HttpResponse(null, { status: 204 }) : HttpResponse.json<MailSettingsView>(relay),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/mail-log/query`, () => HttpResponse.json({ entries: [] })),
      http.delete(`${API_ORIGIN}/api/v1/admin/mail-settings`, () => {
        removed += 1
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/admin/email')

    await user.click(await screen.findByRole('button', { name: "Use the platform's server" }))
    const dialog = await screen.findByRole('dialog', { name: 'Use the platform’s mail server?' })
    expect(dialog).toHaveTextContent('Your server’s settings are removed.')
    await user.click(within(dialog).getByRole('button', { name: "Use the platform's server" }))
    expect(await screen.findByRole('heading', { level: 2, name: 'The platform’s mail server' })).toBeInTheDocument()
    expect(removed).toBe(1)
    expect(screen.getByRole('button', { name: 'Use your own mail server' })).toBeInTheDocument()
  })

  it('lists a failed email on the Failed tab with its count (E07-c)', async () => {
    const user = userEvent.setup()
    const asked: (string | null)[] = []
    const searched: string[] = []
    asAdmin('notification.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/mail-settings`, () => new HttpResponse(null, { status: 204 })),
      http.post(`${API_ORIGIN}/api/v1/admin/mail-log/query`, async ({ request }) => {
        const { status, address } = (await request.json()) as MailLogSearch
        asked.push(status ?? null)
        if (address) searched.push(address)
        return status === 'FAILED' || address
          ? HttpResponse.json({ entries: [entry('l.begum', 'FAILED')], total: 1 })
          : HttpResponse.json({ entries: [entry('n.jahan', 'SENT'), entry('l.begum', 'FAILED')], total: 2 })
      }),
    )
    const { container } = renderRoute('/admin/email')

    const failedTab = await screen.findByRole('tab', { name: 'Failed 1' })
    expect(await screen.findByText('n.jahan@bank.example')).toBeInTheDocument()
    await user.click(failedTab)
    await waitFor(() => {
      expect(screen.queryByText('n.jahan@bank.example')).not.toBeInTheDocument()
    })
    expect(screen.getByText('l.begum@bank.example')).toBeInTheDocument()
    expect(asked).toContain('FAILED')

    // An address is searched for in the body, never in the URL (item 17).
    await user.click(screen.getByRole('tab', { name: 'All 2' }))
    expect(await screen.findByText('n.jahan@bank.example')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Search emails' }), 'l.begum')
    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(screen.queryByText('n.jahan@bank.example')).not.toBeInTheDocument()
    expect(searched.at(-1)).toBe('l.begum')
    await expectNoA11yViolations(container)
  })

  it('says why a test email failed, in the card', async () => {
    const user = userEvent.setup()
    asAdmin('notification.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/mail-settings`, () => HttpResponse.json<MailSettingsView>(relay)),
      http.post(`${API_ORIGIN}/api/v1/admin/mail-log/query`, () => HttpResponse.json({ entries: [] })),
      http.post(`${API_ORIGIN}/api/v1/admin/mail-settings/test`, () =>
        HttpResponse.json({ ok: false, relay: 'tenant', smtpCode: 535, errorClass: 'AuthenticationFailed' }),
      ),
    )
    renderRoute('/admin/email')

    await user.click(await screen.findByRole('button', { name: 'Send a test email to me' }))
    expect(
      await screen.findByText('The mail server did not accept the test email (535 AuthenticationFailed).'),
    ).toBeInTheDocument()
  })
})

describe('language and terms', () => {
  function languageHandlers(asked: string[] = []) {
    return [
      http.get(`${API_ORIGIN}/api/v1/admin/preferences`, () =>
        HttpResponse.json({ preferences: { locale: 'en', timeZone: 'Asia/Dhaka' }, version: 1 }),
      ),
      http.get(`${API_ORIGIN}/api/v1/terms`, ({ request }) => {
        const locale = new URL(request.url).searchParams.get('locale') ?? ''
        asked.push(locale)
        return HttpResponse.json({ locale, terms: [], version: 0 })
      }),
    ]
  }

  it('saves the defaults from their own bar, with the time zone from a combobox', async () => {
    const user = userEvent.setup()
    let preferences: { locale?: string; timeZone?: string } = {}
    asAdmin('tenant.settings.manage')
    server.use(
      ...languageHandlers(),
      http.put(`${API_ORIGIN}/api/v1/admin/preferences`, async ({ request }) => {
        preferences = (await request.json()) as typeof preferences
        return HttpResponse.json({ preferences, version: 2 })
      }),
    )
    const { container } = renderRoute('/admin/language')

    const zone = await screen.findByRole('combobox', { name: 'Time zone' })
    expect(zone).toHaveTextContent(/^Asia\/Dhaka \(GMT\+6\)$/)
    await user.click(screen.getByRole('combobox', { name: 'Default language' }))
    await user.click(await screen.findByRole('option', { name: 'العربية (Arabic)' }))
    await user.click(zone)
    const search = await screen.findByRole('combobox', { name: 'Search time zones' })
    await waitFor(() => {
      expect(search).toHaveFocus()
    })
    await user.type(search, 'Kolkata')
    await user.click(await screen.findByRole('option', { name: 'Asia/Kolkata (GMT+5:30)' }))
    // Only the defaults' bar shows: the terms have no changes.
    expect(screen.queryByRole('region', { name: 'Save your terms' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(saveBar('Save the defaults')).getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(preferences).toEqual({ locale: 'ar', timeZone: 'Asia/Kolkata' })
  })

  it('edits each language’s terms on its tab, and asks before leaving a tab with unsaved terms', async () => {
    const user = userEvent.setup()
    const asked: string[] = []
    let saved: { locale?: string; terms?: unknown[] } = {}
    asAdmin('tenant.settings.manage')
    server.use(
      ...languageHandlers(asked),
      http.put(`${API_ORIGIN}/api/v1/admin/terms`, async ({ request }) => {
        saved = (await request.json()) as typeof saved
        return HttpResponse.json({ ...saved, version: 1 })
      }),
    )
    const { container } = renderRoute('/admin/language')

    const one = await screen.findByRole('textbox', { name: 'Unit (department, branch): One' })
    // The standard words show as placeholders for the page's own language.
    expect(one).toHaveAttribute('placeholder', 'unit')
    await user.type(one, 'department')
    expect(saveBar('Save your terms')).toHaveTextContent('Unsaved changes.')

    // Another language's tab asks first; staying keeps the words.
    await user.click(screen.getByRole('tab', { name: 'العربية (Arabic)' }))
    const leave = await screen.findByRole('alertdialog', { name: 'Switch language without saving?' })
    await user.click(within(leave).getByRole('button', { name: 'Keep editing' }))
    expect(one).toHaveValue('department')

    await user.click(within(saveBar('Save your terms')).getByRole('button', { name: 'Save terms' }))
    await screen.findByText('Saved.')
    expect(saved).toMatchObject({ locale: 'en', terms: [{ term: 'unit', one: 'department', other: '' }] })

    // Arabic adds the grammatical gender column, a Select per term.
    await user.click(screen.getByRole('tab', { name: 'العربية (Arabic)' }))
    expect(await screen.findByRole('columnheader', { name: 'Grammatical gender' })).toBeInTheDocument()
    expect(asked).toContain('ar')
    const genders = screen.getAllByRole('combobox', { name: /Grammatical gender/ })
    expect(genders).toHaveLength(4)
    expect(genders[0]).toHaveTextContent('Masculine')
    await expectNoA11yViolations(container)
  })
})

describe('branding', () => {
  it('checks a colour three ways as you type, previews it, and will not save one too hard to read', async () => {
    const user = userEvent.setup()
    let puts = 0
    asAdmin('tenant.settings.manage')
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/branding`, () =>
        HttpResponse.json({ organisation: 'Bank of Example', version: 0 }),
      ),
      http.put(`${API_ORIGIN}/api/v1/admin/branding`, () => {
        puts += 1
        return HttpResponse.json({ organisation: 'Bank of Example', colourLight: '#1f4e8c', version: 1 })
      }),
    )
    const { container } = renderRoute('/admin/branding')

    const light = await screen.findByLabelText(/Colour, light theme/)
    expect(screen.getByText('No logo yet.')).toBeInTheDocument()
    expect(screen.getByText('Light theme')).toBeInTheDocument()
    expect(screen.getByText('Dark theme')).toBeInTheDocument()
    await user.type(light, '#ffff00')
    expect(await screen.findAllByText('Too little contrast')).not.toHaveLength(0)
    const bar = saveBar('Save the branding')
    expect(bar).toHaveTextContent('A colour is too hard to read.')
    await user.click(within(bar).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Too little contrast. A darker colour is needed.')).toBeInTheDocument()
    expect(puts).toBe(0)

    // Readable on the page (4.54:1 on white) but not under the text on the colour (4.35:1 on #fafafa; ADR-0072).
    await user.clear(light)
    await user.type(light, '#767676')
    expect(screen.getByText('Text on the colour').closest('li')).toHaveTextContent('Too little contrast')
    expect(screen.getByText('Links on the page').closest('li')).toHaveTextContent('Readable')
    await user.clear(light)
    await user.type(light, '#1f4e8c')
    expect(screen.queryByText('Too little contrast')).not.toBeInTheDocument()
    expect(screen.getAllByText('Readable')).toHaveLength(3)
    expect(screen.getByText('On the sidebar and panels')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(saveBar('Save the branding')).getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(puts).toBe(1)
  })
})
