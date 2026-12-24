import { expect, test } from '../../fixtures'
import { sideways } from '../../focus'

/**
 * The Administration group of the feature updates (docs/plan/feature-updates/administration, test plan), at desktop and
 * phone widths. One file per task.
 */

// T4 (item 17): one search and filter bar on the administration lists.
const LISTS = [
  { address: '/admin/users', search: 'Search users', find: 'Demo Director', gone: 'Demo Auditor' },
  { address: '/admin/memo-types', search: 'Search memo types', find: 'Credit proposal', gone: 'General memo' },
  { address: '/admin/workflow/tasks', search: 'Search open tasks', find: 'Meghna', gone: 'Office lease' },
] as const

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  const phone = width < 640
  test.describe(`the lists at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    for (const list of LISTS) {
      test(`${list.address}: the words narrow the list`, async ({ app, page }) => {
        await app.visit(list.address)
        const main = page.getByRole('main')
        await main.getByRole('searchbox').first().fill(list.find)
        await expect(main.getByText(list.find).first()).toBeVisible()
        await expect(main.getByText(list.gone)).toHaveCount(0)
        expect(await sideways(page)).toBe(0)
        await app.checkA11y()
      })
    }

    test('users by role, from the button or the Filters sheet, and cleared', async ({ app, page }) => {
      await app.visit('/admin/users')
      const main = page.getByRole('main')
      if (phone) {
        await main.getByRole('button', { name: 'Filters', exact: true }).click()
        const sheet = page.getByRole('dialog', { name: 'Filters' })
        await sheet.getByText('Org directory administrator', { exact: true }).click()
        await app.checkA11y()
        await sheet.getByRole('button', { name: /^Show/ }).click()
        await expect(main.getByRole('button', { name: 'Filters (1)' })).toBeVisible()
      } else {
        await main.getByRole('button', { name: 'Role', exact: true }).click()
        await page.getByText('Org directory administrator', { exact: true }).click()
        await page.keyboard.press('Escape')
      }
      await expect(main.getByRole('link', { name: 'Demo Org Admin', exact: true })).toBeVisible()
      await expect(main.getByRole('link', { name: 'Demo Director', exact: true })).toHaveCount(0)
      if (!phone) {
        await main.getByRole('button', { name: 'Clear filters' }).click()
        await expect(main.getByRole('button', { name: 'Role', exact: true })).toBeVisible()
      }
    })
  })
}
