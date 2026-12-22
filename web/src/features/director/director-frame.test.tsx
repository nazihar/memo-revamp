import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import type { DirectorMode, DirectorModeRequest } from '@/api/generated/types.gen'
import { PREFERENCE_KEYS } from '@/lib/preferences'
import { accessHandler, API_ORIGIN, directorModeHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

/** A director who sits only on committees: on by default (E08 design §1.2). */
const byDefault: DirectorMode = { choice: 'AUTO', on: true, available: true, byDefault: true }
/** A secretary or an executive with a seat: may choose it, off by default. */
const offered: DirectorMode = { choice: 'AUTO', on: false, available: true, byDefault: false }

/** The mode as the server keeps it: GET answers it, PUT changes it (and counts the writes). */
function modeServer(start: DirectorMode) {
  const state = { mode: start, puts: [] as DirectorModeRequest['choice'][] }
  server.use(
    sessionHandler(signedInSession()),
    http.get(`${API_ORIGIN}/api/v1/me/director-mode`, () => HttpResponse.json<DirectorMode>(state.mode)),
    http.put(`${API_ORIGIN}/api/v1/me/director-mode`, async ({ request }) => {
      const { choice } = (await request.json()) as DirectorModeRequest
      state.puts.push(choice)
      state.mode = { ...state.mode, choice, on: choice === 'ON' || (choice === 'AUTO' && state.mode.byDefault) }
      return HttpResponse.json<DirectorMode>(state.mode)
    }),
  )
  return state
}

const places = () => screen.getByRole('navigation', { name: 'Places' })

afterEach(() => {
  media.phone = false
  document.documentElement.removeAttribute('data-mode')
})

describe('the director frame (E08 T3)', () => {
  it('shows Home in the director frame for a director, with no full frame first, and the intro card once', async () => {
    modeServer(byDefault)
    const user = userEvent.setup()
    const { container } = renderRoute('/')
    const nav = await screen.findByRole('navigation', { name: 'Places' })
    // The full frame was never drawn: no sidebar, no account menu.
    expect(screen.queryByRole('button', { name: /Account menu/ })).toBeNull()
    expect(document.documentElement.dataset.mode).toBe('director')
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['Board books', 'Votes and signatures', 'My actions', 'My account']) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications')
    expect(screen.getByRole('button', { name: 'Use the full app' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    const intro = await screen.findByRole('region', { name: 'Director mode' })
    await expectNoA11yViolations(container)
    await user.click(within(intro).getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('region', { name: 'Director mode' })).toBeNull()
    expect(localStorage.getItem(PREFERENCE_KEYS.directorIntro)).toBe('seen')
  })

  it('does not show the intro card to someone who chose director mode', async () => {
    modeServer({ ...byDefault, choice: 'ON' })
    renderRoute('/')
    await screen.findByRole('navigation', { name: 'Places' })
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('region', { name: 'Director mode' })).toBeNull()
  })

  it('shows a page that does not opt in in the full frame with the band, and Back to director mode goes Home', async () => {
    modeServer(byDefault)
    server.use(accessHandler(['memo.dashboard.read']))
    const user = userEvent.setup()
    const { router } = renderRoute('/me/security')
    const band = await screen.findByRole('region', { name: 'This page is part of the full app.' })
    expect(document.documentElement.dataset.mode).toBeUndefined()
    expect(screen.queryByRole('navigation', { name: 'Places' })).toBeNull()
    await user.click(within(band).getByRole('button', { name: 'Back to director mode' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    await screen.findByRole('navigation', { name: 'Places' })
  })

  it('switches to the full app and back without a reload', async () => {
    const state = modeServer(byDefault)
    const user = userEvent.setup()
    renderRoute('/')
    await screen.findByRole('navigation', { name: 'Places' })
    await user.click(screen.getByRole('button', { name: 'Use the full app' }))
    const account = await screen.findByRole('button', { name: /Account menu/ })
    expect(screen.queryByRole('navigation', { name: 'Places' })).toBeNull()
    expect(document.documentElement.dataset.mode).toBeUndefined()
    expect(state.puts).toEqual(['OFF'])
    // The focus goes to the new frame's page heading, not the body (review S4).
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    })
    // No band: director mode is off now.
    expect(screen.queryByRole('region', { name: 'This page is part of the full app.' })).toBeNull()
    await user.click(account)
    await user.click(await screen.findByRole('menuitem', { name: 'Use director mode' }))
    await waitFor(() => {
      expect(places()).toBeInTheDocument()
    })
    expect(state.puts).toEqual(['OFF', 'ON'])
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    })
  })

  it('reads the mode again after a refused switch, and stops offering it (review N2)', async () => {
    const state = modeServer(offered)
    server.use(
      http.put(`${API_ORIGIN}/api/v1/me/director-mode`, () => {
        // The last seat ended since the mode was read.
        state.mode = { choice: 'AUTO', on: false, available: false, byDefault: false }
        return HttpResponse.json(
          { status: 422, title: 'Refused', errors: [{ field: 'choice', code: 'NOT_AVAILABLE' }] },
          { status: 422 },
        )
      }),
    )
    const user = userEvent.setup()
    renderRoute('/')
    await user.click(await screen.findByRole('button', { name: /Account menu/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Use director mode' }))
    expect(await screen.findByText('Your choice could not be saved. Try again.')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /Account menu/ }))
    await screen.findByRole('menuitem', { name: 'My security' })
    expect(screen.queryByRole('menuitem', { name: 'Use director mode' })).toBeNull()
  })

  it('offers Use director mode only to someone it is available to', async () => {
    server.use(sessionHandler(signedInSession()), directorModeHandler())
    const user = userEvent.setup()
    renderRoute('/')
    await user.click(await screen.findByRole('button', { name: /Account menu/ }))
    await screen.findByRole('menuitem', { name: 'My security' })
    expect(screen.queryByRole('menuitem', { name: 'Use director mode' })).toBeNull()
  })

  it('offers it to a person with a seat who is not in it by default', async () => {
    modeServer(offered)
    const user = userEvent.setup()
    renderRoute('/')
    await user.click(await screen.findByRole('button', { name: /Account menu/ }))
    expect(await screen.findByRole('menuitem', { name: 'Use director mode' })).toBeInTheDocument()
  })

  it('puts the places in a bottom bar on phones and ends the page with Use the full app', async () => {
    media.phone = true
    modeServer({ ...byDefault, choice: 'ON' })
    const { container } = renderRoute('/')
    const nav = await screen.findByRole('navigation', { name: 'Places' })
    expect(within(nav).getAllByRole('link')).toHaveLength(5)
    const main = screen.getByRole('main')
    expect(within(main).getByRole('button', { name: 'Use the full app' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('renders in Arabic, right to left', async () => {
    modeServer({ ...byDefault, choice: 'ON' })
    const { container } = renderRoute('/', { locale: 'ar' })
    await screen.findByRole('navigation', { name: 'الأقسام' })
    await expectNoA11yViolations(container)
  })
})
