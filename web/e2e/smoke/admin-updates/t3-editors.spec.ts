import { expect, test } from '../../fixtures'
import { sideways } from '../../focus'
import { versionState } from '../../version'

/**
 * The Administration group of the feature updates (docs/plan/feature-updates/administration, test plan), at desktop and
 * phone widths. One file per task.
 */

// T3 (item 19): the editors wear the meeting page's header: back link, name with its status beside it, underlined tabs,
// and the bar at the bottom only while there is something to save.
const EDITORS = [
  { list: '/admin/memo-types', heading: 'Memo types', open: 'Credit proposal', tab: 'Form' },
  { list: '/admin/workflows', heading: 'Workflows', open: 'Credit facility', tab: 'Steps' },
] as const

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test.describe(`the editors at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    for (const editor of EDITORS) {
      test(`${editor.open}: header, status, tabs`, async ({ app, page }) => {
        await app.visit(editor.list)
        await page.getByRole('link', { name: editor.open, exact: true }).click()
        const title = page.getByRole('heading', { level: 1, name: editor.open })
        await expect(title).toBeVisible()
        await expect(page.getByRole('link', { name: `Back to ${editor.heading}` })).toBeVisible()
        // The status is one badge in the header, beside the name.
        await expect(versionState(page)).toHaveText('Published')

        const tab = page.getByRole('tab', { name: editor.tab, exact: true })
        await tab.click()
        await expect(tab).toHaveAttribute('aria-selected', 'true')
        // A published version cannot change: nothing to save, so no bar.
        await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
        expect(await sideways(page)).toBe(0)
        await app.checkA11y()
      })
    }
  })
}
