import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E09 T12: Committee types on the admin list, and a type on the versioned editor.
for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test.describe(`committee types at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the list, its switch-off confirmation and a type’s tabs', async ({ app, page }) => {
      await app.visit('/admin/committee-types')
      await expect(page.getByRole('heading', { level: 1, name: 'Committee types' })).toBeVisible()
      await page.getByRole('tab', { name: /^In use \d+$/ }).click()

      // The row menu's Switch off asks first (decision 6); Keep leaves it as it was.
      const first = page.locator('main a[href^="/admin/committee-types/"]').first()
      const name = (await first.textContent()) ?? ''
      await page.getByRole('button', { name: `Actions for ${name}` }).click()
      // On phones the row menu is a bottom sheet of buttons (ResponsiveMenu); on desktop a menu.
      await page.getByRole(width < 860 ? 'button' : 'menuitem', { name: 'Switch off', exact: true }).click()
      const confirm = page.getByRole('dialog', { name: `Switch off ${name}?` })
      await expect(confirm.getByText('New committees cannot use this type. Those that do keep working.')).toBeVisible()
      await app.checkA11y()
      await confirm.getByRole('button', { name: 'Keep' }).click()
      await expect(confirm).toBeHidden()

      // Nothing matches: the box says so and clears the filter.
      await page.getByRole('searchbox', { name: 'Filter committee types' }).fill('no such committee type zz')
      await expect(page.getByText('No committee type matches.')).toBeVisible()
      await page.getByRole('button', { name: 'Clear the filter' }).click()

      await page.getByRole('link', { name, exact: true }).click()
      await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/^Version \d+ · /)
      await expect(page.getByRole('link', { name: 'Back to Committee types' })).toBeVisible()
      for (const tab of [
        /^Policy$/,
        /^Quorum$/,
        /^Outcomes$/,
        /^Terms$/,
        /^Agenda$/,
        /^Meetings$/,
        /^Minutes$/,
        /^Actions$/,
        /^Changes/,
      ]) {
        await page.getByRole('tab', { name: tab }).click()
        await app.checkA11y()
      }
    })
  })
}
