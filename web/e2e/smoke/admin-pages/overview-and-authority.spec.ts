import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E07 T3: the Overview and Open tasks; E07 T8: the delegation of authority.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`overview, open tasks and authority at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the overview and open tasks', async ({ app, page }) => {
      await app.visit('/admin')
      await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible()
      // What waits for the admin, or a line saying nothing does; then the sections with their entries.
      await expect(page.getByRole('region', { name: 'Waiting for you' })).toBeVisible()
      // Phones keep the groups closed until tapped (feature updates, item 38).
      if (width < 640) await page.getByRole('main').getByRole('button', { name: 'Workflows', exact: true }).click()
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
        await expect(page.getByRole('combobox', { name: 'Version', exact: true })).toHaveText(/^Version \d+$/)
        await expect(page.getByRole('table', { name: 'Versions, newest first' })).toHaveCount(0)
      } else {
        await expect(page.getByRole('table', { name: 'Versions, newest first' })).toBeVisible()
        await expect(page.getByText(/^Version \d+$/).first()).toBeVisible()
      }
      await expect(page.getByRole('heading', { level: 2, name: 'Rules' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Who approves this?' })).toBeVisible()
      await app.checkA11y()
    })
  })
}
