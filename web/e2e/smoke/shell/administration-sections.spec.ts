import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'
import { nav } from '../../shell'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks each have a spec file of their own in this folder.
 */

/** Administration as section entries and the audience of Memo reports (E03 T2, design §4): these need the demo's people. */
const group = (page: Page, name: string) =>
  nav(page)
    .locator('[data-slot="sidebar-group"]')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .getByRole('link')

test.describe('as an organisation administrator', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 800 } })

  test('Administration shows one entry per section, the section’s entry current on its pages', async ({
    app,
    page,
  }) => {
    await app.visit('/admin/roles')
    await expect(page.getByRole('heading', { level: 1, name: 'Roles' })).toBeVisible()
    await expect(group(page, 'Administration')).toHaveText([
      'Overview',
      'People and access',
      'Memo types',
      'Committee types',
      'Workflows',
      'Settings',
      'Records',
    ])
    await expect(nav(page).getByRole('link', { name: 'People and access', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1)
    await app.checkA11y()
  })

  test('a section’s pages share its section links, the page shown marked; pages under them have none (E07 T1)', async ({
    app,
    page,
  }) => {
    await app.visit('/admin/roles')
    const links = page.getByRole('navigation', { name: 'People and access' }).getByRole('link')
    await expect(links).toHaveText(['Users', 'Roles', 'Classification'])
    await expect(links.nth(1)).toHaveAttribute('aria-current', 'page')
    await links.nth(2).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Classification' })).toBeVisible()
    await expect(links.nth(2)).toHaveAttribute('aria-current', 'page')
    await app.checkA11y()
    await app.visit('/admin/workflow/queues')
    await expect(page.getByRole('navigation', { name: 'Workflows' }).getByRole('link')).toHaveText([
      'Workflows',
      'Open tasks',
      'Delegation of authority',
      'Queues',
      'Substitutions',
      'Business calendar',
    ])
    await app.visit('/admin')
    await expect(page.getByRole('navigation', { name: 'People and access' })).toHaveCount(0)
  })
})

test.describe('as an auditor', () => {
  test.use({ role: 'auditor', viewport: { width: 1280, height: 800 } })

  test('Administration shows Overview and Records', async ({ app, page }) => {
    await app.visit('/admin/audit')
    await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible()
    await expect(group(page, 'Administration')).toHaveText(['Overview', 'Records'])
    await expect(nav(page).getByRole('link', { name: 'Records', exact: true })).toHaveAttribute('aria-current', 'page')
    // Records has one page for an auditor: no row of section links.
    await expect(page.getByRole('navigation', { name: 'Records' })).toHaveCount(0)
  })
})

test.describe('as a user with no unit', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('Memo reports is not in the menu, and its address still opens on Me', async ({ app, page }) => {
    await app.visit('/')
    await expect(nav(page).getByRole('link', { name: /^Memos/ })).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Memo reports' })).toHaveCount(0)
    await app.visit('/dashboards/approvals')
    await expect(page.getByRole('heading', { level: 1, name: 'Memo reports' })).toBeVisible()
    await expect(page.getByText(/^Showing: Me, /)).toBeVisible()
  })
})
