import { docx } from '../docx'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'

/**
 * In-browser editing (E02 test plan, T5): the initiator opens the memo's document in ONLYOFFICE under `/office/`,
 * types, presses Done, and the save lands as version 2. Needs the document server (the `documents` profile or the full
 * local stack); the PR stack has none, so the test skips itself there and runs nightly and on dev.
 */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a document edited in the browser comes back as a new version', async ({ app, page }) => {
    const editing = await page.request.get('/api/v1/files/editing')
    test.skip(!editing.ok() || !((await editing.json()) as { enabled: boolean }).enabled, 'no document server here')
    test.setTimeout(180_000)

    const subject = `E2E edit ${String(Date.now())}`
    await app.visit('/memos/new')
    await page.getByLabel('Subject').fill(subject)
    // A type without a template, so the memo starts with no document (the demo's Credit facility starts from one).
    await chooseMemoType(page, 'General memo')
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await page.getByLabel('Upload the document').setInputFiles({
      name: 'memo.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docx('Version 1'),
    })
    await expect(page.getByText(/^Version 1 ·/)).toBeVisible()

    await page.getByRole('link', { name: 'Edit in the browser' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^Editing/ })).toBeVisible()
    // The Document board (redesign E05 T9): the version line and the note on saving.
    await expect(page.getByText('memo.docx · version 1 · your changes become version 2')).toBeVisible()
    await expect(page.getByRole('note')).toContainText('Closing saves them as version 2.')
    // The editor runs in a same-origin frame; its canvas takes keystrokes once the document has loaded.
    const editor = page.frameLocator('iframe[name="frameEditor"]')
    await expect(editor.locator('#id_viewer, #editor_sdk').first()).toBeVisible({ timeout: 90_000 })
    await editor.locator('#editor_sdk').click()
    await page.keyboard.type(' edited in the browser')
    // Typed text reaches the document server before closing.
    await page.waitForTimeout(3_000)

    await expect(page.getByText('All changes saved')).toBeVisible({ timeout: 30_000 })
    // Done closes the editor and waits for the save to land before going back.
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText(/^Version 2 ·/)).toBeVisible()
  })
})
