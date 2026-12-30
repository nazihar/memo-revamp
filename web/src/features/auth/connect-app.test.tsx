// Connecting a phone app (phase 6 E01, ADR-0089): what the page accepts, shows, sends and opens.
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AllowAppConnectionRequest, AppServer, Me } from '@/api/generated/types.gen'
import { API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { connectionOf, firstName } from './connect-app'
import { openApp } from './open-app'

vi.mock('./open-app', () => ({ openApp: vi.fn() }))

const app: AppServer = {
  product: 'memo',
  organisation: 'Demo Bank',
  clientId: 'memo-app',
  redirectUri: 'com.memo.app:/connected',
  authorizationPath: '/connect-app',
  tokenPath: '/api/v1/app/oauth/token',
}
const request = {
  response_type: 'code',
  client_id: app.clientId,
  redirect_uri: app.redirectUri,
  code_challenge: 'c'.repeat(43),
  code_challenge_method: 'S256',
  state: 's'.repeat(22),
  dpop_jkt: 'k'.repeat(43),
  device_name: 'iPhone',
  platform: 'IOS',
}
const address = (change: Partial<typeof request> = {}) =>
  `/connect-app?${new URLSearchParams({ ...request, ...change }).toString()}`

describe('Connect this phone?', () => {
  let sent: AllowAppConnectionRequest[]
  beforeEach(() => {
    vi.mocked(openApp).mockClear()
    sent = []
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API_ORIGIN}/api/v1/me`, () =>
        HttpResponse.json<Me>({
          id: '01900000-0000-7000-8000-0000000000aa',
          displayName: 'Dr. Farhana Rahman',
          email: 'farhana@bank.example',
          mfaEnrolled: true,
          tenantAdmin: false,
        }),
      ),
      http.get(`${API_ORIGIN}/api/v1/app/server`, () => HttpResponse.json(app)),
      http.post(`${API_ORIGIN}/api/v1/app/connections`, async ({ request: r }) => {
        sent.push((await r.json()) as AllowAppConnectionRequest)
        return HttpResponse.json({ redirectTo: `${app.redirectUri}?code=abc&state=${request.state}` })
      }),
    )
  })

  it('names the phone after the person, sends the request and opens the app', async () => {
    const user = userEvent.setup()
    const { container } = renderRoute(address())
    expect(await screen.findByRole('heading', { level: 1, name: 'Connect this phone?' })).toBeInTheDocument()
    expect(screen.getByText('Farhana’s iPhone')).toBeInTheDocument()
    expect(screen.getByText(/farhana@bank\.example/)).toBeInTheDocument()
    expect(sent).toEqual([])
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Connect' }))
    const open = await screen.findByRole('button', { name: 'Open the app' })
    const back = `${app.redirectUri}?code=abc&state=${request.state}`
    expect(vi.mocked(openApp).mock.calls[0]?.[0]).toBe(back)
    expect(sent).toEqual([
      {
        clientId: app.clientId,
        redirectUri: app.redirectUri,
        codeChallenge: request.code_challenge,
        keyThumbprint: request.dpop_jkt,
        state: request.state,
        deviceName: 'Farhana’s iPhone',
        platform: 'IOS',
      },
    ])
    // The browser may hold the first one back.
    await user.click(open)
    expect(openApp).toHaveBeenCalledTimes(2)
  })

  it('keeps the name Android gives, and says tablet for one', async () => {
    renderRoute(address({ device_name: 'Galaxy Tab', platform: 'ANDROID' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Connect this tablet?' })).toBeInTheDocument()
    expect(screen.getByText('Galaxy Tab')).toBeInTheDocument()
  })

  it('Cancel tells the app no, and sends nothing', async () => {
    const user = userEvent.setup()
    renderRoute(address())
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(openApp).toHaveBeenCalledWith(`${app.redirectUri}?error=access_denied&state=${request.state}`)
    expect(sent).toEqual([])
  })

  it('refuses a request that is not one of our apps’, with nothing to press', async () => {
    renderRoute(address({ redirect_uri: 'https://evil.example/' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'This phone could not be connected' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument()
    expect(openApp).not.toHaveBeenCalled()
  })

  it('says so when it did not work, and can be tried again', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/app/connections`, () => HttpResponse.json({ status: 500 }, { status: 500 })),
    )
    renderRoute(address())
    await user.click(await screen.findByRole('button', { name: 'Connect' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That did not work. Try again.')
    expect(openApp).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled()
  })

  it('a signed-out person signs in first, and the request waits in the address', async () => {
    server.use(sessionHandler({ state: 'ANONYMOUS', organisation: 'Demo Bank' }))
    const { router } = renderRoute(address())
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
    const next = (router.state.location.search as { next?: string }).next ?? ''
    expect(new URL(next, 'https://x.example').pathname).toBe('/connect-app')
    expect(new URL(next, 'https://x.example').searchParams.get('code_challenge')).toBe(request.code_challenge)
  })
})

describe('the request in the address', () => {
  it('is only what our apps send', () => {
    expect(connectionOf(request, app)?.state).toBe(request.state)
    for (const change of [
      { response_type: 'token' },
      { client_id: 'other' },
      { redirect_uri: 'javascript:alert(1)' },
      { code_challenge: 'short' },
      { code_challenge_method: 'plain' },
      { state: 'short' },
      { dpop_jkt: '' },
      { device_name: ' ' },
      { device_name: 'x'.repeat(61) },
      { platform: 'WEB' },
    ]) {
      expect(connectionOf({ ...request, ...change }, app), JSON.stringify(change)).toBeUndefined()
    }
  })

  it('takes the first name, not a title', () => {
    expect(firstName('Farhana Rahman')).toBe('Farhana')
    expect(firstName('Dr. Rafiq Ahmed')).toBe('Rafiq')
    expect(firstName(' ')).toBeUndefined()
  })
})
