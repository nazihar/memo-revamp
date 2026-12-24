import type { Page } from '@playwright/test'
import type { MemoSignaturesView, MemoView } from '../../../src/api/generated/types.gen'
import { confirmIfAsked, demoSecret } from '../../auth'
import { drawSignature, expectLoaded } from '../../autograph'
import { convertsDocuments, memoAction, memoStatus } from '../../cycle'
import { openMemoAction } from '../../decide'
import { addApprover, saveApprovers, uploadWordFile } from '../../draft'
import { expect, test } from '../../fixtures'
import { checkPageA11y, MeetingApi } from '../../meetings'
import { newDraft, onePagePdf, publishedType } from '../../memo-updates'
import { pageAs } from '../../roles'

const TOTP = demoSecret('MEMO_DEMO_TOTP_SECRET')

/** Takes away [page]'s person's saved signature, so a journey starts without one. */
async function withoutSignature(page: Page): Promise<void> {
  await page.goto('/me/security')
  const card = page.getByRole('region', { name: 'Your signature' })
  const add = card.getByRole('button', { name: 'Add your signature' })
  await add.or(card.getByRole('button', { name: 'Remove' })).waitFor()
  if (await add.isVisible()) return
  await card.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
  await expect(add).toBeVisible()
}

/** A draft with a document and two approvers, the branch and the organisation administrators; its address. */
async function draftForTwo(page: Page, subject: string, type?: string): Promise<string> {
  const memoUrl = await newDraft(page, subject, type)
  await uploadWordFile(page, `${subject}, to be signed`)
  await addApprover(page, 'Demo Branch', /Demo Branch Admin/)
  await addApprover(page, 'Demo Org', /Demo Org Admin/)
  await saveApprovers(page)
  return memoUrl
}

/**
 * Signatures on a memo (feature updates, item 11): the places, the approvals that sign and the memo as it stands. The
 * approvers are administrators, whom no other journey asks to approve, so their saved signatures are this one's alone.
 * The pages need the document server; without one the places are chosen over an answered PDF, and the approvals run.
 */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a memo type that needs a signature: added while approving, then placed at once', async ({ page, browser }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now()).slice(-8)
    const type = `E2E signed ${stamp}`
    const admin = await pageAs(browser, 'tenantAdmin')
    await publishedType(admin, browser, type, async (settings) => {
      await settings.getByRole('radio', { name: 'A saved signature is required' }).check()
      await checkPageA11y(settings)
    })
    await admin.context().close()

    const memoUrl = await draftForTwo(page, `E2E to sign ${stamp}`, type)
    await memoAction(page, memoUrl, 'Submit')

    const first = await pageAs(browser, 'branchAdmin')
    await withoutSignature(first)
    await first.goto(memoUrl)
    await openMemoAction(first, 'Approve')
    const dialog = first.getByRole('dialog')
    const adding = dialog.getByRole('region', { name: 'Add your signature to approve' })
    await expect(adding).toContainText('This memo type needs one. It is saved for next time.')
    await checkPageA11y(first)
    const approve = dialog.getByRole('button', { name: 'Save and approve' })
    await approve.click()
    await expect(adding.getByRole('alert')).toHaveText('Draw your signature, or upload a picture of it.')
    await drawSignature(first, dialog)
    await approve.click()
    await confirmIfAsked(first, TOTP, first.getByText('Done.'))
    await expect(first.getByText('Done.')).toBeVisible()

    // It is saved for next time, and theirs is on the memo; the next approver has none yet.
    await first.goto('/me/security')
    await expectLoaded(first.getByRole('img', { name: 'Signature of Demo Branch Admin' }))
    await first.context().close()
    const id = memoUrl.split('/').pop() ?? ''
    const signed = await new MeetingApi(page).get<MemoSignaturesView>(`/memos/${id}/signatures`)
    expect(signed.signatures.map((s) => [s.state, s.hasPicture])).toEqual([
      ['SIGNED', true],
      ['WAITING', false],
    ])
  })

  test('places on the pages, the signature in the approve dialog, and the memo as it stands', async ({
    app,
    page,
    browser,
  }) => {
    test.skip(!(await convertsDocuments(page)), 'no document server here: the memo has no pages')
    test.setTimeout(300_000)
    const stamp = String(Date.now()).slice(-8)
    const memoUrl = await draftForTwo(page, `E2E signatures ${stamp}`)
    // The pages are made in the background; the draft then says no approver has a place.
    await expect(page.getByText(/^2 approvers have no place\. You can still submit/)).toBeVisible({ timeout: 90_000 })
    await app.checkA11y()
    await page.getByRole('link', { name: 'Choose the places' }).click()

    const who = page.getByRole('complementary', { name: 'Who signs' })
    const sheet = page.locator('[data-page="1"]')
    await expect(sheet.locator('canvas')).toBeVisible({ timeout: 60_000 })
    await app.checkA11y()
    // A click on the page places the first step and goes on to the next one.
    await sheet.click({ position: { x: 200, y: 300 } })
    await expect(page.getByRole('button', { name: /^Place of step 1,/ })).toBeVisible()
    await expect(who.getByRole('button', { name: /Now Demo Org Admin/ })).toHaveAttribute('aria-pressed', 'true')
    // The second by keyboard, then moved.
    await who.getByRole('button', { name: 'Put it on the page shown' }).press('Enter')
    const second = page.getByRole('button', { name: /^Place of step 2,/ })
    await expect(second).toBeFocused()
    const before = await second.boundingBox()
    await page.keyboard.press('Shift+ArrowUp')
    await expect.poll(async () => (await second.boundingBox())?.y ?? 0).toBeLessThan((before?.y ?? 0) - 10)
    // The first is dragged down the page.
    const placed = page.getByRole('button', { name: /^Place of step 1,/ })
    await placed.scrollIntoViewIfNeeded()
    const from = await placed.boundingBox()
    if (!from) throw new Error('the place is not on the page')
    await page.mouse.move(from.x + 40, from.y + 20)
    await page.mouse.down()
    await page.mouse.move(from.x + 80, from.y + 90, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => (await placed.boundingBox())?.y ?? 0).toBeGreaterThan(from.y + 50)
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    await app.checkA11y()
    // The second is taken off again: it goes on the added page.
    await second.click()
    await who.getByRole('button', { name: 'Take it off the page' }).click()
    await expect(who.getByRole('status')).toContainText('1 approver has no place.')
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByText(/^1 approver has no place\. You can still submit/)).toBeVisible()
    await memoAction(page, memoUrl, 'Submit')

    // The first approver has a saved signature and sees it before approving; the second has none.
    const first = await pageAs(browser, 'branchAdmin')
    await withoutSignature(first)
    await first.getByRole('button', { name: 'Add your signature' }).click()
    const pad = first.getByRole('dialog', { name: 'Your signature' })
    await drawSignature(first, pad)
    await pad.getByRole('button', { name: 'Save' }).click()
    await expect(pad).toBeHidden()
    await first.goto(memoUrl)
    await openMemoAction(first, 'Approve')
    const goes = first.getByRole('dialog').getByRole('region', { name: 'What goes on the memo' })
    await expectLoaded(goes.getByRole('img', { name: 'Signature of Demo Branch Admin' }))
    await checkPageA11y(first)
    await first.getByRole('dialog').getByRole('button', { name: 'Approve' }).click()
    await confirmIfAsked(first, TOTP, first.getByText('Done.'))
    await expect(first.getByText('Done.')).toBeVisible()
    await first.context().close()

    await app.visit(`${new URL(memoUrl).pathname}/document?mode=view`)
    await expectLoaded(page.locator('[data-page="1"]').getByRole('img', { name: 'Signature of Demo Branch Admin' }))
    await expect(page.getByRole('heading', { name: /^Signatures for / })).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: 'Waiting' })).toHaveCount(1)
    await app.checkA11y()

    // Locked now.
    await page.goto(`${memoUrl}/signatures`)
    await expect(page.getByText(/^The places are locked\./)).toBeVisible()

    const last = await pageAs(browser, 'orgAdmin')
    await withoutSignature(last)
    await last.goto(memoUrl)
    await openMemoAction(last, 'Approve')
    await expect(last.getByRole('dialog')).toContainText('You have no saved signature, so your printed name is used.')
    await last.getByRole('dialog').getByRole('button', { name: 'Approve' }).click()
    await confirmIfAsked(last, TOTP, last.getByText('Done.'))
    await last.context().close()
    await page.goto(memoUrl)
    await expect(memoStatus(page, 'Approved')).toBeVisible()
  })

  test('the places are chosen with the keyboard (the pages answered here)', async ({ app, page }) => {
    test.setTimeout(120_000)
    const memoUrl = await draftForTwo(page, `E2E places ${String(Date.now()).slice(-8)}`)
    const id = memoUrl.split('/').pop() ?? ''
    const memo = await new MeetingApi(page).get<MemoView>(`/memos/${id}`)
    const real = await new MeetingApi(page).get<MemoSignaturesView>(`/memos/${id}/signatures`)
    let now: MemoSignaturesView = { ...real, ready: true, documentVersionId: memo.document?.versionId ?? null }
    const sent: unknown[] = []
    await page.route(`**/api/v1/memos/${id}/signatures`, (route) => route.fulfill({ json: now }))
    await page.route('**/renditions/pdf', (route) =>
      route.fulfill({ contentType: 'application/pdf', body: onePagePdf('to be signed') }),
    )
    await page.route(`**/api/v1/memos/${id}/signature-places`, async (route) => {
      const body = route.request().postDataJSON() as { places: { slot: string; page: number; x: number; y: number }[] }
      sent.push(body)
      now = {
        ...now,
        signatures: real.signatures.map((s) => {
          const place = body.places.find((p) => p.slot === s.slot)
          return place ? { ...s, chosen: true, spot: { ...place, width: 0.3, height: 0.1 } } : s
        }),
      }
      await route.fulfill({ json: now })
    })
    await app.visit(`/memos/${id}/signatures`)
    const who = page.getByRole('complementary', { name: 'Who signs' })
    await expect(page.locator('[data-page="1"] canvas')).toBeVisible()
    await who.getByRole('button', { name: 'Put it on the page shown' }).press('Enter')
    const place = page.getByRole('button', { name: /^Place of step 1,/ })
    await expect(place).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    await expect.poll(() => sent.length).toBeGreaterThan(0)
    await expect(who.getByRole('status')).toContainText('1 approver has no place.')
    await app.checkA11y()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^E2E places/ })).toBeVisible()
  })
})
