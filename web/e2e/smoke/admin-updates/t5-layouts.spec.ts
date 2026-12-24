import { expect, test } from '../../fixtures'
import { sideways } from '../../focus'

/**
 * The Administration group of the feature updates (docs/plan/feature-updates/administration, test plan), at desktop and
 * phone widths. One file per task.
 */

// T5 (item 21): the layouts that broke.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  const phone = width < 640
  test.describe(`the layouts at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the calendar: Remove stays on the line of its hours', async ({ app, page }) => {
      await app.visit('/admin/workflow/calendar')
      const until = page.getByRole('textbox', { name: 'Monday, until' })
      const remove = page.getByRole('button', { name: 'Remove these hours on Monday' })
      const [field, button] = [await until.boundingBox(), await remove.boundingBox()]
      expect(field && button).toBeTruthy()
      if (!field || !button) return
      expect(Math.abs(field.y + field.height / 2 - (button.y + button.height / 2))).toBeLessThan(4)
      expect(await sideways(page)).toBe(0)
    })

    test('open tasks: a table on a wide screen, cards on a phone', async ({ app, page }) => {
      await app.visit('/admin/workflow/tasks')
      await expect(page.getByRole(phone ? 'list' : 'table', { name: 'Open workflow tasks' })).toBeVisible()
      await expect(page.getByRole(phone ? 'table' : 'list', { name: 'Open workflow tasks' })).toHaveCount(0)
      expect(await sideways(page)).toBe(0)
    })

    test('an audit entry opens in a panel, by keyboard, and gives the focus back', async ({ app, page }) => {
      await app.visit('/admin/audit')
      const details = page.getByRole('button', { name: 'Details', exact: true }).first()
      await details.focus()
      await page.keyboard.press('Enter')
      const panel = page.getByRole('dialog')
      await expect(panel.getByRole('heading', { name: 'As recorded' })).toBeVisible()
      await expect(panel.getByText('Entry number')).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
      await expect(details).toBeFocused()
    })
  })
}
