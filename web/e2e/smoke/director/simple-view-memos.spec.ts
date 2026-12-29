import { confirmIfAsked, demoSecret } from '../../auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../../cycle'
import { expectDirectorFrame } from '../../director'
import { expect, test } from '../../fixtures'
import { chooseMemoType } from '../../memo-type'
import { pageAs } from '../../roles'

/**
 * A memo waiting for someone in Simple view (item 34 of the owner's list): Demo User sends a memo to Demo Board Member,
 * whose Home says it waits. Open shows the memo in Full view with the band; Back to simple view goes Home. Once it is
 * approved, Home no longer asks for it.
 */
test.use({ role: 'boardMember', viewport: { width: 1280, height: 800 } })

test('a memo to approve waits on Home in Simple view, and is gone once approved', async ({ app, page, browser }) => {
  test.setTimeout(240_000)
  const subject = `E2E simple view ${String(Date.now())}`
  const sender = await pageAs(browser, 'user')
  await sender.goto('/memos/new')
  await chooseMemoType(sender, 'General memo')
  await sender.getByLabel('Subject').fill(subject)
  await sender.getByRole('button', { name: 'Create draft' }).click()
  await expect(sender.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = sender.url()
  await uploadDocument(sender, subject)
  await routeTo(sender, 'Board Mem', /Demo Board Member/)
  await memoAction(sender, memoUrl, 'Submit')
  await expect(memoStatus(sender, 'In review')).toBeVisible()
  await sender.context().close()

  await app.visit('/')
  await expectDirectorFrame(page)
  const waiting = page.getByRole('list', { name: 'Waiting for you' })
  const open = waiting.getByRole('link', { name: `Open the memo ${subject}`, exact: true })
  await expect(waiting.getByText(`Approve the memo: ${subject}`)).toBeVisible()
  await app.checkA11y()

  // The memo opens in Full view, one press from Home.
  const heading = page.getByRole('heading', { level: 1, name: subject })
  const band = page.getByRole('region', { name: 'This page is part of the full view.' })
  const back = band.getByRole('button', { name: 'Back to simple view', exact: true })
  await open.click()
  await expect(heading).toBeVisible()
  await back.click()
  await expectDirectorFrame(page)

  await open.click()
  await expect(heading).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: 'Approve', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /^Approve / })
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), () => dialog.isHidden())
  await expect(dialog).toBeHidden()

  await app.visit('/')
  await expectDirectorFrame(page)
  await expect(page.getByRole('region', { name: 'Waiting for you' }).getByRole('progressbar')).toHaveCount(0)
  await expect(open).toHaveCount(0)
})
