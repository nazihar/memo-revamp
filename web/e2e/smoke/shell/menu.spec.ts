import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'
import { nav } from '../../shell'

/**
 * The main menu for each kind of user (feature updates, items 5, 18 and 31): four groups, only what the person can
 * use, and the addresses of before (the Inbox's Committee actions tab, Saved searches) still opening the right page.
 */

/** Each group's name with its entries, as the menu shows them; counts left out. */
async function menu(page: Page): Promise<Record<string, string[]>> {
  const groups = nav(page).locator('[data-slot="sidebar-group"]')
  await expect(groups.first()).toBeVisible()
  const shown: Record<string, string[]> = {}
  for (const group of await groups.all()) {
    const title = (await group.getByRole('heading').innerText()).trim()
    // An entry with a count holds its words twice, for the eye and for screen readers: the first is what shows.
    const names = await group
      .locator('[data-slot="sidebar-menu-label"]')
      .evaluateAll((labels) => labels.map((l) => (l.firstElementChild ?? l).textContent.trim()))
    shown[title] = names
  }
  // The gallery is in the e2e build only.
  delete shown.Developer
  return shown
}

test.describe('as an organisation administrator', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 800 } })

  test('the four groups, with Meetings also for someone without a committee seat', async ({ app, page }) => {
    await app.visit('/')
    await expect(nav(page).getByRole('link', { name: 'Committee types', exact: true })).toBeVisible()
    const shown = await menu(page)
    expect(Object.keys(shown)).toEqual(['Your work', 'Look up', 'Reports', 'Administration'])
    expect(shown['Your work']).toContain('Meetings')
    expect(shown.Administration).toEqual([
      'Overview',
      'People and access',
      'Memo types',
      'Committee types',
      'Workflows',
      'Settings',
      'Records',
    ])
    await app.checkA11y()
  })
})

test.describe('as a company secretary', () => {
  test.use({ role: 'secretary', viewport: { width: 1280, height: 800 } })

  test('Meetings and Actions are in Your work, Committee reports in Reports', async ({ app, page }) => {
    await app.visit('/')
    await expect(nav(page).getByRole('link', { name: /^Actions/ })).toBeVisible()
    const shown = await menu(page)
    expect(shown['Your work']).toEqual(['Home', 'Memos', 'Meetings', 'Actions'])
    expect(shown.Reports).toContain('Committee reports')
    expect(Object.values(shown).flat()).not.toContain('Saved searches')
  })

  test('the old Committee actions address opens Actions with its choices and words', async ({ app, page }) => {
    await app.visit('/inbox?tab=actions&list=all#q=policy')
    await expect(page).toHaveURL(/\/actions\?list=all#q=policy$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Actions', exact: true })).toBeVisible()
    await expect(nav(page).getByRole('link', { name: /^Actions/ })).toHaveAttribute('aria-current', 'page')
    await app.checkA11y()
  })

  test('Saved searches leads back to Search', async ({ app, page }) => {
    await app.visit('/search/saved')
    await expect(page.getByRole('heading', { level: 1, name: 'Saved searches' })).toBeVisible()
    await page.getByRole('link', { name: 'Back to Search', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible()
  })
})
