import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E07 T6: Numbering and Distribution lists.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`numbering and distribution lists at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('numbering', async ({ app, page }) => {
      await app.visit('/admin/memo-numbering')
      await expect(page.getByRole('heading', { level: 1, name: 'Memo numbering' })).toBeVisible()
      // The first counter's register opens with the page.
      await expect(page.getByRole('heading', { name: /^Register of / })).toBeVisible()
      await app.checkA11y()
    })

    test('distribution lists', async ({ app, page }) => {
      await app.visit('/admin/distribution-lists')
      await expect(page.getByRole('heading', { level: 1, name: 'Distribution lists' })).toBeVisible()
      await page.getByRole('button', { name: 'Add list' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Add list' })
      await expect(dialog.getByRole('radiogroup', { name: 'Add a' })).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toHaveCount(0)
      await app.checkA11y()
    })
  })
}
