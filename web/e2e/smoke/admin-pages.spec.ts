import { memoTypeVersion } from '../memo-type'
import { expect, test } from '../fixtures'

/**
 * The administration pages at a desktop and a phone width (redesign E07 test plan, "admin-pages.spec"): each page, its
 * tabs and its dialogs with axe, and the CSP fixture on every visit. Each E07 screen task appends its pages; T12 adds
 * 800 px, dark and Arabic.
 */
const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const

test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  for (const size of WIDTHS) {
    test(`memo types: the list, its switch-off confirmation and a type's tabs at ${String(size.width)} px (E07 T5)`, async ({
      app,
      page,
    }) => {
      await page.setViewportSize(size)
      await app.visit('/admin/memo-types')
      await expect(page.getByRole('heading', { level: 1, name: 'Memo types' })).toBeVisible()
      await page.getByRole('tab', { name: /^In use \d+$/ }).click()

      // The row menu's Switch off asks first; Keep leaves it as it was.
      await page.getByRole('button', { name: 'Actions for Credit proposal' }).click()
      await page
        .getByRole('menuitem', { name: 'Switch off' })
        .or(page.getByRole('button', { name: 'Switch off', exact: true }))
        .click()
      const confirm = page.getByRole('dialog', { name: 'Switch off Credit proposal?' })
      await expect(confirm.getByText(/Memos already written keep it/)).toBeVisible()
      await app.checkA11y()
      await confirm.getByRole('button', { name: 'Keep' }).click()
      await expect(confirm).toBeHidden()

      // Nothing matches: the box says so and clears the filter.
      await page.getByRole('searchbox', { name: 'Filter memo types' }).fill('no such memo type zz')
      await expect(page.getByText('No memo type matches.')).toBeVisible()
      await page.getByRole('button', { name: 'Clear the filter' }).click()

      await page.getByRole('link', { name: 'Credit proposal', exact: true }).click()
      await expect(memoTypeVersion(page)).toHaveText(/^Version \d+ · /)
      await expect(page.getByRole('link', { name: 'Back to Memo types' })).toBeVisible()
      for (const tab of [/^Settings$/, /^Form$/, /^Numbering$/, /^Changes/]) {
        await page.getByRole('tab', { name: tab }).click()
        await app.checkA11y()
      }
    })
  }
})
