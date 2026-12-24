import { memoStatus, routeTo } from '../../cycle'
import { draftStep, uploadWordFile } from '../../draft'
import { expect, test } from '../../fixtures'
import { newDraft, pdfFile, publishedType } from '../../memo-updates'
import { pageAs } from '../../roles'

/**
 * What is missing is said before the submit form opens (item 13): a type that needs an attachment has it as a step of
 * the draft, with the administrator's note; Submit takes the author to what is missing, each said beside its part, and
 * the form opens only when nothing is.
 */
test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('a draft missing its document, attachment and approver says so beside each, before the form', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const stamp = String(Date.now())
    const type = `E2E attached ${stamp}`
    await publishedType(page, browser, type, async (admin) => {
      await admin.getByRole('checkbox', { name: 'Attachments are required' }).check()
      await admin.getByRole('textbox', { name: /^At least/ }).fill('1')
      await admin.getByRole('textbox', { name: /^What to attach/ }).fill('The signed quotation')
      await app.checkA11y()
    })

    const author = await pageAs(browser, 'user')
    await newDraft(author, `E2E missing things ${stamp}`, type)
    const attachments = author.getByRole('region', { name: /^Attachments \((done|to do)\)$/ })
    await expect(attachments).toContainText('0 of 1 added')
    await expect(attachments).toContainText('Needed: The signed quotation')

    const submit = author.getByRole('button', { name: 'Submit for approval' })
    await submit.click()
    const documentProblem = draftStep(author, 'Document').getByRole('alert')
    await expect(documentProblem).toContainText('Add the document before you submit.')
    await expect(draftStep(author, 'Document')).toBeFocused()
    await expect(attachments.getByRole('alert')).toContainText(
      'This memo type needs 1 attachment before you submit. None is added.',
    )
    await expect(draftStep(author, 'Approvers').getByRole('alert')).toContainText(
      'Add at least one approver before you submit.',
    )
    await expect(author.getByRole('dialog')).toHaveCount(0)

    // Each put right; the next press opens the form.
    await uploadWordFile(author, 'The branch’s new furniture')
    if ((await attachments.getByLabel('Add attachments').count()) === 0) {
      await attachments.getByRole('button', { name: 'Add attachments' }).click()
    }
    await attachments.getByLabel('Add attachments').setInputFiles(pdfFile('quotation.pdf'))
    await expect(attachments.getByRole('button', { name: 'Preview quotation.pdf' })).toBeVisible()
    await expect(attachments.getByRole('heading', { name: 'Attachments (done)' })).toBeVisible()
    await submit.click()
    await expect(draftStep(author, 'Approvers')).toBeFocused()
    await expect(draftStep(author, 'Approvers').getByRole('alert')).toBeVisible()
    await expect(author.getByRole('dialog')).toHaveCount(0)
    await routeTo(author, 'Head of Cr', /Demo Head of Credit/)
    await submit.click()
    await author.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
    await expect(memoStatus(author, 'In review')).toBeVisible()
    await author.context().close()
  })
})
