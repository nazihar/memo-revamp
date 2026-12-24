import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../../auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../../cycle'
import { openMemoAction } from '../../decide'
import { docx } from '../../docx'
import { expect, test, type App } from '../../fixtures'
import { chooseMemoType } from '../../memo-type'
import { chooseLanguage } from '../../preferences'
import { pageAs } from '../../roles'
import { versionState } from '../../version'

/**
 * E11 T6, the memo gaps and E09-b on screen (`design.md §5`): the close with a remark through to the Closed page (How
 * it ended says "Closed by …" and quotes the remark), Back with you's "Details and approvers" read from `changedSinceReturn`, and the
 * minutes template's preview on a published committee type. Each page is checked with axe and the CSP fixture at 1440
 * and 390 px, in English and in Arabic.
 */

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

/**
 * [check] then axe at 1440 and 390 px, in English and then in Arabic (switched in the account menu, and back after).
 * [check] is given whether the page is in Arabic, for what it reads in each language.
 */
async function everyLook(page: Page, app: App, check: (arabic: boolean) => Promise<void>): Promise<void> {
  for (const arabic of [false, true]) {
    if (arabic) {
      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    }
    for (const size of WIDTHS) {
      await page.setViewportSize(size)
      await check(arabic)
      await app.checkA11y()
    }
  }
  await chooseLanguage(page, 'English')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
}

/** A General memo of Demo User's with one approver, the head of credit, submitted; its address. */
async function submitted(page: Page, subject: string): Promise<string> {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'General memo')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = page.url()
  await uploadDocument(page, `${subject}, version 1`)
  await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
  await memoAction(page, memoUrl, 'Submit')
  await expect(memoStatus(page, 'In review')).toBeVisible()
  return memoUrl
}

/** The head of credit takes [button] (Approve or Return) on the memo, with [remark] when given. */
async function headOfCredit(browser: Browser, memoUrl: string, button: string, remark?: string): Promise<void> {
  const head = await pageAs(browser, 'headCredit')
  await head.goto(memoUrl)
  await openMemoAction(head, button)
  const dialog = head.getByRole('dialog')
  if (remark) await dialog.getByRole('textbox', { name: /Remark/ }).fill(remark)
  await dialog.getByRole('button', { name: button }).click()
  await confirmIfAsked(head, demoSecret('MEMO_DEMO_TOTP_SECRET'), head.getByText('Done.'))
  await expect(head.getByText('Done.')).toBeVisible()
  await head.context().close()
}

test.describe('the memo gaps, as the initiator', () => {
  test.use({ role: 'user' })

  test('closed with a remark: the Closed page says "Closed by you" and quotes the remark', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const subject = `E2E closing remark ${String(Date.now())}`
    const remark = `Facility set up in core banking, ${subject}. Nothing left to do on this memo.`
    const memoUrl = await submitted(page, subject)
    await headOfCredit(browser, memoUrl, 'Approve')

    // The initiator closes the approved memo with a remark, from When the work is done.
    await app.visit(memoUrl)
    await expect(memoStatus(page, 'Approved')).toBeVisible()
    await page
      .getByRole('region', { name: 'When the work is done' })
      .getByRole('button', { name: 'Close memo' })
      .click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: /Closing remark/ }).fill(remark)
    // The dialog's own Close (its submit), not the X in its corner that is named Close too.
    await dialog.locator('button[type="submit"]', { hasText: 'Close' }).click()
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.').first())
    await expect(page.getByText('Done.').first()).toBeVisible()

    await app.visit(memoUrl)
    await everyLook(page, app, async (arabic) => {
      await expect(memoStatus(page, arabic ? 'مغلقة' : 'Closed')).toBeVisible()
      const how = page.getByRole('region', { name: arabic ? 'كيف انتهت' : 'How it ended' })
      await expect(how).toContainText(arabic ? 'أغلقها أنت، Demo User' : 'Closed by you, Demo User')
      await expect(how.getByText(remark)).toBeVisible()
    })
  })

  test('returned: Back with you ticks "Details and approvers" after the details change, not after an upload', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const subject = `E2E changed since return ${String(Date.now())}`
    const memoUrl = await submitted(page, subject)
    await headOfCredit(browser, memoUrl, 'Return', 'Please add the annex and say so in the subject.')

    const details = (arabic: boolean) =>
      page
        .getByRole('region', { name: arabic ? 'عادت إليك' : 'Back with you' })
        .getByRole('listitem')
        .filter({ hasText: arabic ? 'التفاصيل والمعتمدون' : 'Details and approvers' })

    // An upload only: the document is ticked, the details are not.
    await app.visit(memoUrl)
    await expect(memoStatus(page, 'Returned')).toBeVisible()
    await page.getByLabel('Upload a new version').setInputFiles({
      name: 'memo.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docx(`${subject}, version 2 with the annex`),
    })
    await expect(page.getByText(/^Version 2 ·/)).toBeVisible()
    await app.visit(memoUrl)
    await expect(details(false)).toContainText('(not changed)')

    // The subject is edited: now the details are ticked.
    // The `Returned` board: Edit sits on the Details card (the type has no other details, so it names the subject).
    await page.getByRole('region', { name: 'Details' }).getByRole('button', { name: 'Edit' }).click()
    const sheet = page.getByRole('dialog', { name: 'Edit details' })
    await sheet.getByRole('textbox', { name: /Subject/ }).fill(`${subject}, with the annex`)
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet).toBeHidden()

    await app.visit(memoUrl)
    await everyLook(page, app, async (arabic) => {
      // On a phone the author's returned memo has no right column, so no Back with you (the `Returned` board).
      if ((page.viewportSize()?.width ?? 0) < 640) return
      await expect(details(arabic)).toContainText(arabic ? '(تغيّر)' : '(changed)')
      await expect(details(arabic)).not.toContainText(arabic ? '(لم يتغيّر)' : '(not changed)')
    })
  })
})

test.describe('the minutes template preview (E09-b)', () => {
  test.use({ role: 'tenantAdmin' })

  test('opens from the Minutes tab of a published committee type, with no "made from a draft" sentence', async ({
    app,
    page,
  }) => {
    test.setTimeout(120_000)
    const types = await page.request.get('/api/v1/admin/forum-types')
    expect(types.ok()).toBe(true)
    const type = ((await types.json()) as { id: string; active: boolean; publishedVersion?: number | null }[]).find(
      (t) => t.active && t.publishedVersion,
    )
    expect(type, 'a committee type with a published version').toBeDefined()
    const typeUrl = `/admin/committee-types/${type!.id}?version=${String(type!.publishedVersion)}`

    await app.visit(typeUrl)
    await expect(versionState(page)).toHaveText('Published')
    await everyLook(page, app, async (arabic) => {
      await page.getByRole('tab', { name: arabic ? 'المحضر' : 'Minutes' }).click()
      await expect(page.getByText(/A sample preview is made from a draft/)).toHaveCount(0)
      const preview = page.getByRole('button', {
        name: arabic ? 'معاينة باجتماع نموذجي' : 'Preview with a sample meeting',
      })
      // The server fills the published version's own template: answered, not refused (E11 T3).
      const filled = page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().endsWith('/minutes-template/preview'),
      )
      await preview.click()
      expect((await filled).status()).toBe(200)
      const viewer = page.getByRole('dialog')
      await expect(viewer).toBeVisible()
      await app.checkA11y()
      await viewer.getByRole('button', { name: arabic ? /^العودة إلى نوع/ : /^Back to the committee type/ }).click()
      await expect(viewer).toBeHidden()
      await expect(preview).toBeFocused()
    })
  })
})
