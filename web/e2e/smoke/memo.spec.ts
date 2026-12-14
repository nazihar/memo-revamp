import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { docx } from '../docx'
import { openMemoAction } from '../decide'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { pageAs } from '../roles'
import { addApprover } from '../draft'

/**
 * The first-slice journey (E01 test plan, T10; D1 scenario): create → upload → route → submit → return → version 2 →
 * resubmit → round 2 → approve → Approved, across three people, plus the admin's reassignment screen. Each run writes a
 * new memo, so it does not depend on the seeded ones.
 */
async function upload(page: Page, label: string, text: string) {
  await page.getByLabel(label).setInputFiles({
    name: 'memo.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(text),
  })
}

/** The memo's status badge (the history also names actions such as "Returned"). */
function status(page: Page, text: string) {
  return page.locator('[data-tone]', { hasText: text })
}

async function act(page: Page, memoUrl: string, button: string, remark?: string) {
  await page.goto(memoUrl)
  await openMemoAction(page, button)
  const dialog = page.getByRole('dialog')
  if (remark) await dialog.getByRole('textbox', { name: /Remark/ }).fill(remark)
  await dialog.getByRole('button', { name: button }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
}

test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a memo goes through a return and a second round to approval', async ({ app, page, browser }) => {
    const subject = `E2E memo ${String(Date.now())}`
    await app.visit('/memos/new')
    await page.getByLabel('Subject').fill(subject)
    // The demo has a second type, Credit facility, whose workflow names every step (E03): this journey builds a route.
    await chooseMemoType(page, 'General memo')
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    const memoUrl = page.url()
    await app.checkA11y()

    await upload(page, 'Upload a Word file', 'Version 1')
    await expect(page.getByText(/^Version 1 ·/)).toBeVisible()
    for (const [search, name] of [
      ['Head of Cr', /Demo Head of Credit/],
      ['Director', /Demo Director/],
    ] as const) {
      await addApprover(page, search, name)
    }
    await page.getByRole('button', { name: 'Save approvers' }).click()
    await expect(page.getByText('Approvers saved.')).toBeVisible()
    await act(page, memoUrl, 'Submit')
    await expect(status(page, 'In review')).toBeVisible()

    const head = await pageAs(browser, 'headCredit')
    await act(head, memoUrl, 'Return', 'Please add the annex.')

    await page.goto(memoUrl)
    await expect(status(page, 'Returned')).toBeVisible()
    // Why it came back says who returned it, where, and their remark (the `Returned` board, 2026-12-13).
    const why = page.getByRole('region', { name: 'Why it came back' })
    await expect(why).toContainText(/Returned to you by Demo Head of Credit/)
    await expect(why).toContainText(/Step 1 of 2 · /)
    await expect(why).toContainText('Please add the annex.')
    await upload(page, 'Upload a new version', 'Version 2 with the annex')
    await expect(page.getByText(/^Version 2 ·/)).toBeVisible()
    await expect(page.getByRole('region', { name: 'Document' }).getByText('Changed', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compare with version 1' })).toBeVisible()
    await act(page, memoUrl, 'Resubmit')
    // The history by round is on the note sheet, its own tab (redesign E05 §4.3).
    await page.getByRole('tab', { name: 'Note sheet' }).click()
    await expect(page.getByText('Earlier round: its approvals no longer count')).toBeVisible()

    await act(head, memoUrl, 'Approve')
    const director = await pageAs(browser, 'director')
    await act(director, memoUrl, 'Approve')

    await page.goto(memoUrl)
    await expect(status(page, 'Approved')).toBeVisible()
    // How it ended leads the page, and the Overview holds the round as it went (the `Approved` board).
    const approved = page.getByRole('region', { name: 'How it ended' })
    await expect(approved).toHaveAttribute('data-outcome', 'ok')
    await expect(approved).toContainText(/^Approved by Demo Director/)
    await expect(approved).toContainText(/2 of 2 approvers · 2 rounds · /)
    await expect(page.getByRole('region', { name: 'Approvals' })).toContainText('Round 2, as it went')
    await app.checkA11y()
  })
})

test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('open tasks waiting for reassignment are listed with a reassign action', async ({ app, page }) => {
    await app.visit('/admin/workflow/tasks')
    await expect(page.getByRole('heading', { level: 1, name: 'Open tasks' })).toBeVisible()
    // Redesign E07 T3: the admin list, its tabs with the server's counts, blocked first; each row's ⋯ has Reassign.
    await expect(page.getByRole('tab', { name: /^All open tasks/ })).toHaveAttribute('aria-selected', 'true')
    const table = page.getByRole('table', { name: 'Open workflow tasks' })
    await expect(table.or(page.getByText('No task is open.'))).toBeVisible()
    if (await table.isVisible()) {
      await table
        .getByRole('button', { name: /^Actions for / })
        .first()
        .click()
      await expect(page.getByRole('menuitem', { name: 'Reassign' })).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
    }
    await page.getByRole('tab', { name: /^Waiting for reassignment/ }).click()
    await expect(table.or(page.getByText('No task matches.'))).toBeVisible()
    await app.checkA11y()
  })
})
