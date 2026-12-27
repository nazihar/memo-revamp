import { memoAction, memoStatus, uploadDocument } from '../../cycle'
import { draftStep, saveApprovers } from '../../draft'
import { expect, test } from '../../fixtures'
import { checkPageA11y } from '../../meetings'
import { newDraft, submittedMemo } from '../../memo-updates'
import { pageAs } from '../../roles'

/** A committee in a memo's approvals (feature 32, ADR-0086): planned by its author, or asked by the approver. */
test.describe('as the author', () => {
  test.use({ role: 'user' })

  test('the approver asks a committee to decide; the memo waits and says who asked', async ({ page, browser }) => {
    test.setTimeout(150_000)
    const subject = `E2E asked to decide ${String(Date.now())}`
    const memoUrl = await submittedMemo(page, subject)

    const head = await pageAs(browser, 'headCredit')
    await head.goto(memoUrl)
    await head.getByRole('region', { name: 'Your decision' }).getByRole('button', { name: 'More decisions' }).click()
    await head.getByRole('menuitem', { name: /^Ask a committee to decide/ }).click()
    const dialog = head.getByRole('dialog', { name: 'Ask a committee to decide' })
    await dialog.getByRole('combobox', { name: /^Committee/ }).click()
    await head.getByRole('option', { name: /^Management Credit Committee/ }).click()
    await dialog.getByRole('textbox', { name: /What should it decide/ }).fill('May we sign a five-year lease?')
    await checkPageA11y(head)
    await dialog.getByRole('button', { name: 'Ask the committee', exact: true }).click()
    const now = head.getByRole('region', { name: 'Where it is now' })
    await expect(now).toContainText('Waiting for the Management Credit Committee')
    await expect(now).toContainText(
      /Demo Head of Credit asked for its decision on .+ It has not been put on an agenda yet\./,
    )
    await checkPageA11y(head)
    await head.context().close()

    await page.reload()
    const steps = page.getByRole('list', { name: 'Steps of this round' })
    await expect(steps).toContainText('Asked by Demo Head of Credit')
    await expect(steps).toContainText('Decides after the committee')
    const paper = await page
      .getByRole('link', { name: 'With the Management Credit Committee' })
      .first()
      .getAttribute('href')

    // The secretary reads the question; returned, the memo is back with its author, as when an approver returns it.
    const secretary = await pageAs(browser, 'secretary')
    await secretary.goto(paper ?? '')
    await expect(secretary.getByText('May we sign a five-year lease?').first()).toBeVisible()
    await checkPageA11y(secretary)
    await secretary.getByRole('button', { name: 'Return for more information', exact: true }).click()
    const answer = secretary.getByRole('dialog')
    await answer.getByRole('textbox', { name: /Reason/ }).fill('Add the rent of the last three years.')
    await answer.getByRole('button', { name: /^Return/ }).click()
    await expect(secretary.getByRole('dialog')).toHaveCount(0)
    await secretary.context().close()
    await page.reload()
    await expect(memoStatus(page, 'Returned').first()).toBeVisible()
  })

  test('the author adds a committee to the approvers, and the memo starts with it', async ({ app, page }) => {
    test.setTimeout(120_000)
    const memoUrl = await newDraft(page, `E2E committee on the route ${String(Date.now())}`)
    await uploadDocument(page, 'Lease, version 1')
    const step = draftStep(page, 'Approvers')
    const add = step.getByRole('button', { name: 'Add a committee', exact: true })
    const edit = step.getByRole('button', { name: 'Edit', exact: true })
    await add.or(edit).first().waitFor()
    if (!(await add.isVisible())) await edit.click()
    await add.click()
    const dialog = page.getByRole('dialog', { name: 'Add a committee' })
    await dialog.getByRole('combobox', { name: /^Committee/ }).click()
    await page.getByRole('option', { name: /^Management Credit Committee/ }).click()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByText('The memo waits for its decision')).toBeVisible()
    await checkPageA11y(page)
    await saveApprovers(page)
    await memoAction(page, memoUrl, 'Submit')
    await expect(page.getByRole('region', { name: 'Where it is now' })).toContainText(
      'With the Management Credit Committee',
    )
    // Nobody has decided yet: it can still be pulled back, and leaves the committee.
    await expect(page.getByRole('button', { name: /^Recall/ }).first()).toBeVisible()
  })
})
