import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { anonymousSession, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { initialsOf } from './account-menu'

/** The account menu (redesign E03 T4, design §5): the person's pages, Language, Theme and Sign out. */
describe('account menu', () => {
  it('shows the avatar, name and email, and holds the pages, Language, Theme and Sign out', async () => {
    const user = userEvent.setup()
    server.use(sessionHandler(signedInSession()))
    const { container } = renderRoute('/')

    const trigger = await screen.findByRole('button', { name: 'Account menu, Nadia Karim' }, { timeout: 10_000 })
    expect(trigger).toHaveTextContent('NK')
    expect(trigger).toHaveTextContent('nadia@bank.example')
    // Axe before opening: in jsdom it reports Base UI's focus guards beside an open menu (ui/dropdown-menu.test);
    // e2e/smoke/shell/account-menu.spec runs axe with the menu open in the browser.
    await expectNoA11yViolations(container)
    await user.click(trigger)

    const menu = await screen.findByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['My security', 'My committees', 'My meetings', 'Notification settings', 'LanguageEnglish', 'Sign out'])
    const theme = within(menu).getByRole('group', { name: 'Theme' })
    expect(
      within(theme)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual(['System', 'Light', 'Dark'])
    expect(within(theme).getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true')
  })

  it('has no separate language or theme menu in the top bar for a signed-in person', async () => {
    server.use(sessionHandler(signedInSession()))
    renderRoute('/')
    await screen.findByRole('button', { name: 'Account menu, Nadia Karim' }, { timeout: 5000 })
    const bar = screen.getByRole('banner')
    expect(within(bar).queryByRole('button', { name: /Change language/ })).not.toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: /Change theme/ })).not.toBeInTheDocument()
  })

  it('keeps the language and theme menus in the top bar for anonymous visitors', async () => {
    renderRoute('/patterns')
    const bar = await screen.findByRole('banner')
    expect(await within(bar).findByRole('button', { name: /Change language/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /Change theme/ })).toBeInTheDocument()
    expect(within(bar).getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('changes the language from its submenu and the theme from its choices', async () => {
    const user = userEvent.setup()
    server.use(sessionHandler(signedInSession()))
    renderRoute('/')

    await user.click(await screen.findByRole('button', { name: 'Account menu, Nadia Karim' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('memo.theme')).toBe('dark')

    await user.click(await screen.findByRole('button', { name: 'Account menu, Nadia Karim' }))
    // By keyboard: Enter on Language opens its submenu, Enter on a language chooses it.
    const language = await screen.findByRole('menuitem', { name: /^Language/ })
    language.focus()
    await user.keyboard('{Enter}')
    const arabic = await screen.findByRole('menuitemradio', { name: 'العربية' })
    arabic.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    })
    expect(await screen.findByRole('button', { name: 'قائمة الحساب، Nadia Karim' })).toBeInTheDocument()
  })

  it('signs out, forgets what it had read and goes to sign-in', async () => {
    const user = userEvent.setup()
    let signedOut = false
    server.use(
      http.get(`${API_ORIGIN}/api/v1/auth/session`, () =>
        HttpResponse.json(signedOut ? anonymousSession : signedInSession()),
      ),
      http.post(`${API_ORIGIN}/api/v1/auth/logout`, () => {
        signedOut = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { router } = renderRoute('/')

    await user.click(await screen.findByRole('button', { name: 'Account menu, Nadia Karim' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
    expect(signedOut).toBe(true)
  })
})

describe('initialsOf', () => {
  it('takes the first letters of the first and last words', () => {
    expect(initialsOf('Farhana Rahman')).toBe('FR')
    expect(initialsOf('  Nadia  binte  Karim ')).toBe('NK')
    expect(initialsOf('Admin')).toBe('A')
    expect(initialsOf('سارة أحمد')).toBe('سأ')
    expect(initialsOf('')).toBe('')
  })
})
