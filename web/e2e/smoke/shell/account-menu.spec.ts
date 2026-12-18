import { expect, test } from '../../fixtures'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks each have a spec file of their own in this folder.
 */

/**
 * The account menu (redesign E03 T4, design §5): the avatar with the name and email from 1024 px, the person's pages,
 * Language as a submenu and Theme; the top bar has no language or theme menu of its own for a signed-in person.
 */
test.describe('the account menu', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('holds the pages, Language, Theme and Sign out, in light, dark and Arabic', async ({ app, page }) => {
    await app.visit('/')
    const bar = page.getByRole('banner')
    await expect(bar.getByRole('button', { name: /Change language|Change theme/ })).toHaveCount(0)
    const trigger = bar.getByRole('button', { name: 'Account menu, Demo User' })
    await expect(trigger).toContainText('Demo User')
    await trigger.click()
    const menu = page.getByRole('menu')
    for (const name of ['My security', 'Notification settings', 'Sign out']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible()
    }
    // Committees, Mine (2026-12-15) and Meetings (2026-12-17) are in the sidebar, not here.
    for (const name of ['My committees', 'My meetings']) {
      await expect(menu.getByRole('menuitem', { name })).toHaveCount(0)
    }
    await expect(menu.getByRole('menuitem', { name: /^Language/ })).toBeVisible()
    await expect(menu.getByRole('group', { name: 'Theme' }).getByRole('menuitemradio')).toHaveCount(3)
    await app.checkA11y()

    await menu.getByRole('menuitemradio', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expect(trigger).toBeFocused()

    await trigger.click()
    await page.getByRole('menuitem', { name: /^Language/ }).click()
    await expect(page.getByRole('menuitemradio', { name: 'العربية' })).toBeVisible()
    await app.checkA11y()
    await page.getByRole('menuitemradio', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await page.getByRole('button', { name: 'قائمة الحساب، Demo User' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('Escape')
  })

  test('below 1024 px the trigger is the avatar alone', async ({ app, page }) => {
    await page.setViewportSize({ width: 900, height: 800 })
    await app.visit('/')
    const trigger = page.getByRole('banner').getByRole('button', { name: 'Account menu, Demo User' })
    await expect(trigger).toBeVisible()
    await expect(trigger.getByText('Demo User')).toBeHidden()
    expect(Math.round((await trigger.boundingBox())?.width ?? 0)).toBe(32)
  })
})
