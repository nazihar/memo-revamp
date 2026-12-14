import type { Page } from '@playwright/test'
import type { InboxPage } from '../../src/api/generated/types.gen'
import { confirmIfAsked, demoSecret } from '../auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../cycle'
import { docx } from '../docx'
import { openMemoAction } from '../decide'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { pageAs } from '../roles'

/**
 * "Since you last looked" and the New tags (redesign E05 T14, design §9): the approver returns a memo with a remark,
 * the initiator uploads version 2, resubmits and writes a note, and the approver, opening it again, sees the card and
 * the New tag on the note sheet. The next visit shows no card: nothing changed since. The approver's page carries the
 * CSP fixture and axe. The approver's Waiting for you row is unread before the visit and read after it (E05 T2, `unread` on
 * `GET /inbox/tasks`; E04 T12 draws the dot).
 */

/** Whether the signed-in person's Waiting for you row for the memo at [memoUrl] is unread (E05 T2). */
async function unread(page: Page, memoUrl: string): Promise<boolean | undefined> {
  const id = new URL(memoUrl).pathname.split('/').pop()
  const tasks = (await (await page.request.get('/api/v1/inbox/tasks?limit=100')).json()) as InboxPage
  return tasks.items.find((item) => item.memo.id === id)?.unread
}

/** [button]'s dialog on the memo at [memoUrl], with [remark], confirmed (with a step-up if asked). */
async function decide(page: Page, memoUrl: string, button: string, remark: string) {
  await page.goto(memoUrl)
  await openMemoAction(page, button)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: /Remark/ }).fill(remark)
  await dialog.getByRole('button', { name: button }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
}

test.describe('as the approver', () => {
  test.use({ role: 'headCredit' })

  test('a returned memo, resubmitted with version 2 and a note, shows what changed since', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(150_000)
    const subject = `E2E since ${String(Date.now())}`

    // The initiator writes a General memo for the head of credit and submits it.
    const initiator = await pageAs(browser, 'user')
    await initiator.goto('/memos/new')
    await chooseMemoType(initiator, 'General memo')
    await initiator.getByLabel('Subject').fill(subject)
    await initiator.getByRole('button', { name: 'Create draft' }).click()
    await expect(initiator.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    const memoUrl = initiator.url()
    await uploadDocument(initiator, `${subject}, version 1`)
    await routeTo(initiator, 'Head of Cr', /Demo Head of Credit/)
    await memoAction(initiator, memoUrl, 'Submit')
    await expect(memoStatus(initiator, 'In review')).toBeVisible()

    // The approver returns it, asking for the annex.
    await decide(page, memoUrl, 'Return', 'Please add the annex.')

    // The initiator uploads version 2, resubmits and writes a note.
    await initiator.goto(memoUrl)
    await expect(memoStatus(initiator, 'Returned')).toBeVisible()
    await initiator.getByLabel('Upload a new version').setInputFiles({
      name: 'memo.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docx(`${subject}, version 2 with the annex`),
    })
    await expect(initiator.getByText(/^Version 2 ·/)).toBeVisible()
    await memoAction(initiator, memoUrl, 'Resubmit')
    await initiator.getByRole('tab', { name: 'Note sheet' }).click()
    await initiator.getByRole('button', { name: 'Write a note' }).click()
    const write = initiator.getByRole('dialog', { name: 'Write a note' })
    await write.getByRole('textbox', { name: 'Note' }).click()
    await initiator.keyboard.type('The annex is attached to version 2.')
    await write.getByRole('button', { name: 'Post note' }).click()
    await expect(write).toBeHidden()
    await initiator.context().close()

    // News since the approver's return: their task is unread until they open the memo.
    expect(await unread(page, memoUrl)).toBe(true)

    // The approver opens it again: the card says what changed since the return.
    await app.visit(memoUrl)
    const card = page.getByRole('region', { name: 'Since you last looked' })
    await expect(card).toBeVisible()
    await expect(card.getByText(/, when you returned it$/)).toBeVisible()
    // The remark and the name are isolated (FSI … PDI), so a right-to-left one keeps its own direction.
    await expect(card.getByText(/^You asked: “.?Please add the annex\..?”$/)).toBeVisible()
    await expect(card.getByText(/^Resubmitted by .?Demo User.? · /)).toBeVisible()
    await expect(card.getByText('Document: version 1 → version 2')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Compare version 1 with version 2' })).toBeVisible()
    await expect(card.getByText('1 new note')).toBeVisible()
    expect(await unread(page, memoUrl)).toBe(false)
    await app.checkA11y()

    // Read opens the note sheet, where the initiator's note carries "New" and the approver's own return does not.
    await card.getByRole('button', { name: 'Read the new note' }).click()
    await expect(page.getByRole('tab', { name: 'Note sheet' })).toHaveAttribute('aria-selected', 'true')
    const note = page.getByRole('article').filter({ hasText: 'The annex is attached to version 2.' })
    await expect(note.getByText('New', { exact: true })).toBeVisible()
    const mine = page.getByRole('article').filter({ hasText: 'Please add the annex.' })
    await expect(mine).toBeVisible()
    await expect(mine.getByText('New', { exact: true })).toHaveCount(0)
    await app.checkA11y()

    // The next visit starts from this one: nothing changed since, so no card.
    const visited = page.waitForResponse((r) => r.url().endsWith('/visits') && r.request().method() === 'POST')
    await app.visit(memoUrl)
    expect((await visited).ok()).toBe(true)
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
    await expect(card).toHaveCount(0)
  })
})
