import type { Page } from '@playwright/test'
import { at } from '../../finding-account'
import { expect, test } from '../../fixtures'
import { sideways } from '../../focus'
import { chooseLanguage } from '../../preferences'

/**
 * Feature updates round 2, items 35 and 36: Committee reports in plain words. The administrator changes when a figure
 * needs attention (attendance below 100 %, which the seeded Management Credit Committee always is), the committee comes
 * under Needs attention with a marked figure and a link to its page, and the limit is put back. On a phone each figure
 * has its own labelled line. Memo reports' journey is `finding-account/approvals-dashboard.spec.ts`. No other journey
 * reads the limits, so the change is not seen by tests that run at the same time.
 */
const MCC = 'Management Credit Committee'

/** Saves [percent] as the attendance limit in the dialog, and returns the one before. */
async function setAttendance(page: Page, percent: string): Promise<string> {
  await page.getByRole('button', { name: 'Change the limits', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'When a figure needs attention' })
  const field = dialog.getByRole('textbox', { name: /^Attendance below/ })
  const before = await field.inputValue()
  await field.fill(percent)
  await dialog.getByRole('button', { name: 'Save the limits', exact: true }).click()
  await expect(dialog).toBeHidden()
  return before
}

test.describe('as the administrator at 1280 px', () => {
  test.use({ ...at(1280), role: 'tenantAdmin' })

  test('a changed limit brings a committee under Needs attention, marked and linked to its page', async ({
    app,
    page,
  }) => {
    await app.visit('/analytics/committees')
    const row = page.getByRole('table', { name: 'Committee reports' }).getByRole('row', { name: new RegExp(MCC) })
    await expect(row).toBeVisible()

    await page.getByRole('button', { name: 'Change the limits', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'When a figure needs attention' })
    await dialog.getByRole('textbox', { name: /^Attendance below/ }).fill('101')
    await dialog.getByRole('button', { name: 'Save the limits', exact: true }).click()
    await expect(dialog.getByText('Between 1 and 100.')).toBeVisible()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()

    const before = await setAttendance(page, '100')
    try {
      await expect(page.getByText(/^Marked when attendance is below 100%/)).toBeVisible()
      await expect(row.getByRole('cell').first()).toHaveText(/% \(needs attention\)$/)
      const box = page.getByRole('region', { name: 'Needs attention' })
      const line = box.getByRole('listitem').filter({ hasText: new RegExp(`^${MCC}: attendance is`) })
      await expect(line).toBeVisible()
      await app.checkA11y()
      await line.getByRole('link').click()
      await expect(page.getByRole('heading', { level: 1, name: MCC })).toBeVisible()
    } finally {
      await app.visit('/analytics/committees')
      await setAttendance(page, before)
    }
    await expect(page.getByText(`Marked when attendance is below ${before}%`)).toBeVisible()
  })
})

test.describe('as the company secretary at 390 px', () => {
  test.use({ ...at(390), role: 'secretary' })

  test('on a phone every figure has its own labelled line, in English and Arabic', async ({ app, page }) => {
    await app.visit('/analytics/committees')
    const card = page.getByRole('list', { name: 'Committee reports' }).getByRole('listitem').filter({ hasText: MCC })
    await expect(card.getByRole('term')).toHaveText([
      'Attendance',
      'Papers on time',
      'Decisions usually take',
      'Overdue actions',
    ])
    // The limits are the administrators' to change.
    await expect(page.getByRole('button', { name: 'Change the limits', exact: true })).toHaveCount(0)
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()
    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()
    await chooseLanguage(page, 'English')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  })
})
