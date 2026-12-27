import type { Page } from '@playwright/test'
import { committeePanel, memoStatus } from '../../cycle'
import { expect, test } from '../../fixtures'
import { checkPageA11y } from '../../meetings'
import { submittedMemo } from '../../memo-updates'
import { pageAs } from '../../roles'

/** A memo sent to a committee for discussion (feature 32, ADR-0086): its approvals carry on, whatever the committee does. */
test.describe('as the author', () => {
  test.use({ role: 'user' })

  test('sends a memo in review to a committee, whose secretary answers without touching the memo', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(120_000)
    const subject = `E2E for discussion ${String(Date.now())}`
    const memoUrl = await submittedMemo(page, subject)
    await page.goto(memoUrl)
    await page.getByRole('button', { name: 'Take to a meeting', exact: true }).click()
    await toCommittee(page)
    const dialog = page.getByRole('dialog', { name: 'Send to a committee' })
    await dialog.getByRole('combobox', { name: /^Committee/ }).click()
    await page.getByRole('option', { name: /^Management Credit Committee/ }).click()
    await dialog.getByRole('textbox', { name: /A word to the secretary/ }).fill('Please take it before the lease ends.')
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.getByText('Sent to the committee.', { exact: true })).toBeVisible()

    const panel = committeePanel(page)
    await expect(panel).toContainText('Sent for discussion: the memo’s approvals carry on.')
    await expect(memoStatus(page, 'In review')).toBeVisible()
    await checkPageA11y(page)
    const paper = await panel.getByRole('link', { name: 'With the Management Credit Committee' }).getAttribute('href')

    const secretary = await pageAs(browser, 'secretary')
    await secretary.goto(paper ?? '')
    await expect(secretary.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await expect(secretary.getByText('For discussion only', { exact: true })).toBeVisible()
    await expect(secretary.getByText('Please take it before the lease ends.')).toBeVisible()
    await checkPageA11y(secretary)
    await secretary.getByRole('button', { name: 'Return for more information', exact: true }).click()
    const answer = secretary.getByRole('dialog')
    await expect(answer).toContainText('its approvals carry on')
    await answer.getByRole('textbox', { name: /Reason/ }).fill('The committee meets after the lease ends.')
    await answer.getByRole('button', { name: /^Return/ }).click()
    await expect(secretary.getByRole('dialog')).toHaveCount(0)
    await secretary.context().close()

    await page.goto(memoUrl)
    await expect(panel).toContainText('Returned: The committee meets after the lease ends.')
    await expect(memoStatus(page, 'In review')).toBeVisible()
  })

  test('on a phone it is in the memo’s menu', async ({ app, page }) => {
    test.setTimeout(120_000)
    const memoUrl = await submittedMemo(page, `E2E phone to a committee ${String(Date.now())}`)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(memoUrl)
    await page.getByRole('button', { name: /^More options for / }).click()
    await page.getByRole('button', { name: /^Take to a meeting/ }).click()
    await toCommittee(page)
    const sheet = page.getByRole('dialog', { name: 'Send to a committee' })
    await expect(sheet.getByRole('button', { name: 'Send', exact: true })).toBeVisible()
    await app.checkA11y()
  })
})

/** "Take this memo to a meeting": a committee. */
async function toCommittee(page: Page): Promise<void> {
  const where = page.getByRole('dialog', { name: 'Take this memo to a meeting' })
  await where.getByRole('radio', { name: 'A committee', exact: true }).check()
  await where.getByRole('button', { name: 'Continue', exact: true }).click()
}
