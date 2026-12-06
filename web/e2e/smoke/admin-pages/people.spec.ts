import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

// E07 T4: People and access.
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })

async function openDemoUser(page: Page) {
  await page.getByRole('link', { name: 'Demo User', exact: true }).click()
  await expect(heading(page, 'Demo User')).toBeVisible()
}

for (const width of [1280, 390]) {
  test.describe(`people and access at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height: 800 } })

    test('Users and a user’s page', async ({ app, page }) => {
      await app.visit('/admin/users')
      await expect(heading(page, 'Users')).toBeVisible()
      await expect(page.getByRole('tablist', { name: 'Show users' })).toBeVisible()
      await expect(page.getByRole('searchbox', { name: 'Search by name or email' })).toBeVisible()
      await openDemoUser(page)
      await expect(page.getByRole('button', { name: 'Give a role' })).toBeVisible()
      await app.checkA11y()
    })

    test('Roles, a built-in role read-only', async ({ app, page }) => {
      await app.visit('/admin/roles')
      await expect(heading(page, 'Roles')).toBeVisible()
      await page.getByRole('button', { name: 'Actions for Organisation administrator' }).click()
      // A menu on wide screens, a sheet of buttons on phones.
      const view = page.getByRole(width > 860 ? 'menuitem' : 'button', { name: 'View permissions' })
      await view.click()
      const dialog = page.getByRole('dialog', { name: 'Organisation administrator' })
      await expect(dialog.getByText('Built-in roles cannot change. Copy it to make your own.')).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Copy to a new role' })).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Close' }).first().click()
      await expect(dialog).toHaveCount(0)
    })

    test('Classification', async ({ app, page }) => {
      await app.visit('/admin/classifications')
      await expect(heading(page, 'Classification')).toBeVisible()
      await expect(page.getByText('Strictly Confidential').first()).toBeVisible()
      if (width > 860) {
        // D3: the first level cannot be made less sensitive; each button shows its own arrow.
        const up = page.getByRole('button', { name: /^Make .+ less sensitive$/ }).first()
        await expect(up).toBeDisabled()
      }
    })
  })
}
