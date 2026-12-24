import { expect, test } from '../../fixtures'
import { headOfCredit, submittedMemo } from '../../memo-updates'
import { pageAs } from '../../roles'

/** One "Verify approval records" for auditors (item 3): the green box stays for everyone, without a button or a hash. */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('approvals show without a check; the auditor verifies them all at once', async ({ app, page, browser }) => {
    test.setTimeout(150_000)
    const memoUrl = await submittedMemo(page, `E2E verified ${String(Date.now())}`)
    await headOfCredit(browser, memoUrl, 'Approve')

    await page.goto(memoUrl)
    await page.getByRole('tab', { name: /^Note sheet/ }).click()
    await expect(page.getByText(/^Approved .*authenticated|^Authenticated with password/).first()).toBeVisible()
    await expect(page.getByText(/^Document version 1$/).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Verify approval records' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check', exact: true })).toHaveCount(0)

    const auditor = await pageAs(browser, 'auditor')
    await auditor.goto(memoUrl)
    await auditor.getByRole('tab', { name: /^Note sheet/ }).click()
    await auditor.getByRole('button', { name: 'Verify approval records', exact: true }).click()
    const dialog = auditor.getByRole('dialog', { name: 'Verify approval records' })
    await expect(dialog).toContainText('Checked just now: the document and attachments match what was approved')
    await auditor.context().close()
    await app.checkA11y()
  })
})
