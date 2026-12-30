import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppDevice, Me, MfaEnrolmentConfirmed, MfaEnrolment, MySession } from '@/api/generated/types.gen'
import { createIntl } from 'react-intl'
import { API_ORIGIN, passwordRulesHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { lastActiveWhen } from './last-active'
import { expectFocused } from '@/test/focus'

const me: Me = {
  id: '01900000-0000-7000-8000-0000000000aa',
  displayName: 'Nadia Karim',
  email: 'nadia@bank.example',
  mfaEnrolled: true,
  tenantAdmin: false,
}

const NOW = new Date('2026-12-06T12:00:00Z')
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Safari/604.1'

const thisDevice: MySession = {
  id: 's-this',
  current: true,
  userAgent: CHROME,
  ipAddress: '10.0.0.7',
  signedInAt: '2026-12-01T08:00:00Z',
  lastActiveAt: '2026-12-06T11:59:30Z',
}
const phone: MySession = {
  id: 's-phone',
  current: false,
  userAgent: IPHONE,
  ipAddress: '10.0.0.9',
  signedInAt: '2026-11-20T08:00:00Z',
  lastActiveAt: '2026-12-05T12:00:00Z',
}

const stepUpRequired = () =>
  HttpResponse.json(
    { type: 'urn:memo:problem:step-up-required', status: 401, title: 'x', stepUpWindowSeconds: 300 },
    { status: 401 },
  )

/** The page's reads: me and the devices, which [sessions] can change between reads. */
function backend(sessions: { list: MySession[] }) {
  server.use(
    sessionHandler(signedInSession()),
    http.get(`${API_ORIGIN}/api/v1/me`, () => HttpResponse.json<Me>(me)),
    http.get(`${API_ORIGIN}/api/v1/me/sessions`, () => HttpResponse.json<MySession[]>(sessions.list)),
    http.get(`${API_ORIGIN}/api/v1/me/app-devices`, () => HttpResponse.json<AppDevice[]>([])),
    http.get(`${API_ORIGIN}/api/v1/me/app-devices/connect-code`, () =>
      HttpResponse.json({
        address: 'https://demo.memo.example',
        qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      }),
    ),
  )
}

const iphone: AppDevice = {
  id: 'd-1',
  name: 'Nadia’s iPhone',
  platform: 'IOS',
  connectedAt: '2026-11-02T08:00:00Z',
  lastUsedAt: '2026-12-06T11:59:30Z',
}

/** Answers the step-up dialog with a code once the server asks for one. */
async function confirmItIsYou(user: ReturnType<typeof userEvent.setup>) {
  const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
  await user.type(await within(stepUp).findByLabelText('Code'), '123456')
  await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
}

describe('My security (redesign E06 T7)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the code to connect a phone, with the address in words', async () => {
    backend({ list: [thisDevice] })
    const { container } = renderRoute('/me/security')
    expect(await screen.findByRole('img', { name: 'Code to scan with the app on your phone' })).toBeInTheDocument()
    expect(screen.getByText('https://demo.memo.example')).toBeInTheDocument()
    expect(await screen.findByText('No phones or tablets connected.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('lists connected phones and removes one after asking', async () => {
    const user = userEvent.setup()
    backend({ list: [thisDevice] })
    let list = [iphone]
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/app-devices`, () => HttpResponse.json<AppDevice[]>(list)),
      http.delete(`${API_ORIGIN}/api/v1/me/app-devices/d-1`, () => {
        list = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/me/security')
    const table = await screen.findByRole('table', { name: 'Your phones and tablets' })
    expect(await within(table).findByText('Nadia’s iPhone')).toBeInTheDocument()
    expect(within(table).getByText('Now')).toBeInTheDocument()

    await user.click(within(table).getByRole('button', { name: 'Remove Nadia’s iPhone' }))
    const ask = await screen.findByRole('alertdialog', { name: 'Remove Nadia’s iPhone?' })
    expect(list).toHaveLength(1)
    await user.click(within(ask).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('The device was removed.')).toBeInTheDocument()
    expect(await screen.findByText('No phones or tablets connected.')).toBeInTheDocument()
  })

  it('lists the devices with relative times; this device has no Sign out, another asks first', async () => {
    const user = userEvent.setup()
    const sessions = { list: [thisDevice, phone] }
    const revoked: string[] = []
    backend(sessions)
    server.use(
      http.delete(`${API_ORIGIN}/api/v1/me/sessions/:id`, ({ params }) => {
        revoked.push(String(params.id))
        sessions.list = [thisDevice]
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/me/security')

    const table = await screen.findByRole('table', { name: 'Signed-in devices' })
    await within(table).findByText('Safari on iOS')
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('Chrome on Windows')
    expect(rows[1]).toHaveTextContent('This device')
    expect(rows[1]).toHaveTextContent('Now')
    expect(within(rows[1]!).queryByRole('button', { name: 'Sign out' })).toBeNull()
    expect(rows[2]).toHaveTextContent('Safari on iOS')
    // The hour as the locale writes it ("12:00" or "12:00 PM").
    expect(rows[2]).toHaveTextContent(/Yesterday, \d\d:\d\d/)
    expect(within(rows[2]!).getByText('10.0.0.9')).toHaveAttribute('dir', 'ltr')
    await expectNoA11yViolations(container)

    await user.click(within(rows[2]!).getByRole('button', { name: 'Sign out' }))
    const ask = screen.getByRole('alertdialog', { name: 'Sign out Safari on iOS?' })
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }))
    expect(revoked).toEqual([])

    await user.click(within(rows[2]!).getByRole('button', { name: 'Sign out' }))
    await user.click(
      within(screen.getByRole('alertdialog', { name: 'Sign out Safari on iOS?' })).getByRole('button', {
        name: 'Sign out',
      }),
    )
    expect(await screen.findByText('The device was signed out.')).toBeInTheDocument()
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(2)
    })
    expect(revoked).toEqual(['s-phone'])
  })

  it('says a device already signed out, and the list catches up', async () => {
    const user = userEvent.setup()
    const sessions = { list: [thisDevice, phone] }
    backend(sessions)
    server.use(
      http.delete(`${API_ORIGIN}/api/v1/me/sessions/:id`, () => {
        sessions.list = [thisDevice]
        return HttpResponse.json({ type: 'about:blank', status: 404, title: 'x' }, { status: 404 })
      }),
    )
    renderRoute('/me/security')
    const table = await screen.findByRole('table', { name: 'Signed-in devices' })
    await user.click(await within(table).findByRole('button', { name: 'Sign out' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByText('That device was already signed out.')).toBeInTheDocument()
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(2)
    })
  })

  it('shows each device as a card with its last activity on a phone', async () => {
    media.phone = true
    backend({ list: [thisDevice, phone] })
    const { container } = renderRoute('/me/security')
    const cards = await screen.findByRole('list', { name: 'Signed-in devices' })
    await within(cards).findByText('Safari on iOS')
    const items = within(cards).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Chrome on Windows')
    // "Last active Now · 10.0.0.7": the separator is drawn by CSS, so the text runs on.
    expect(items[0]).toHaveTextContent('Last active Now10.0.0.7')
    expect(items[1]).toHaveTextContent(/Last active Yesterday, \d\d:\d\d( [AP]M)?10\.0\.0\.9/)
    expect(within(items[1]!).getByText('10.0.0.9')).toHaveAttribute('dir', 'ltr')
    expect(within(items[1]!).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    await expectNoA11yViolations(container)
  })

  it('changes the password in a dialog: what is missing, the minimum from the rules, then the list refetched', async () => {
    const user = userEvent.setup()
    const sessions = { list: [thisDevice, phone] }
    let reads = 0
    let steppedUp = false
    const sent: unknown[] = []
    backend(sessions)
    server.use(
      passwordRulesHandler({ minLength: 15, maxLength: 128 }),
      http.get(`${API_ORIGIN}/api/v1/me/sessions`, () => {
        reads++
        return HttpResponse.json<MySession[]>(sessions.list)
      }),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
      http.put(`${API_ORIGIN}/api/v1/me/password`, async ({ request }) => {
        if (!steppedUp) return stepUpRequired()
        const body = (await request.json()) as { currentPassword: string; newPassword: string }
        sent.push(body)
        if (body.newPassword.length < 15) {
          return HttpResponse.json(
            {
              type: 'urn:memo:problem:validation',
              status: 400,
              title: 'x',
              errors: [{ field: 'newPassword', code: 'TOO_SHORT', message: 'x', minLength: 15 }],
            },
            { status: 400 },
          )
        }
        if (body.currentPassword !== 'the old one') {
          return HttpResponse.json(
            {
              type: 'urn:memo:problem:validation',
              status: 400,
              title: 'x',
              errors: [{ field: 'currentPassword', code: 'INCORRECT', message: 'x' }],
            },
            { status: 400 },
          )
        }
        sessions.list = [thisDevice]
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/me/security')
    const table = await screen.findByRole('table', { name: 'Signed-in devices' })
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(3)
    })

    await user.click(screen.getByRole('button', { name: 'Change password' }))
    const dialog = await screen.findByRole('dialog', { name: 'Change password' })
    const current = within(dialog).getByLabelText('Current password')
    const next = within(dialog).getByLabelText('New password')
    await waitFor(() => {
      expect(next).toHaveAccessibleDescription(
        'At least 15 characters. A long phrase is easier to remember than a complex word.',
      )
    })
    await expectNoA11yViolations(dialog)

    // Submitted empty: both fields say what is missing, the first takes the focus; nothing is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }))
    expect(current).toHaveAccessibleDescription('Required.')
    expect(next).toHaveAccessibleDescription(expect.stringContaining('Required.'))
    expect(current).toHaveFocus()

    await user.type(current, 'the old one')
    await user.type(next, 'fourteen chars')
    // Too short is said in the browser (owner feedback 2026-12-19): nothing is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }))
    expect(await within(dialog).findByText('At least 15 characters.')).toBeInTheDocument()
    await expectFocused(next)

    await user.clear(current)
    await user.type(current, 'not the old one')
    await user.clear(next)
    await user.type(next, 'violet harbour lantern sixteen')
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }))
    await confirmItIsYou(user)
    expect(await within(dialog).findByText('The current password is not correct.')).toBeInTheDocument()

    await user.clear(current)
    await user.type(current, 'the old one')
    const readsBefore = reads
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Password changed. Other devices were signed out.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Change password' })).toBeNull()
    })
    // The server ended the other sessions: the list is read again and shows this device only (research Q8).
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(2)
    })
    expect(reads).toBeGreaterThan(readsBefore)
    expect(sent).toHaveLength(2)
  })

  it('asks for step-up before New recovery codes, then shows them with Copy all and Download', async () => {
    const user = userEvent.setup()
    let steppedUp = false
    backend({ list: [thisDevice] })
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${API_ORIGIN}/api/v1/me/recovery-codes`, () =>
        steppedUp
          ? HttpResponse.json({
              recoveryCodes: Array.from({ length: 10 }, (_, i) => `K7Q2M-${String(i).padStart(5, '0')}`),
            })
          : stepUpRequired(),
      ),
    )
    renderRoute('/me/security')
    await user.click(await screen.findByRole('button', { name: 'New recovery codes' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Make new codes' }))
    await confirmItIsYou(user)

    const dialog = await screen.findByRole('dialog', { name: 'Your new recovery codes' })
    expect(within(dialog).getByRole('list', { name: 'Recovery codes' }).children).toHaveLength(10)
    expect(within(dialog).getByRole('button', { name: 'Copy all' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Download as text' })).toBeInTheDocument()
    const done = within(dialog).getByRole('button', { name: 'Done' })
    expect(done).toBeDisabled()
    await user.click(within(dialog).getByRole('checkbox', { name: 'I have saved my recovery codes' }))
    await user.click(done)
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Your new recovery codes' })).toBeNull()
    })
    expect(JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])).not.toContain('K7Q2M')
  })

  describe('Set up a new authenticator', () => {
    const enrolment: MfaEnrolment = {
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUri: 'otpauth://totp/x',
      qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }

    function enrolmentBackend(state: { steppedUp: boolean; starts: number; confirms: number }) {
      server.use(
        http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
          state.steppedUp = true
          return new HttpResponse(null, { status: 204 })
        }),
        http.post(`${API_ORIGIN}/api/v1/auth/mfa/enrolment`, () => {
          if (!state.steppedUp) return stepUpRequired()
          state.starts++
          return HttpResponse.json<MfaEnrolment>(enrolment)
        }),
        http.post(`${API_ORIGIN}/api/v1/auth/mfa/enrolment/confirm`, () => {
          state.confirms++
          return HttpResponse.json<MfaEnrolmentConfirmed>({
            recoveryCodes: Array.from({ length: 10 }, (_, i) => `NEW00-${String(i).padStart(5, '0')}`),
            session: signedInSession(),
          })
        }),
      )
    }

    it('asks for step-up first; cancelled, nothing starts and nothing changes', async () => {
      const user = userEvent.setup()
      const state = { steppedUp: false, starts: 0, confirms: 0 }
      backend({ list: [thisDevice] })
      enrolmentBackend(state)
      renderRoute('/me/security')
      await user.click(await screen.findByRole('button', { name: 'Set up a new authenticator' }))
      const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
      await user.click(within(stepUp).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      expect(state.starts).toBe(0)
      expect(screen.queryByText('That did not work. Try again.')).toBeNull()
      expect(screen.getByText(/^On: you confirm each sign-in/)).toBeInTheDocument()
    })

    it('after step-up: the QR code and key with the warning; closed before the code, nothing is confirmed', async () => {
      const user = userEvent.setup()
      const state = { steppedUp: false, starts: 0, confirms: 0 }
      backend({ list: [thisDevice] })
      enrolmentBackend(state)
      renderRoute('/me/security')
      await user.click(await screen.findByRole('button', { name: 'Set up a new authenticator' }))
      await confirmItIsYou(user)

      const dialog = await screen.findByRole('dialog', { name: 'Set up a new authenticator' })
      expect(dialog).toHaveAccessibleDescription(/Your current app and recovery codes keep working until then/)
      expect(within(dialog).getByRole('img', { name: 'QR code for your authenticator app' })).toBeInTheDocument()
      expect(within(dialog).getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()
      // No second heading inside the dialog: the dialog's title is the step's.
      expect(within(dialog).queryByRole('heading', { level: 1 })).toBeNull()
      await expectNoA11yViolations(dialog)

      await user.keyboard('{Escape}')
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Set up a new authenticator' })).toBeNull()
      })
      expect(state.confirms).toBe(0)
      expect(state.starts).toBe(1)
    })

    it('finished: the new codes show with Copy all and Download, then Done closes it', async () => {
      const user = userEvent.setup()
      const state = { steppedUp: false, starts: 0, confirms: 0 }
      backend({ list: [thisDevice] })
      enrolmentBackend(state)
      renderRoute('/me/security')
      await user.click(await screen.findByRole('button', { name: 'Set up a new authenticator' }))
      await confirmItIsYou(user)
      const dialog = await screen.findByRole('dialog', { name: 'Set up a new authenticator' })
      await user.type(within(dialog).getByLabelText('Code from the app'), '123456')
      await user.click(within(dialog).getByRole('button', { name: 'Turn on two-step sign-in' }))

      const codes = await screen.findByRole('dialog', { name: 'Save your new recovery codes' })
      expect(codes).toHaveAccessibleDescription(/Your old authenticator and recovery codes no longer work/)
      expect(within(codes).getByRole('list', { name: 'Recovery codes' }).children).toHaveLength(10)
      expect(within(codes).getByRole('button', { name: 'Copy all' })).toBeInTheDocument()
      expect(within(codes).getByRole('button', { name: 'Download as text' })).toBeInTheDocument()
      await user.click(within(codes).getByRole('checkbox', { name: 'I have saved my recovery codes' }))
      await user.click(within(codes).getByRole('button', { name: 'Done' }))
      expect(await screen.findByText('New authenticator set up.')).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      expect(state.confirms).toBe(1)
    })
  })
})

describe('lastActiveWhen', () => {
  const intl = createIntl({ locale: 'en-GB', timeZone: 'UTC' })
  const now = new Date('2026-12-06T10:00:00Z')

  it.each([
    ['2026-12-06T09:59:00Z', 'Now'],
    ['2026-12-06T09:55:00Z', '5 minutes ago'],
    ['2026-12-06T07:00:00Z', '3 hours ago'],
    ['2026-12-05T21:40:00Z', 'Yesterday, 21:40'],
    ['2026-11-16T14:20:00Z', '16 Nov, 14:20'],
  ])('%s is "%s"', (iso, expected) => {
    expect(lastActiveWhen(intl, iso, now)).toBe(expected)
  })
})
