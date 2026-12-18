import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { chooseLanguage } from '../preferences'

/**
 * Committee analytics (Phase 4 E08 T7, flows AU–AW; test plan `meeting-analytics.spec`), against the demo stack with
 * the held meetings of the E03–E05 seeds:
 * - the company secretary, an officer of every demo committee, opens the overview from the menu: the kit table, a
 *   committee a row (the CommitteeAnalytics boards, 2026-12-17), the bars out of the accessibility tree, and the CSP
 *   fixture fails the test on any inline-style report; the committee's row opens its detail on the Attendance tab,
 *   sorted by rate on request, then each other tab and a member's meetings; axe in English and Arabic;
 * - Demo Head of Finance, a member of the Management Credit Committee, reads their own attendance row and the
 *   committee's total, with no export.
 * - the decision register (E08 T6, flow AS): the secretary opens Decisions from the menu, searches with a filter, sees
 *   it as a chip, opens the export dialog (flow AT) when there is anything to export; axe in English and Arabic. The
 *   member searches the register too, without an export.
 * The numbers depend on the seed, so the journey checks the structure, not the figures (the component tests check them).
 */
async function toArabic(page: Page) {
  await chooseLanguage(page, 'العربية')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
}

async function toEnglish(page: Page) {
  await chooseLanguage(page, 'English')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
}

test.describe('as the company secretary', () => {
  test.use({ role: 'secretary' })

  test('the overview is a row per committee; a row opens its detail, whose tabs keep their place in the address', async ({
    app,
    page,
  }) => {
    await app.visit('/')
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .first()
      .getByRole('link', { name: 'Committee analytics' })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: 'Committee analytics' })).toBeVisible()
    await expect(page.getByText(/^\d+ committees? · /)).toBeVisible()

    const table = page.getByRole('table', { name: 'Committee analytics' })
    await expect(table).toBeVisible()
    await expect(table.getByRole('columnheader')).toHaveText([
      'Committee',
      'Attendance',
      'Overdue now',
      'Closed on time',
      'Time to decision',
      'Deferred',
      'Papers on time',
    ])
    for (const bar of await table.locator('[data-bar]').all()) {
      await expect(bar).toHaveAttribute('aria-hidden', 'true')
    }
    await app.checkA11y()

    await toArabic(page)
    await expect(page.getByRole('table')).toBeVisible()
    await app.checkA11y()
    await toEnglish(page)

    // The committee's detail (flow AW) opens on attendance per member (flow AV).
    await table.getByRole('link', { name: 'Management Credit Committee' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Management Credit Committee' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Attendance' })).toHaveAttribute('aria-selected', 'true')
    const members = page.getByRole('table', { name: 'Management Credit Committee — attendance' })
    await expect(members).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export for the annual report' })).toBeEnabled()
    await app.checkA11y()

    // Sorting by rate is the Sort button's choice; the address keeps it.
    await page.getByRole('button', { name: /^Sort/ }).click()
    await page.getByRole('menuitemradio', { name: 'By rate, highest first' }).click()
    await expect(page).toHaveURL(/sort=rate/)

    for (const [tab, address, check] of [
      ['Actions', /tab=actions/, page.getByRole('link', { name: 'The committee’s actions' })],
      ['Decisions', /tab=decisions/, page.getByRole('heading', { level: 2, name: 'Time from submission to decision' })],
      ['Meetings', /tab=meetings/, page.getByRole('link', { name: 'Meetings of this committee' })],
    ] as const) {
      await page.getByRole('tab', { name: tab }).click()
      await expect(page).toHaveURL(address)
      await expect(check).toBeVisible()
      await app.checkA11y()
    }

    // A member's meetings, from their row; the way back names the committee.
    await page.getByRole('tab', { name: 'Attendance' }).click()
    await members.getByRole('link').first().click()
    await expect(page.getByRole('link', { name: 'Back to Management Credit Committee' })).toBeVisible()
    await expect(page.getByRole('table', { name: 'Meetings and attendance' })).toBeVisible()
    await app.checkA11y()
  })
})

/** The line over the register's table: "112 decisions · newest first". */
const COUNT = /^(No decisions|(More than )?[\d,]+ decisions?) · /

test.describe('the decision register, as the company secretary', () => {
  test.use({ role: 'secretary' })

  test('narrows the register by committee from its filter, and opens the export dialog', async ({ app, page }) => {
    await app.visit('/')
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .first()
      .getByRole('link', { name: 'Decisions', exact: true })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: 'Decisions' })).toBeVisible()
    await expect(page.getByText(COUNT)).toBeVisible()
    await app.checkA11y()

    const register = page.getByRole('search', { name: 'Search and filter decisions' })
    // 2026-12-17 (the Inbox's toolbar): each committee with its count; the choice applies at once and the button names it.
    await register.getByRole('button', { name: 'Committee', exact: true }).click()
    await page.getByRole('radio', { name: /^Management Credit Committee \(/ }).click()
    await expect(register.getByRole('button', { name: 'Committee: Management Credit Committee' })).toBeVisible()
    await expect(page).toHaveURL(/committee=/)
    await expect(page.getByText(COUNT)).toBeVisible()

    const exportButton = page.getByRole('button', { name: 'Export', exact: true })
    await expect(exportButton).toBeVisible()
    if (await exportButton.isEnabled()) {
      await exportButton.click()
      const dialog = page.getByRole('dialog', { name: 'Export decisions' })
      await expect(dialog.getByRole('radio', { name: 'Spreadsheet (.xlsx)' })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'PDF' })).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()
    }

    await toArabic(page)
    await expect(page.getByRole('heading', { level: 1, name: 'القرارات' })).toBeVisible()
    await app.checkA11y()
    await toEnglish(page)
  })
})

test.describe('as a member', () => {
  test.use({ role: 'headFinance' })

  test('a member searches the register of their committee, without an export', async ({ app, page }) => {
    await app.visit('/decisions')
    await expect(page.getByText(COUNT)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export', exact: true })).toHaveCount(0)
    await app.checkA11y()
  })

  test('a member reads their own attendance row and the committee total, without an export', async ({ app, page }) => {
    await app.visit('/analytics/committees')
    await page
      .getByRole('table', { name: 'Committee analytics' })
      .getByRole('link', { name: 'Management Credit Committee' })
      .click()
    await expect(page.getByText(/^(Your attendance: |You held no seat at a meeting in this period\.)/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export for the annual report' })).toHaveCount(0)
    await app.checkA11y()
  })
})
