import { draftStep } from '../../draft'
import { expect, test } from '../../fixtures'
import { submittedMemo } from '../../memo-updates'

/** "Use as a starting point" (item 26): a new draft with an earlier memo's subject, approvers and, if asked, document. */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('starts a draft from an earlier memo, with a copy of its document', async ({ app, page }) => {
    test.setTimeout(120_000)
    const subject = `E2E starting point ${String(Date.now())}`
    const memoUrl = await submittedMemo(page, subject)
    await page.goto(memoUrl)
    await page.getByRole('button', { name: /^More options for / }).click()
    await page.getByRole('menuitem', { name: /^Use as a starting point/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Use as a starting point?' })
    await dialog.getByRole('checkbox', { name: 'Copy the document too' }).check()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Create the draft', exact: true }).click()

    await expect(page).not.toHaveURL(memoUrl)
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Started from' })).toContainText(
      'The document was copied with its text as it was: check it for old dates and memo numbers.',
    )
    await expect(draftStep(page, 'Document').getByText(/^Version 1 ·/)).toBeVisible()
    const approvers = draftStep(page, 'Approvers')
    await expect(approvers).toContainText('1 approver')
    await approvers.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(approvers.getByText('Demo Head of Credit').first()).toBeVisible()
    await app.checkA11y()
    await page.setViewportSize({ width: 390, height: 844 })
    await app.checkA11y()
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(page.getByText('Started from')).toHaveCount(0)
  })
})
