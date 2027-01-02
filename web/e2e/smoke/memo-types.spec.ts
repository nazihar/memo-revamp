import { dhaka } from '../actions'
import { expect, test } from '../fixtures'
import { chooseMemoType, publishMemoType } from '../memo-type'
import { pageAs } from '../roles'
import { addApprover, fillDetails, uploadWordFile } from '../draft'
import { versionState } from '../version'

/**
 * The Phase 3 E01 journey (test plan, T8): an administrator builds a memo type with a required amount and a `TA-` number
 * format on its own series; a second administrator publishes it with a step-up; a user raises a memo of it, whose
 * details read back formatted, and submitting it gives the first number of the series. Each run uses a new series.
 */
test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('builds a memo type with details and a number format; once approved, a memo of it is numbered on submit', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const stamp = String(Date.now())
    const typeName = `E2E typed ${stamp}`
    const series = `e2e-${stamp}`
    // Each run's own prefix: two series that can print the same numbers are refused (ADR-0044), and a stack keeps the
    // types of earlier runs and browsers.
    const prefix = `TA${stamp.slice(-6)}-`
    // The year the server numbers in: the demo organisation's, whose day begins six hours before the browser's (UTC).
    const first = `${prefix}${dhaka(0).slice(0, 4)}-00001`

    await app.visit('/admin/memo-types')
    await page.getByRole('button', { name: 'New memo type' }).click()
    const create = page.getByRole('dialog')
    await create.getByLabel('Name', { exact: true }).fill(typeName)
    await create.getByLabel('Code', { exact: true }).fill(`T${stamp.slice(-8)}`)
    await create.getByRole('button', { name: 'Create draft' }).click()
    await expect(versionState(page, 1)).toHaveText('Draft')
    const typeUrl = page.url()

    // A required amount, used in workflow rules; the preview shows it as authors will.
    await page.getByRole('tab', { name: 'Form' }).click()
    await page.getByRole('button', { name: 'Add field' }).click()
    const field = page.getByRole('dialog', { name: 'Add field' })
    await field.getByRole('textbox', { name: /Label/ }).fill('Facility amount')
    await field.getByRole('combobox', { name: 'Type', exact: true }).click()
    await page.getByRole('option', { name: 'Amount', exact: true }).click()
    await field.getByRole('checkbox', { name: 'Required' }).check()
    await field.getByRole('button', { name: 'Keep field' }).click()
    // The first version: every field is new, so none is marked "Added in this version".
    await expect(page.getByRole('region', { name: 'Fields' }).getByText('Facility amount')).toBeVisible()
    await expect(
      page.getByRole('region', { name: 'Preview' }).getByRole('textbox', { name: /Facility amount/ }),
    ).toBeVisible()

    // <prefix><year>-00001 on a series of its own.
    await page.getByRole('tab', { name: 'Numbering' }).click()
    await page.getByRole('textbox', { name: 'Text', exact: true }).first().fill(prefix)
    await page.getByLabel('Series', { exact: true }).fill(series)
    await expect(page.getByText(first, { exact: true }).first()).toBeVisible()
    // From the top: the Series field is further down the page, and the sticky top bar would cover part of the tabs,
    // which axe's target-size check then measures as small (see `checkPageA11y` in meetings.ts).
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await app.checkA11y()

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Submit for review' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(versionState(page, 1)).toHaveText('In review')

    // The second administrator sees the changes and publishes it (maker-checker, ADR-0043).
    const reviewer = await pageAs(browser, 'reviewer')
    await reviewer.goto(typeUrl)
    // A first version has nothing to compare with: Changes says so, and the reviewer reads the form in its preview.
    await expect(reviewer.getByText('The first version: everything in it is new.')).toBeVisible()
    await reviewer.getByRole('tab', { name: 'Form' }).click()
    await expect(
      reviewer.getByRole('region', { name: 'Preview' }).getByRole('textbox', { name: /Facility amount/ }),
    ).toBeVisible()
    await publishMemoType(reviewer)

    // A user raises one: the type first, then its details.
    const author = await pageAs(browser, 'user')
    await author.goto('/memos/new')
    await chooseMemoType(author, typeName)
    await author.getByLabel('Subject').fill(`E2E typed memo ${stamp}`)
    await author.getByRole('button', { name: 'Create draft' }).click()
    await expect(author.getByRole('heading', { level: 1, name: `E2E typed memo ${stamp}` })).toBeVisible()
    const memoUrl = author.url()
    // Its details are the draft's first step.
    await fillDetails(author, async (fields) => {
      await fields.getByRole('textbox', { name: /Facility amount/ }).fill('1250000')
    })
    await expect(author.getByText(/^Unnumbered — numbered when submitted/)).toBeVisible()
    const details = author.getByRole('region', { name: `${typeName} details` })
    await expect(details.getByText(/BDT\s1,250,000\.00/)).toBeVisible()

    await uploadWordFile(author, 'A memo of a type built in the browser', 'memo.docx')
    await addApprover(author, 'Director', /Demo Director/)
    await author.getByRole('button', { name: 'Save approvers' }).click()
    await expect(author.getByText('Approvers saved.')).toBeVisible()

    await author.getByRole('button', { name: 'Submit for approval' }).click()
    await author.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
    await expect(author.getByText('Done.')).toBeVisible()
    await author.goto(memoUrl)
    // The first number of the new series.
    // A substring: the number is set apart with Unicode isolates in the header.
    await expect(author.getByText(first).first()).toBeVisible()
  })
})
