import { expect, test } from '../../fixtures'
import { nav } from '../../shell'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks each have a spec file of their own in this folder.
 */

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
