import { expect, test } from '../../fixtures'
import { publishedType, submittedMemo } from '../../memo-updates'
import { pageAs } from '../../roles'

/**
 * Reminding a slow approver (item 25): the administrator gives a memo type a time limit for each step; the author sees
 * when the step is due and sends a reminder, once a day, which the approver is told of and the memo keeps.
 */
test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('a type’s time limit gives each step a due time, and the author sends one reminder a day', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const stamp = String(Date.now())
    const type = `E2E time limit ${stamp}`
    await publishedType(page, browser, type, async (admin) => {
      await admin.getByRole('textbox', { name: /^Time limit for each step \(working days\)/ }).fill('3')
    })

    const author = await pageAs(browser, 'user')
    const subject = `E2E reminder ${stamp}`
    const memoUrl = await submittedMemo(author, subject, type)
    await author.goto(memoUrl)
    const where = author.getByRole('region', { name: 'Where it is now' })
    await expect(where).toContainText(/due/i)
    await where.getByRole('button', { name: 'Send a reminder', exact: true }).click()
    await expect(author.getByText('Reminder sent.', { exact: true })).toBeVisible()
    await expect(where).toContainText(/Reminder sent today at .+ You can send the next one tomorrow\./)
    await expect(where.getByRole('button', { name: 'Send a reminder', exact: true })).toHaveCount(0)
    await expect(author.getByRole('list', { name: 'Steps of this round' })).toContainText(
      'Reminder sent by Demo User (you)',
    )
    await author.context().close()

    const head = await pageAs(browser, 'headCredit')
    await head.goto('/notifications')
    await expect(head.getByText(subject).first()).toBeVisible()
    await head.goto(memoUrl)
    await expect(head.getByRole('button', { name: 'Send a reminder', exact: true })).toHaveCount(0)
    await head.context().close()
    await app.checkA11y()
  })
})
