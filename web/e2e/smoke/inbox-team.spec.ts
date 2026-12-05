import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { docx } from '../docx'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { pageAs } from '../roles'
import { pickInDirectory } from '../picker'

/**
 * The team view and bulk actions (Phase 3 E05 test plan T8, flow I): the head of credit starts a memo for Demo User, who
 * sits in Retail Credit under them; the head finds Demo User's task in the Team tab with the Person filter (kept in the
 * address, redesign E04 T8) and reassigns it to the head of finance with a reason and a step-up; the head of finance
 * then has it. Then a memo goes to the credit desk
 * (a queue of the head of credit and the director): the head claims and releases it in bulk from My tasks, with a
 * result for the selection. Decisions are never offered in bulk. Each run writes new memos.
 */
function toolbar(page: Page) {
  return page.getByRole('toolbar', { name: 'Actions' })
}

/** Creates a draft of [type] with its document, then routes and submits it; returns the memo's address. */
async function sendMemo(page: Page, subject: string, type: string, approver?: { search: string; name: RegExp }) {
  await page.goto('/memos/new')
  await chooseMemoType(page, type)
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const url = page.url()
  await page.getByLabel('Upload the document').setInputFiles({
    name: 'memo.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(subject),
  })
  await expect(page.getByText(/^Version 1 ·/)).toBeVisible()
  if (approver) {
    await pickInDirectory(page.getByLabel('Approver', { exact: true }), approver.search, approver.name)
    await page.getByRole('button', { name: 'Add approver' }).click()
    await page.getByRole('button', { name: 'Save approvers' }).click()
    await expect(page.getByText('Approvers saved.')).toBeVisible()
  }
  await toolbar(page).getByRole('button', { name: 'Submit' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
  return url
}

test.describe('as the head of credit', () => {
  test.use({ role: 'headCredit' })

  test("finds a team member's task in the Team tab by due time and reassigns it", async ({ app, page, browser }) => {
    test.setTimeout(180_000)
    const subject = `E2E team ${String(Date.now())}`
    await sendMemo(page, subject, 'General memo', { search: 'Demo Us', name: /Demo User/ })

    await app.visit('/inbox?tab=team')
    await expect(page.getByRole('tab', { name: 'Team', selected: true })).toBeVisible()
    // The server's counts, above the table (redesign E04 T8).
    await expect(page.getByText(/^\d+ tasks? · \d+ overdue · overdue first, then by due time$/)).toBeVisible()
    // Demo User's tasks only: the Person filter, kept in the address.
    await page.getByRole('button', { name: 'Person', exact: true }).click()
    const filter = page.getByRole('dialog', { name: 'Person' })
    await pickInDirectory(filter.getByRole('combobox', { name: 'Person' }), 'Demo Us', /Demo User/)
    await expect(page).toHaveURL(/[?&]person=[\w-]+/)
    const person = page.getByRole('button', { name: 'Person: Demo User' })
    await expect(person).toBeVisible()
    const row = page
      .getByRole('table', { name: 'Team' })
      .getByRole('row')
      .filter({ has: page.getByRole('link', { name: subject }) })
    await expect(row).toBeVisible()
    // The holder (a General memo's route step has no name or due time).
    await expect(row.getByText('Demo User', { exact: true })).toBeVisible()
    await app.checkA11y()
    await page.reload()
    await expect(person).toBeVisible()
    await expect(row).toBeVisible()

    await row.getByRole('checkbox', { name: /^Select / }).check()
    await page.getByRole('toolbar', { name: 'Bulk actions' }).getByRole('button', { name: 'Reassign…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Reassign the selected tasks' })
    await pickInDirectory(dialog.getByRole('combobox', { name: 'New person' }), 'Head of Fin', /Demo Head of Finance/)
    await dialog.getByLabel('Reason').fill('Demo User is on leave this week')
    await dialog.getByRole('button', { name: 'Reassign' }).click()
    // Step-up is asked unless the head confirmed it was them in the last 30 minutes.
    const done = page.getByRole('status').filter({ hasText: /^1 reassigned$/ })
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), done)
    await expect(done).toBeVisible()
    await expect(page.getByRole('link', { name: subject })).toHaveCount(0)

    const finance = await pageAs(browser, 'headFinance')
    await finance.goto('/inbox?sort=due')
    await expect(finance.getByRole('link', { name: subject })).toBeVisible()
    await finance.context().close()
  })
})

test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('the head of credit claims and releases a credit-desk task in bulk', async ({ page, browser }) => {
    test.setTimeout(180_000)
    const subject = `E2E bulk ${String(Date.now())}`
    await sendMemo(page, subject, 'Credit under authority')

    const head = await pageAs(browser, 'headCredit')
    // Newest first, so the new task is on the first batch whatever else the head holds.
    await head.goto('/inbox?sort=newest')
    const row = head
      .getByRole('table', { name: 'My tasks' })
      .getByRole('row')
      .filter({ has: head.getByRole('link', { name: subject }) })
    await expect(row).toBeVisible()
    await row.getByRole('checkbox', { name: /^Select / }).check()
    const bar = head.getByRole('toolbar', { name: 'Bulk actions' })
    // Watch, Claim and Release, never a decision.
    await expect(bar.getByRole('button', { name: /Approve|Reject|Recommend/ })).toHaveCount(0)
    await bar.getByRole('button', { name: 'Claim' }).click()
    await expect(head.getByRole('status').filter({ hasText: /^1 claimed$/ })).toBeVisible()

    // The head now holds the desk task alone; it stays in their inbox and goes back to the desk in bulk.
    await head.reload()
    await row.getByRole('checkbox', { name: /^Select / }).check()
    await bar.getByRole('button', { name: 'Release' }).click()
    await expect(head.getByRole('status').filter({ hasText: /^1 released$/ })).toBeVisible()
    await head.context().close()
  })
})
