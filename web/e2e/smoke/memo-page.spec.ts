import type { Page } from '@playwright/test'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../cycle'
import { addApprover, saveApprovers } from '../draft'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { chooseLanguage, chooseTheme } from '../preferences'
import { pageAs } from '../roles'

/**
 * The memo page frame (redesign E05 T7, design §4): the header, the five tabs in the address, the right column, the
 * phone layouts and the missing state, in light, dark and Arabic, with axe and the CSP fixture on every visit. T11–T19
 * append their pages here.
 */

/** A General memo with one approver (the head of credit), submitted; its address. */
async function memoInReview(page: Page, subject: string): Promise<string> {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'General memo')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = page.url()
  await uploadDocument(page, subject)
  await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
  await memoAction(page, memoUrl, 'Submit')
  await expect(memoStatus(page, 'In review')).toBeVisible()
  return memoUrl
}

function tabs(page: Page) {
  return page.getByRole('tablist', { name: 'Parts of the memo' })
}

test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a memo in review: header, tabs in the address, right column; then returned, on a phone', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(150_000)
    const subject = `E2E memo page ${String(Date.now())}`
    const memoUrl = await memoInReview(page, subject)

    // 1280 px: the header, the five tabs, and the right column beside them.
    await app.visit(memoUrl)
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Back to Inbox' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Watch/ })).toHaveAttribute('aria-pressed', /true|false/)
    // Each tab with its count where it has one (T17).
    await expect(tabs(page).getByRole('tab')).toHaveText([
      'Overview',
      /^Note sheet/,
      /^Attachments/,
      /^Linked memos/,
      'History',
    ])
    const aside = page.getByRole('complementary', { name: 'Status and people' })
    const main = await tabs(page).boundingBox()
    const side = await aside.boundingBox()
    expect(side!.x).toBeGreaterThan(main!.x + main!.width - 1)

    // The tab is in the address and survives a reload.
    await tabs(page).getByRole('tab', { name: 'Note sheet' }).click()
    await expect(page).toHaveURL(/[?&]tab=notes/)
    await page.reload()
    await expect(tabs(page).getByRole('tab', { name: 'Note sheet' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('button', { name: 'Write a note' })).toBeVisible()
    await app.checkA11y()

    await chooseTheme(page, 'Dark')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await app.checkA11y()
    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('tab', { name: 'سجل الملاحظات' })).toBeVisible()
    await app.checkA11y()
    await chooseLanguage(page, 'English')
    await chooseTheme(page, 'System')

    // 390 px in review: one column, the tabs as pills.
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit(memoUrl)
    await expect(tabs(page)).toHaveAttribute('data-look', 'pills')
    await app.checkA11y()

    // Returned: on a phone, rows that open each part with "Back to the memo".
    const head = await pageAs(browser, 'headCredit')
    await head.goto(memoUrl)
    await head.getByRole('toolbar', { name: 'Actions' }).getByRole('button', { name: 'Return' }).click()
    await head
      .getByRole('dialog')
      .getByRole('textbox', { name: /Remark/ })
      .fill('Please add the annex.')
    await head.getByRole('dialog').getByRole('button', { name: 'Return' }).click()
    await expect(head.getByText('Done.')).toBeVisible()
    await head.context().close()

    await app.visit(memoUrl)
    await expect(memoStatus(page, 'Returned')).toBeVisible()
    await expect(page.getByRole('tablist')).toHaveCount(0)
    const rows = page.getByRole('navigation', { name: 'More about this memo' })
    await expect(rows.getByRole('link')).toHaveText([/^Note sheet/, /^Attachments/, /^Linked memos/, /^History/])
    // Each row with its summary (T17, design §4.5).
    await expect(rows.getByRole('link', { name: 'Attachments' })).toHaveAccessibleDescription(/^(No files|\d+ files?)$/)
    await expect(rows.getByRole('link', { name: 'History' })).toHaveAccessibleDescription(/^Returned /)
    await app.checkA11y()
    await rows.getByRole('link', { name: 'Note sheet' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Note sheet' })).toBeVisible()
    await expect(page.getByText('Please add the annex.')).toBeVisible()
    await app.checkA11y()
    await page.getByRole('link', { name: 'Back to the memo' }).click()
    await expect(rows).toBeVisible()
  })

  test('a memo that does not exist reads the same as one the person may not see', async ({ app, page }) => {
    await app.visit('/memos/00000000-0000-7000-8000-000000000000')
    await expect(
      page.getByRole('heading', { level: 1, name: 'This memo does not exist, or you cannot see it.' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to Inbox' })).toBeVisible()
    await chooseTheme(page, 'Dark')
    await app.checkA11y()
    await chooseTheme(page, 'System')
  })
})

/**
 * The new memo page and Edit details (redesign E05 T10, design §10.2–§10.3): the kit's form page with the type first,
 * the steps beside it from 1024 px and under it on a phone, in light, dark and Arabic; Edit details as a side sheet.
 */
test.describe('a new memo (T10)', () => {
  test.use({ role: 'user' })

  test('"Required." under Subject with the focus there, the steps beside the form; Edit details as a side sheet', async ({
    app,
    page,
  }) => {
    test.setTimeout(120_000)
    await app.visit('/memos/new')
    await expect(page.getByRole('heading', { level: 1, name: 'New memo' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Back to Inbox' })).toBeVisible()
    const steps = page.getByRole('complementary', { name: 'From draft to decision' })
    await expect(steps.getByRole('listitem')).toHaveCount(4)
    await expect(
      page.getByRole('group', { name: /^Memo type/ }).or(page.getByRole('combobox', { name: 'Memo type' })),
    ).toBeVisible()

    // Nothing typed: the kit's rhythm, the button never disabled.
    await page.getByRole('button', { name: 'Create draft' }).click()
    const subject = page.getByRole('textbox', { name: /Subject/ })
    await expect(page.getByText('Required.')).toBeVisible()
    await expect(subject).toBeFocused()
    await expect(subject).toHaveAttribute('aria-invalid', 'true')
    const form = await subject.boundingBox()
    const side = await steps.boundingBox()
    expect(side!.x).toBeGreaterThan(form!.x + form!.width - 1)
    await app.checkA11y()

    await chooseTheme(page, 'Dark')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await app.checkA11y()
    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { level: 2, name: 'من المسودة إلى القرار' })).toBeVisible()
    await app.checkA11y()
    await chooseLanguage(page, 'English')
    await chooseTheme(page, 'System')

    // 390 px: one column, the steps after the form.
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit('/memos/new')
    const create = await page.getByRole('button', { name: 'Create draft' }).boundingBox()
    const below = await steps.boundingBox()
    expect(below!.y).toBeGreaterThan(create!.y)
    await app.checkA11y()

    // A draft, then Edit details: a side sheet with the subject as it is.
    await page.setViewportSize({ width: 1280, height: 900 })
    const title = `E2E new memo page ${String(Date.now())}`
    await chooseMemoType(page, 'General memo')
    await subject.fill(title)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await page.getByRole('button', { name: 'Edit details' }).click()
    const sheet = page.getByRole('dialog', { name: 'Edit details' })
    await expect(sheet.getByRole('textbox', { name: /Subject/ })).toHaveValue(title)
    await expect(sheet.getByRole('combobox', { name: /Memo type/ })).toBeVisible()
    await app.checkA11y()
    await sheet.getByRole('button', { name: 'Cancel' }).click()
    await expect(sheet).toBeHidden()
  })
})

test.describe('the draft (T18)', () => {
  test.use({ role: 'user' })

  test('stacked sections and the readiness checklist: Submit points at what is left, then submits', async ({
    app,
    page,
  }) => {
    test.setTimeout(120_000)
    const title = `E2E draft page ${String(Date.now())}`
    await app.visit('/memos/new')
    await chooseMemoType(page, 'General memo')
    await page.getByRole('textbox', { name: /Subject/ }).fill(title)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const memoUrl = page.url()

    // No tabs on a draft: the sections are stacked, and the checklist counts what is left.
    await expect(page.getByRole('tablist')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Document' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Approvers' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Optional' })).toBeVisible()
    const checklist = page.getByRole('list', { name: '2 things before you submit' })
    await expect(checklist).toBeVisible()
    await expect(page.getByText('Only you and your co-authors can see this draft.')).toBeVisible()
    await app.checkA11y()

    // Not ready: Submit stays enabled and takes the focus to the list.
    await page.getByRole('button', { name: 'Submit for approval' }).click()
    await expect(checklist).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await uploadDocument(page, title)
    await expect(page.getByRole('list', { name: '1 thing before you submit' })).toBeVisible()
    await addApprover(page, 'Head of Cr', /Demo Head of Credit/)
    // Added, not saved: the unsaved bar, and the checklist asks for the save.
    const approvers = page.getByRole('region', { name: 'Approvers' })
    await expect(approvers.getByText('Unsaved changes')).toBeVisible()
    await expect(page.getByText('Save your changes to the approvers')).toBeVisible()
    await app.checkA11y()
    await saveApprovers(page)
    await expect(page.getByRole('list', { name: 'Ready to submit' })).toBeVisible()
    await expect(page.getByText('Goes to Demo Head of Credit first.')).toBeVisible()

    await memoAction(page, memoUrl, 'Submit')
    await expect(memoStatus(page, 'In review')).toBeVisible()
  })
})
