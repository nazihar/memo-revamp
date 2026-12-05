import { memoTypeVersion } from '../memo-type'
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

// E07 T5: Memo types and the memo type editor.
for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test.describe(`memo types at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the list, its switch-off confirmation and a type’s tabs', async ({ app, page }) => {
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
  })
}

// E07 T3: the Overview and Open tasks; E07 T8: the delegation of authority.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`overview, open tasks and authority at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the overview and open tasks', async ({ app, page }) => {
      await app.visit('/admin')
      await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible()
      // What waits for the admin, or a line saying nothing does; then the sections with their entries.
      await expect(page.getByRole('region', { name: 'Waiting for you' })).toBeVisible()
      // The entry in the page, not the sidebar's link of the same name.
      const entry = page.getByRole('main').getByRole('link', { name: /^Open tasks/ })
      await expect(entry).toBeVisible()
      await app.checkA11y()

      await entry.click()
      await expect(page.getByRole('heading', { level: 1, name: 'Open tasks' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^All open tasks/ })).toHaveAttribute('aria-selected', 'true')
      // Phones list the tasks as cards, not a table (Rules §6).
      const tasks = page.getByRole(width < 640 ? 'list' : 'table', { name: 'Open workflow tasks' })
      await expect(tasks.or(page.getByText('No task is open.'))).toBeVisible()
      await app.checkA11y()
    })

    test('the delegation of authority', async ({ app, page }) => {
      await app.visit('/admin/workflow/doa')
      await expect(page.getByRole('heading', { level: 1, name: 'Delegation of authority' })).toBeVisible()
      if (width < 640) {
        // Phones: the kit's version picker in place of the versions table.
        await expect(page.getByRole('combobox', { name: 'Version', exact: true })).toHaveText(/Version \d+ · /)
        await expect(page.getByRole('table', { name: 'Versions, newest first' })).toHaveCount(0)
      } else {
        await expect(page.getByRole('table', { name: 'Versions, newest first' })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: /^Version \d+$/ })).toBeVisible()
      }
      await expect(page.getByRole('heading', { level: 2, name: 'Rules' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Who approves this?' })).toBeVisible()
      await app.checkA11y()
    })
  })
}
