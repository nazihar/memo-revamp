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
 * Page states (redesign E03 T5, design §6): an unknown address and a page whose menu entry is not the viewer's, both
 * inside the frame. Signed in as the demo user, who holds no administration permission.
 */
test.describe('page states', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('an unknown address says so inside the frame, with Go to Home', async ({ app, page }) => {
    await app.visit('/no-such-page')
    await expect(page.getByRole('heading', { level: 1, name: 'This page does not exist.' })).toBeVisible()
    await expect(nav(page)).toBeVisible()
    await page.getByRole('main').getByRole('link', { name: 'Go to Home' }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('a page the menu does not show the viewer says so, and its list is never requested', async ({ app, page }) => {
    const asked: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/v1/admin/users')) asked.push(request.url())
    })
    await app.visit('/admin/users')
    await expect(page.getByRole('heading', { level: 1, name: 'You do not have access to this page.' })).toBeVisible()
    await expect(nav(page)).toBeVisible()
    await expect(page.getByRole('main').getByRole('link', { name: 'Go to Home' })).toBeVisible()
    expect(asked).toEqual([])
  })
})
