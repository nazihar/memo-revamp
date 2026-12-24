import { convertsDocuments, routeTo } from '../../cycle'
import { draftStep } from '../../draft'
import { expect, test } from '../../fixtures'
import { newDraft } from '../../memo-updates'

/**
 * Write the memo in the browser when its type has no template (item 1): one click makes a headed Word document and
 * opens it in the editor. It needs the document server, so the journey runs nightly and on dev; without one the draft
 * offers the upload only.
 */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a type without a template offers to write it in the browser, beside the upload', async ({ app, page }) => {
    test.skip(!(await convertsDocuments(page)), 'no document server here')
    test.setTimeout(180_000)
    const subject = `E2E written here ${String(Date.now())}`
    const memoUrl = await newDraft(page, subject)
    const step = draftStep(page, 'Document')
    await expect(step.getByLabel(/Upload your own Word file$/)).toBeAttached()
    await app.checkA11y()
    await step.getByRole('button', { name: /^Write it in the browser/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^Editing/ })).toBeVisible()
    const editor = page.frameLocator('iframe[name="frameEditor"]')
    await expect(editor.locator('#id_viewer, #editor_sdk').first()).toBeVisible({ timeout: 90_000 })
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible({ timeout: 60_000 })
    await expect(draftStep(page, 'Document').getByText(/^Version 1 ·/)).toBeVisible()
    await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
    expect(page.url()).toBe(memoUrl)
  })

  test('without a document server the draft offers the upload only', async ({ app, page }) => {
    test.skip(await convertsDocuments(page), 'this stack writes in the browser')
    await newDraft(page, `E2E upload only ${String(Date.now())}`)
    const step = draftStep(page, 'Document')
    await expect(step.getByLabel(/Upload your own Word file$/)).toBeAttached()
    await expect(step.getByRole('button', { name: /^Write it in the browser/ })).toHaveCount(0)
    await app.checkA11y()
  })
})
