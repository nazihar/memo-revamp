import { expect, test } from '../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task appends its pages;
 * don't reorder.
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
      // Name and Key each say what is wrong under the field.
      await expect(dialog.getByText('Required.')).toHaveCount(2)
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
