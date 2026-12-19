import { at, isPhone, WIDTHS } from '../../finding-account'
import { expect, test } from '../../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

// E06 T3: Search and Saved searches (design §4.1), as the author of the demo memos ("Credit line renewal for Meghna
// Agro"): the filters apply on change after a pause on desktop (one request for ticks in a row) and from the sheet on a
// phone; the facets keep every value; Save says what is saved; Saved searches shows the row, then it is deleted.
for (const width of WIDTHS) {
  test.describe(`Search and Saved searches at ${String(width)} px`, () => {
    test.use({ ...at(width), role: 'user' })

    test('filter, save, see it in Saved searches, delete it', async ({ app, page }) => {
      test.setTimeout(90_000)
      const searches: string[] = []
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/search') {
          searches.push(request.postData() ?? '')
        }
      })
      await app.visit('/search#q=Meghna')
      await expect(page.getByRole('list', { name: 'Results' }).getByRole('listitem').first()).toBeVisible()
      await expect(page.getByText('Only memos you are cleared to read are shown.')).toBeVisible()
      const before = searches.length

      if (isPhone(width)) {
        await expect(page.getByRole('complementary', { name: 'Filters' })).toHaveCount(0)
        await page.getByRole('button', { name: /^Filters/ }).click()
        const sheet = page.getByRole('dialog', { name: 'Filters' })
        await expect(sheet.getByRole('button', { name: 'Clear filters' })).toBeVisible()
        await expect(sheet.getByRole('textbox', { name: 'Date' })).toBeVisible()
        await app.checkA11y()
        await sheet.getByRole('group', { name: 'Status' }).getByRole('checkbox').first().click()
        // Nothing searches until Show results.
        await page.waitForTimeout(600)
        expect(searches.length).toBe(before)
        await sheet.getByRole('button', { name: 'Show results' }).click()
        await expect(sheet).toBeHidden()
      } else {
        const statuses = page
          .getByRole('complementary', { name: 'Filters' })
          .getByRole('group', { name: 'Status' })
          .getByRole('checkbox')
        const listed = await statuses.count()
        expect(listed).toBeGreaterThan(0)
        await statuses.first().click()
        if (listed > 1) await statuses.nth(1).click()
        await expect(page).toHaveURL(/[?&]status=/)
        // Ticks in a row make one request, and every status stays listed (E06-c).
        await expect.poll(() => searches.length).toBe(before + 1)
        await page.waitForTimeout(600)
        expect(searches.length).toBe(before + 1)
        await expect(statuses).toHaveCount(listed)
      }
      await expect(page).toHaveURL(/[?&]status=/)
      await expect(page.getByRole('button', { name: /^Remove filter Status: / }).first()).toBeVisible()
      expect(new URL(page.url()).search).not.toContain('Meghna')

      const name = `E2E T3 ${String(Date.now())}`
      await page.getByRole('button', { name: 'Save this search' }).click()
      const save = page.getByRole('dialog', { name: 'Save this search' })
      const what = save.getByRole('list', { name: 'What is saved' })
      await expect(what).toContainText('“Meghna”')
      await expect(what).toContainText(/Status: /)
      await save.getByLabel('Name').fill(name)
      await expect(save.getByText(`${String(name.length)} / 100`)).toBeVisible()
      await app.checkA11y()
      await save.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByText('Search saved.')).toBeVisible()
      await page.getByRole('button', { name: 'View saved searches' }).click()

      await expect(page.getByRole('heading', { level: 1, name: 'Saved searches' })).toBeVisible()
      // The list kit (the Saved boards, 2026-12-17): a table on desktop, its name the row's link; one card per search on a
      // phone. Rename and Delete are under the row's ⋯ (owner feedback 2026-12-19), Open too on a phone. The words, then
      // what differs, in the row.
      const row = page
        .getByRole('main')
        .getByRole(isPhone(width) ? 'listitem' : 'row')
        .filter({ has: page.getByRole('link', { name }) })
      await expect(row.getByText('“Meghna”')).toBeVisible()
      if (isPhone(width)) {
        await expect(row.getByText(/^Saved /)).toBeVisible()
        await row.getByRole('button', { name: `Actions for ${name}` }).click()
        const actions = page.getByRole('dialog', { name: `Actions for ${name}` })
        await expect(actions.getByRole('button', { name: 'Open' })).toBeVisible()
        await app.checkA11y()
        await actions.getByRole('button', { name: 'Delete' }).click()
      } else {
        await row.getByRole('button', { name: `Actions for ${name}` }).click()
        const menu = page.getByRole('menu', { name: `Actions for ${name}` })
        await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeVisible()
        await app.checkA11y()
        await menu.getByRole('menuitem', { name: 'Delete' }).click()
      }
      const confirm = page.getByRole('alertdialog', { name: `Delete “${name}”?` })
      await confirm.getByRole('button', { name: 'Delete' }).click()
      await expect(page.getByText('Saved search deleted.')).toBeVisible()
      await expect(page.getByRole('link', { name })).toHaveCount(0)
    })
  })
}
