import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { PlatformSession } from '@/api/generated/types.gen'
import { isOffline, reportNetworkFailure, reportReachable } from '@/api/connection'
import { healthyResponse, API_ORIGIN, platformHealthResponse, platformSessionHandler, server } from '@/test/msw'
import { media } from '@/test/setup'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { HEALTH_CHECK_MS } from './OfflineBar'
import { clearSessionEnded, isSignInPath, signalSessionEnded, signInAgain, unauthorizedAction } from './signed-out'

const ended = { type: 'urn:memo:problem:session-ended', status: 401, reason: 'SESSION_ENDED' }

const operator: PlatformSession = {
  state: 'AUTHENTICATED',
  operator: { id: 'op-1', email: 'owner@memo.example', displayName: 'Owner' },
}

beforeEach(() => {
  clearSessionEnded()
  reportReachable()
})

describe('which 401 is which (NOTES 9)', () => {
  it('session-ended opens the notice; any other 401 goes to sign-in; step-up, wrong credentials and 403 stay put', () => {
    expect(unauthorizedAction(ended)).toBe('sessionEnded')
    expect(unauthorizedAction({ type: 'about:blank', status: 401 })).toBe('signIn')
    expect(unauthorizedAction({ type: 'urn:memo:problem:mfa-required', status: 401 })).toBe('signIn')
    expect(unauthorizedAction({ type: 'urn:memo:problem:step-up-required', status: 401 })).toBe('none')
    expect(unauthorizedAction({ type: 'urn:memo:problem:invalid-credentials', status: 401 })).toBe('none')
    expect(unauthorizedAction({ type: 'about:blank', status: 403 })).toBe('none')
    expect(unauthorizedAction(new TypeError('Failed to fetch'))).toBe('none')
  })

  it('comes back to the path and search, never the fragment, and only to one of the app’s own paths', () => {
    expect(signInAgain('/memos/42', '?tab=notes')).toEqual({ to: '/login', search: { next: '/memos/42?tab=notes' } })
    expect(signInAgain('/search', '')).toEqual({ to: '/login', search: { next: '/search' } })
    expect(signInAgain('//evil.example/x', '')).toEqual({ to: '/login', search: {} })
    expect(signInAgain('/platform/audit', '?action=x')).toEqual({ to: '/platform/login' })
  })

  it('ignores a session-ended answer that arrives on a sign-in step', () => {
    expect(isSignInPath('/login')).toBe(true)
    expect(isSignInPath('/login/enrol-mfa')).toBe(true)
    expect(isSignInPath('/platform/login')).toBe(true)
    expect(isSignInPath('/logins')).toBe(false)
    expect(isSignInPath('/platform')).toBe(false)
  })
})

describe('You were signed out', () => {
  it('shows once over an opaque cover however many requests fail, and Escape does not close it', async () => {
    const user = userEvent.setup()
    renderRoute('/patterns')
    await screen.findByRole('heading', { level: 1, name: 'Patterns' })

    act(() => {
      signalSessionEnded('/patterns')
      signalSessionEnded('/patterns')
      signalSessionEnded('/patterns')
    })

    const dialog = await screen.findByRole('alertdialog', { name: 'You were signed out' })
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
    expect(dialog).toHaveTextContent('Your session ended. Sign in again to carry on; you come back to this page.')
    expect(within(dialog).getAllByRole('button')).toHaveLength(1)
    const signIn = within(dialog).getByRole('button', { name: 'Sign in again' })
    await waitFor(() => {
      expect(signIn).toHaveFocus()
    })
    const cover = document.querySelector('[data-slot="signed-out-cover"]')
    expect(cover).toHaveClass('fixed', 'inset-0', 'bg-background')
    expect(cover).toHaveAttribute('aria-hidden', 'true')
    // A page's own live region makes Base UI hide the frame around it part by part: check the notice itself.
    await expectNoA11yViolations(dialog)

    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog', { name: 'You were signed out' })).toBeInTheDocument()
  })

  it('"Sign in again" goes to sign-in with the page to come back to, and the notice is gone', async () => {
    const user = userEvent.setup()
    const { router } = renderRoute('/patterns')
    await screen.findByRole('heading', { level: 1, name: 'Patterns' })
    act(() => {
      signalSessionEnded('/patterns')
    })

    await user.click(await screen.findByRole('button', { name: 'Sign in again' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
    expect(router.state.location.search).toEqual({ next: '/patterns' })
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    // A late answer for the ended session, arriving on the sign-in page, does not bring it back.
    act(() => {
      signalSessionEnded(router.state.location.pathname)
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('on a phone it is a bottom sheet with the one button', async () => {
    media.phone = true
    renderRoute('/patterns')
    await screen.findByRole('heading', { level: 1, name: 'Patterns' })
    act(() => {
      signalSessionEnded('/patterns')
    })
    const dialog = await screen.findByRole('alertdialog', { name: 'You were signed out' })
    expect(within(dialog).getAllByRole('button')).toEqual([
      within(dialog).getByRole('button', { name: 'Sign in again' }),
    ])
  })

  it('on the operator console it leads to the console’s sign-in', async () => {
    const user = userEvent.setup()
    server.use(
      platformSessionHandler(operator),
      http.get(`${API_ORIGIN}/api/v1/platform/audit`, () => HttpResponse.json({ items: [] })),
    )
    const { router } = renderRoute('/platform/audit')
    await screen.findByRole('heading', { level: 1, name: 'Platform audit' })
    act(() => {
      signalSessionEnded('/platform/audit')
    })
    // The session has ended on the server, so the sign-in page, which reads it again, stays there. (With the operator
    // still signed in it sent them on to /platform, and the check could miss the moment on /platform/login: CI on #291.)
    server.use(platformSessionHandler({ state: 'ANONYMOUS' }))

    await user.click(await screen.findByRole('button', { name: 'Sign in again' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/platform/login')
    })
  })
})

describe('the offline bar', () => {
  let online: MockInstance<() => boolean>

  beforeEach(() => {
    // Spies are restored after every test (vite.config.ts restoreMocks).
    online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows while the browser is offline and goes when it is back', async () => {
    online.mockReturnValue(true)
    const { container } = renderRoute('/patterns')
    await screen.findByRole('heading', { level: 1, name: 'Patterns' })
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument()

    online.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    const bar = (await within(screen.getByRole('main')).findByText('You are offline.')).closest('[role="status"]')
    expect(bar).toHaveTextContent(
      /You can keep reading\. Nothing you send is saved until the connection is back; this page checks again by itself\./,
    )
    expect(bar).toHaveAttribute('data-slot', 'offline-notice')
    await expectNoA11yViolations(container)

    online.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument()
    })
  })

  it('shows when a request gets no answer, checks the health every 15 s, then goes and the failed reads run again', async () => {
    online.mockReturnValue(true)
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let healthChecks = 0
    let sessionReads = 0
    let up = false
    // On the operator console's Status page, whose own read of the status per service fails while the network is down.
    server.use(
      http.get(`${API_ORIGIN}/api/v1/health`, () => {
        healthChecks += 1
        return up ? HttpResponse.json(healthyResponse) : HttpResponse.error()
      }),
      http.get(`${API_ORIGIN}/api/v1/platform/health`, () =>
        up ? HttpResponse.json(platformHealthResponse) : HttpResponse.error(),
      ),
      http.get(`${API_ORIGIN}/api/v1/platform/auth/session`, () => {
        sessionReads += 1
        return HttpResponse.json<PlatformSession>(operator)
      }),
    )
    renderRoute('/platform/status')
    expect(await screen.findByText('You are offline.')).toBeInTheDocument() // the page's own status read failed
    expect(isOffline()).toBe(true)
    const before = healthChecks

    act(() => {
      vi.advanceTimersByTime(HEALTH_CHECK_MS - 1)
    })
    expect(healthChecks).toBe(before)
    act(() => {
      vi.advanceTimersByTime(1)
    })
    await waitFor(() => {
      expect(healthChecks).toBeGreaterThan(before)
    })
    expect(screen.getByText('You are offline.')).toBeInTheDocument()

    up = true
    const reads = sessionReads
    act(() => {
      vi.advanceTimersByTime(HEALTH_CHECK_MS)
    })
    await waitFor(() => {
      expect(screen.queryByText('You are offline.')).not.toBeInTheDocument()
    })
    // The Status page's failed read runs again; the session, read fine meanwhile, is not asked again.
    expect(await screen.findByRole('status', { name: 'Overall' })).toBeInTheDocument()
    expect(sessionReads).toBe(reads)
  })

  it('only the health check’s answer ends a failure', () => {
    reportNetworkFailure()
    expect(isOffline()).toBe(true)
    reportReachable()
    expect(isOffline()).toBe(false)
  })
})
