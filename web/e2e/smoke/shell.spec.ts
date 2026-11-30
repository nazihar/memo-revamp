import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks add their parts of the frame here.
 */
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' })

async function width(page: Page, name: string): Promise<number> {
  const box = await page.getByRole('navigation', { name }).boundingBox()
  return Math.round(box?.width ?? 0)
}

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the sidebar collapses to 56 px with every name kept, and stays so after a reload', async ({ app, page }) => {
    await app.visit('/patterns')
    const header = page.getByRole('banner')
    expect(Math.round((await header.boundingBox())?.height ?? 0)).toBe(48)
    expect(await width(page, 'Main navigation')).toBe(240)
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0)
    await expect(page).toHaveTitle('Patterns · Memo & Meetings')

    const toggle = page.getByRole('button', { name: 'Toggle navigation' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect.poll(() => width(page, 'Main navigation')).toBe(56)
    await expect(nav(page).getByRole('link', { name: 'Status' })).toBeVisible()
    await app.checkA11y()

    // The collapsed sidebar's tooltip repeats the entry's name.
    await nav(page).getByRole('link', { name: 'Status' }).hover()
    await expect(page.getByText('Status', { exact: true }).last()).toBeVisible()

    await page.reload()
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('button', { name: 'Toggle navigation' })).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
    await expect.poll(() => width(page, 'Main navigation')).toBe(240)
  })

  test('one entry is the current page, in light, dark and Arabic', async ({ app, page }) => {
    await app.visit('/patterns')
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1)
    await expect(nav(page).getByRole('link', { name: 'Patterns' })).toHaveAttribute('aria-current', 'page')

    await page.getByRole('button', { name: /Change theme/ }).click()
    await page.getByRole('menuitemradio', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await app.checkA11y()

    await page.getByRole('button', { name: /Change language/ }).click()
    await page.getByRole('menuitemradio', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    const sidebar = page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    const box = await sidebar.boundingBox()
    // Right to left: the sidebar is on the right.
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(1280)
    await app.checkA11y()
  })
})

for (const viewport of [
  { width: 800, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${String(viewport.width)} px`, () => {
    test.use({ viewport })

    test('the navigation is a drawer from the start side; a link and Escape close it', async ({ app, page }) => {
      await app.visit('/patterns')
      await expect(nav(page)).toHaveCount(0)
      const open = page.getByRole('button', { name: 'Open navigation' })
      await open.click()
      const sheet = page.getByRole('dialog', { name: 'Main navigation' })
      await expect(sheet).toBeVisible()
      // From the start side: once it has slid in, its left edge is the window's.
      await expect.poll(async () => Math.round((await sheet.boundingBox())?.x ?? -1)).toBe(0)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await expect(open).toBeFocused()

      await open.click()
      await sheet.getByRole('link', { name: 'Status' }).click()
      await expect(sheet).toBeHidden()
      await expect(page).toHaveURL(/\/status$/)
    })
  })
}

/**
 * Connection lost and signed out (redesign E03 T6, design §7). The offline bar runs on the gallery without a backend;
 * the signed-out notice needs a real session that ends, so it runs against the stack as `user@`.
 */
test.describe('connection lost', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the offline bar shows while the browser is offline and goes when it is back', async ({
    app,
    page,
    context,
  }) => {
    await app.visit('/patterns')
    const bar = page.getByRole('status').filter({ hasText: 'You are offline.' })
    await expect(bar).toHaveCount(0)
    await context.setOffline(true)
    await expect(bar).toBeVisible()
    await expect(bar).toContainText('this page checks again by itself.')
    await app.checkA11y()
    await context.setOffline(false)
    await expect(bar).toHaveCount(0)
  })
})

test.describe('signed out mid-task', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('a session that ended says so once over the page, and sign-in comes back to it', async ({
    app,
    page,
    context,
  }) => {
    await app.visit('/me/notifications')
    await expect(page.getByRole('heading', { level: 1, name: 'Notification settings' })).toBeVisible()
    // The session ends elsewhere: the browser still sends a session cookie, but no session stands behind it (any value
    // gets the same answer, so this is the test's own made-up one; the role's stored session stays valid).
    const session = (await context.cookies()).find((c) => c.name === 'MEMO_SESSION')
    expect(session, 'the signed-in session cookie').toBeTruthy()
    if (session)
      await context.addCookies([{ ...session, value: Buffer.from(`ended-${String(Date.now())}`).toString('base64') }])

    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Inbox' }).click()
    const dialog = page.getByRole('alertdialog', { name: 'You were signed out' })
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('alertdialog')).toHaveCount(1)
    await expect(dialog).toContainText('Your session ended. Sign in again to carry on; you come back to this page.')
    // The cover is opaque: the page behind is not left readable.
    await expect(page.locator('[data-slot="signed-out-cover"]')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await app.checkA11y()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: 'Sign in again' }).click()
    // Back to the page asked for (the Inbox), or the one it was on if the Inbox's first read already failed.
    await expect(page).toHaveURL(/\/login\?next=%2F(inbox|me%2Fnotifications)$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await expect(dialog).toHaveCount(0)
  })
})
