import type { Page } from '@playwright/test'
import { openFromMyActions, said } from '../actions'
import { WIDTHS, at } from '../committee-pages'
import { expectNoSidewaysScroll } from '../director'
import { expect, test } from '../fixtures'
import { checkPageA11y, dayFromNow, MeetingApi, myId } from '../meetings'
import { submittedMemo } from '../memo-updates'
import { pickInDirectory } from '../picker'
import { pageAs } from '../roles'

/**
 * Actions from a memo, without a committee (ADR-0087; boards `memo-meeting/actions` 1 to 5): the memo's author gives one
 * to someone who cannot read the memo, who sees the action from "A memo" and nothing of it; marked as done, the author
 * sends it back with what is missing, and then closes it. A second journey is one's own action, which closes when it is
 * done, at both widths. axe finds nothing serious on the way.
 */
const memoCard = (page: Page) => page.getByRole('region', { name: /^Actions/ })

async function markDone(page: Page, note: string, button = 'Mark as done'): Promise<void> {
  await page.getByRole('button', { name: 'Mark as done', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Mark as done' })
  await dialog.getByRole('textbox', { name: /What was done/ }).fill(note)
  await dialog.getByRole('button', { name: button, exact: true }).click()
}

test.use({ role: 'user' })

test('an action from a memo is given, sent back and closed by the memo’s author', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const stamp = String(Date.now())
  const subject = `E2E memo with an action ${stamp}`
  const title = `E2E confirm the parking ${stamp}`
  const memoUrl = await submittedMemo(page, subject)

  await memoCard(page).getByRole('button', { name: 'Add an action' }).click()
  const form = page.getByRole('dialog', { name: 'New action' })
  await expect(form).toContainText(subject)
  await form.getByRole('textbox', { name: 'What is to be done' }).fill(title)
  await pickInDirectory(form.getByRole('combobox', { name: 'Owner' }), 'Head of Fin', /Demo Head of Finance/)
  await form.getByRole('button', { name: 'In two weeks' }).click()
  await form.getByRole('textbox', { name: /What the owner is told/ }).fill('Twenty places, in writing.')
  await checkPageA11y(page)
  await form.getByRole('button', { name: 'Send to the owner' }).click()
  await expect(page.getByText(/^Sent to Demo Head of Finance as action A\d+\/\d{4}\.$/)).toBeVisible()
  await expect(memoCard(page).getByRole('link', { name: title })).toBeVisible()
  await expect(memoCard(page)).toContainText('Actions (1)')
  await checkPageA11y(page)

  // The owner reads what they were told, and nothing of the memo.
  const owner = await pageAs(browser, 'headFinance')
  await openFromMyActions(owner, title)
  await expect(owner.getByText('A memo', { exact: true }).first()).toBeVisible()
  await expect(owner.getByText('“Twenty places, in writing.”')).toBeVisible()
  await expect(owner.getByText(subject)).toHaveCount(0)
  await checkPageA11y(owner)
  await markDone(owner, 'The manager agreed by phone.')
  await expect(said(owner, /^Sent to .+ to verify\. You will be told when it is closed\.$/)).toBeVisible()

  // Sent back with what is missing, then done again and closed.
  await openFromMyActions(page, title)
  const stands = page.getByRole('region', { name: 'Where the action stands' })
  await expect(stands).toContainText('Demo Head of Finance marked it as done on')
  await checkPageA11y(page)
  await stands.getByRole('button', { name: 'Send it back' }).click()
  const back = page.getByRole('dialog', { name: 'Send it back' })
  await back.getByRole('textbox', { name: /What is missing/ }).fill('The letter itself.')
  await back.getByRole('button', { name: 'Send it back' }).click()
  await expect(back).toBeHidden()
  await expect(stands.getByRole('button', { name: 'Close the action' })).toHaveCount(0)

  await owner.reload()
  await expect(owner.getByText('“The letter itself.”').first()).toBeVisible()
  await markDone(owner, 'The letter is with Administration.')
  await expect(said(owner, /^Sent to .+ to verify/)).toBeVisible()
  await owner.context().close()

  await page.reload()
  await stands.getByRole('button', { name: 'Close the action' }).click()
  await expect(page.locator('[data-rag]').first()).toHaveText('Closed')
  await page.goto(memoUrl)
  await expect(memoCard(page).locator('[data-rag]')).toHaveText('Closed')
})

for (const width of WIDTHS) {
  test.describe(`${String(width)} px`, () => {
    test.use(at(width))

    test('one’s own action from a memo closes when it is done', async ({ page }) => {
      test.setTimeout(120_000)
      const stamp = String(Date.now())
      const title = `E2E my own action ${stamp}`
      const memoUrl = await submittedMemo(page, `E2E memo with my action ${stamp}`)
      await new MeetingApi(page).send(`/memos/${memoUrl.split('/').pop() ?? ''}/actions`, {
        title,
        ownerId: await myId(page),
        dueDate: dayFromNow(14),
      })
      await page.goto('/actions?list=all&forum=memo')
      await expect(page.getByRole('link').filter({ hasText: title })).toBeVisible()
      await expectNoSidewaysScroll(page, 'Actions')
      await checkPageA11y(page)
      await page.getByRole('link').filter({ hasText: title }).click()
      await expect(page.getByText('Nobody else verifies it')).toBeVisible()
      await expectNoSidewaysScroll(page, 'the action')
      await checkPageA11y(page)
      await markDone(page, 'Done it.', 'Mark as done and close')
      await expect(said(page, 'The action is done and closed.')).toBeVisible()
      await expect(page.locator('[data-rag]').first()).toHaveText('Closed')
    })
  })
}
