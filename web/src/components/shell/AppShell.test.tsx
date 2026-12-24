import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { currentEntry, navigation } from '@/app/navigation'
import { SIDEBAR_STORAGE_KEY } from '@/components/ui/sidebar'
import { accessHandler, brandingHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { media } from '@/test/setup'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

describe('AppShell', () => {
  it('has banner, navigation and main landmarks and is axe-clean', async () => {
    const { container } = renderRoute('/patterns')
    expect(await screen.findByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    await screen.findByRole('heading', { level: 1, name: 'Patterns' })
    await expectNoA11yViolations(container)
  })

  it('shows the organisation from the session and its logo, with the product under it', async () => {
    server.use(brandingHandler({ logoVersion: 'v3' }))
    const { container } = renderRoute('/patterns')
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' })
    expect(await within(nav).findByText('Bank of Example')).toBeInTheDocument()
    expect(within(nav).getByText('Memo & Meetings')).toBeInTheDocument()
    await waitFor(() => {
      expect(container.querySelector('img[src="/api/v1/branding/logo?v=v3"]')).not.toBeNull()
    })
  })

  it('collapses the sidebar to icons, keeps every name, and remembers the choice', async () => {
    const user = userEvent.setup()
    const first = renderRoute('/patterns')
    const toggle = await screen.findByRole('button', { name: 'Toggle navigation' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAttribute('aria-controls', 'app-sidebar')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(nav).toHaveAttribute('data-collapsible', 'icon')
    expect(within(nav).getByRole('link', { name: 'Patterns' })).toBeInTheDocument()
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('collapsed')
    first.unmount()

    renderRoute('/patterns')
    const again = await screen.findByRole('button', { name: 'Toggle navigation' })
    expect(again).toHaveAttribute('aria-expanded', 'false')
    await user.click(again)
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBeNull()
  })

  it('below 860 px the menu button opens the navigation in a sheet, and a link closes it', async () => {
    media.narrow = true
    const user = userEvent.setup()
    renderRoute('/patterns')
    const open = await screen.findByRole('button', { name: 'Open navigation' })
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument()
    await user.click(open)
    const sheet = await screen.findByRole('dialog', { name: 'Main navigation' })
    expect(sheet).toBeVisible()
    await user.click(within(sheet).getByRole('link', { name: 'Patterns' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Main navigation' })).not.toBeInTheDocument()
    })
  })

  it('the drawer closes with its Close button and Escape, and focus returns to the menu button', async () => {
    media.narrow = true
    const user = userEvent.setup()
    renderRoute('/patterns')
    const open = await screen.findByRole('button', { name: 'Open navigation' })
    await user.click(open)
    const sheet = await screen.findByRole('dialog', { name: 'Main navigation' })
    await user.click(within(sheet).getByRole('button', { name: 'Close navigation' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Main navigation' })).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(open).toHaveFocus()
    })
    await user.click(open)
    await screen.findByRole('dialog', { name: 'Main navigation' })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Main navigation' })).not.toBeInTheDocument()
    })
  })

  it('marks the current page in the navigation, has no breadcrumb, and titles the tab', async () => {
    renderRoute('/patterns')
    await screen.findByRole('banner')
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(within(nav).getByRole('link', { name: 'Patterns' })).toHaveAttribute('aria-current', 'page')
    expect(
      within(nav)
        .getAllByRole('link')
        .filter((l) => l.getAttribute('aria-current') === 'page'),
    ).toHaveLength(1)
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(document.title).toBe('Patterns · Memo & Meetings')
    })
  })

  it('one entry is current on a deeper page, and its route gives the way back', async () => {
    server.use(sessionHandler(signedInSession(true)), accessHandler(['identity.users.manage', 'audit.read']))
    renderRoute('/admin/users/01900000-0000-7000-8000-0000000000bb')
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' })
    const users = await within(nav).findByRole('link', { name: 'People and access' })
    expect(users).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
    const back = await screen.findByRole('link', { name: 'Back to Users' })
    expect(back).toHaveAttribute('href', '/admin/users')
  })

  it('skip link is the first tab stop and targets main', async () => {
    renderRoute('/patterns')
    await screen.findByRole('banner')
    await userEvent.tab()
    const skip = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skip).toHaveFocus()
    expect(skip).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
  })

  it('switching to Arabic sets lang and dir on <html>, translates the shell and persists the choice', async () => {
    const user = userEvent.setup()
    renderRoute('/patterns')
    await user.click(await screen.findByRole('button', { name: /Change language/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'العربية' }))

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    })
    expect(document.documentElement).toHaveAttribute('lang', 'ar')
    expect(await screen.findByRole('navigation', { name: 'التنقل الرئيسي' })).toBeInTheDocument()
    expect(localStorage.getItem('memo.locale')).toBe('ar')
  })

  it('restores a saved locale on start', async () => {
    localStorage.setItem('memo.locale', 'ar')
    renderRoute('/patterns')
    expect(await screen.findByRole('heading', { level: 1, name: 'الأنماط' })).toBeInTheDocument()
  })

  it('theme menu applies dark mode and persists it', async () => {
    const user = userEvent.setup()
    renderRoute('/patterns')
    await user.click(await screen.findByRole('button', { name: /Change theme/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('memo.theme')).toBe('dark')
  })

  it('system theme follows the operating system preference', async () => {
    media.prefersDark = true
    renderRoute('/patterns')
    await screen.findByRole('banner')
    expect(document.documentElement).toHaveClass('dark')
  })

  it('stores nothing but preference keys in Web Storage', async () => {
    const user = userEvent.setup()
    renderRoute('/patterns')
    await user.click(await screen.findByRole('button', { name: 'Toggle navigation' }))
    await user.click(await screen.findByRole('button', { name: /Change theme/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Light' }))
    const allowed = ['memo.theme', 'memo.locale', SIDEBAR_STORAGE_KEY, 'memo.readingPane', 'memo.nextTask']
    expect(Object.keys(localStorage).filter((k) => !allowed.includes(k))).toEqual([])
    expect(sessionStorage.length).toBe(0)
  })
})

describe('currentEntry', () => {
  const visible = navigation.filter((i) => i.enabled)
  it('takes the longest matching address, so the overview is not current on every admin page', () => {
    expect(currentEntry(visible, '/admin/memo-types/01900000')?.id).toBe('memoTypes')
    expect(currentEntry(visible, '/admin')?.id).toBe('admin')
    expect(currentEntry(visible, '/admin/workflow/doa')?.id).toBe('doa')
    expect(currentEntry(visible, '/inbox/')?.id).toBe('inbox')
  })
  it('marks Home only on itself and nothing on an unknown address', () => {
    expect(currentEntry(visible, '/')?.id).toBe('home')
    expect(currentEntry(visible, '/memos/123')).toBeUndefined()
    expect(currentEntry(visible, '/inboxes')).toBeUndefined()
  })
})
