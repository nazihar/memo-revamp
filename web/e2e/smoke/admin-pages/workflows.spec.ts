import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E07 T7: Workflows and the builder.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`workflows at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the list and the builder', async ({ app, page }) => {
      await app.visit('/admin/workflows')
      await expect(page.getByRole('heading', { level: 1, name: 'Workflows' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^Changes in progress/ })).toBeVisible()
      await page.getByRole('searchbox', { name: 'Filter by name or key' }).fill('credit')
      await expect(page.getByRole('link', { name: 'Credit facility' })).toBeVisible()
      await page.getByRole('button', { name: 'Actions for Credit facility' }).click()
      await app.checkA11y()
      await page.keyboard.press('Escape')

      await page.getByRole('link', { name: 'Credit facility' }).click()
      await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/Version \d+ · /)
      if (width < 640) {
        // Phones: no diagram; the Steps view is the default, and Simulate opens as a sheet.
        await page.getByRole('tab', { name: 'Diagram' }).click()
        await expect(page.getByText(/^The diagram needs a wider screen/)).toBeVisible()
        await page.getByRole('tab', { name: 'Steps' }).click()
        await expect(page.getByRole('list', { name: 'Steps, in the order they are written' })).toBeVisible()
        await page.getByRole('button', { name: 'Simulate' }).click()
        await expect(page.getByRole('dialog', { name: 'Simulate' })).toBeVisible()
      } else {
        await page.getByRole('tab', { name: 'Diagram' }).click()
        await expect(page.getByRole('group', { name: 'Workflow diagram' })).toBeVisible()
        await page.getByRole('button', { name: 'Simulate' }).click()
        await expect(page.getByRole('region', { name: 'Simulate' })).toBeVisible()
      }
      await app.checkA11y()
    })
  })
}
