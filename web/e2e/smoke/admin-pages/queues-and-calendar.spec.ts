import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E07 T9: Queues, Substitutions and the Business calendar.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`queues, substitutions and the calendar at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('queues', async ({ app, page }) => {
      await app.visit('/admin/workflow/queues')
      await expect(page.getByRole('heading', { level: 1, name: 'Queues' })).toBeVisible()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Add queue' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Add queue' })
      await dialog.getByRole('button', { name: 'Save' }).click()
      // Name says what is wrong under the field; the key is made from it.
      await expect(dialog.getByText('Required.')).toHaveCount(1)
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
    })

    test('substitutions', async ({ app, page }) => {
      await app.visit('/admin/workflow/substitutions')
      await expect(page.getByRole('heading', { level: 1, name: 'Substitutions' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^In force/ })).toBeVisible()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Add substitution' }).first().click()
      await expect(page.getByRole('dialog', { name: 'Add substitution' })).toBeVisible()
      await app.checkA11y()
    })

    test('the business calendar', async ({ app, page }) => {
      await app.visit('/admin/workflow/calendar')
      await expect(page.getByRole('heading', { level: 1, name: 'Business calendar' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Working hours' })).toBeVisible()
      await expect(page.getByRole('table', { name: /\d{4}/ })).toBeVisible()
      await expect(page.getByText(/^For example, a task due in 3 working days from now is due .*\d/)).toBeVisible()
      await app.checkA11y()
    })
  })
}
