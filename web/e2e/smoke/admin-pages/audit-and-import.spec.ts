import { filterByAction } from '../../audit'
import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E07 T11: Audit and Import.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`audit and import at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('audit: the filters, an entry’s change and the Export dialog', async ({ app, page }) => {
      await app.visit('/admin/audit')
      await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Records' })).toBeVisible()
      await expect(page.getByRole('search', { name: 'Filter the entries' })).toBeVisible()
      await expect(page.getByText(/^Times are in .+\. Older entries load as you ask for them\.$/)).toBeVisible()
      // An entry opens beside the list (feature updates, item 21).
      await page.getByRole('button', { name: 'Details', exact: true }).first().click()
      const entry = page.getByRole('dialog')
      await expect(entry.getByRole('heading', { name: 'As recorded' })).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(entry).toHaveCount(0)

      // With a filter, the dialog says the export cannot prove that nothing is missing.
      await filterByAction(page, 'Signed in', width < 640)
      await page.getByRole('button', { name: 'Export' }).click()
      const dialog = page.getByRole('dialog', { name: 'Export audit entries' })
      await expect(dialog.getByText(/^Filtered: Action “Signed in”\./)).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()
    })

    test('import: the list, the New batch dialog and a batch’s step pills', async ({ app, page }) => {
      await app.visit('/admin/imports')
      await expect(page.getByRole('heading', { level: 1, name: 'Import' })).toBeVisible()
      await page.getByTestId('imports-new').click()
      const dialog = page.getByRole('dialog', { name: 'New import batch' })
      await expect(dialog.getByText('You can change these until the import starts.')).toBeVisible()
      await expect(dialog.getByRole('combobox', { name: /Time zone of dates/ })).toContainText('(GMT')
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()

      // The newest batch (the demo tenant has its seeded one at least): a table on desktop, cards on phones.
      const caption = 'Import batches, newest first'
      const batches = page.getByRole('table', { name: caption }).or(page.getByRole('list', { name: caption }))
      const newest = batches.getByRole('link').first()
      const name = (await newest.textContent()) ?? ''
      await newest.click()
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Back to Import' })).toBeVisible()
      const steps = page.getByRole('navigation', { name: 'Steps of the import' })
      await expect(steps.locator('[aria-current="step"]')).toHaveCount(1)
      await app.checkA11y()
    })
  })
}
