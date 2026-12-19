import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { uploadWordFile } from '../draft'
import { openMemoAction } from '../decide'
import { expect, test } from '../fixtures'
import { chooseMemoType, memoTypeVersion, publishMemoType } from '../memo-type'
import { pageAs } from '../roles'
import { pickInDirectory } from '../picker'
import { chooseOption } from '../choose'

/**
 * The Phase 2 exit journey (E06 T9, overview §5): a tenant administrator builds a workflow in the builder's Steps view
 * — a review, a branch on the classification, a parallel committee, and a director with a deadline and an escalation —
 * simulates both branches, submits it; a second administrator approves it; a memo type uses it; and a memo routes
 * through it to Approved. Built with the keyboard-path view, not by dragging.
 */
async function act(page: Page, memoUrl: string, button: string) {
  await page.goto(memoUrl)
  await openMemoAction(page, button)
  await page.getByRole('dialog').getByRole('button', { name: button }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
}

test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('builds, simulates, gets approval for and publishes a workflow, and a memo routes through it', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(240_000)
    const stamp = String(Date.now())
    const key = `e2e-${stamp}`
    const name = `E2E builder ${stamp}`

    // Create the definition: a draft with the starter route step.
    await app.visit('/admin/workflows')
    await page.getByRole('button', { name: 'New workflow' }).click()
    const create = page.getByRole('dialog', { name: 'New workflow' })
    await create.getByLabel('Key').fill(key)
    await create.getByLabel('Name', { exact: true }).fill(name)
    await create.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    const definitionUrl = page.url()

    // Build it in the Steps view.
    await page.getByRole('tab', { name: 'Steps' }).click()
    const steps = page.getByRole('list', { name: 'Steps, in the order they are written' })
    const step = (heading: RegExp) =>
      steps.getByRole('listitem').filter({ has: page.getByRole('heading', { name: heading }) })
    // The builder checks each edit half a second later, and the answer can change the page's height; at the foot of the
    // page the browser then scrolls everything down, under the next click (E10 T1). The status line is busy until then.
    const checked = () => expect(page.locator('[role="status"][aria-busy="true"]')).toHaveCount(0)
    const addFirst = async (type: string) => {
      await checked()
      await chooseOption(page.getByRole('combobox', { name: 'Add a step at the start' }), type)
      await page.getByRole('button', { name: 'Add', exact: true }).click()
    }

    await step(/Approvers/)
      .getByRole('button', { name: 'Change' })
      .click()
    await step(/Approvers/)
      .getByRole('button', { name: 'Remove this step' })
      .click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()

    // The director, with a deadline of two working days; the supervisor is told a day late.
    await addFirst('Approval')
    await step(/^1\. Approval$/)
      .getByRole('button', { name: 'Change' })
      .click()
    let panel = step(/^1\. Approval$/)
    await panel.getByLabel('Name', { exact: true }).fill('Director')
    panel = step(/^1\. Director$/)
    await chooseOption(panel.getByRole('combobox', { name: 'Goes to', exact: true }), 'A person')
    await pickInDirectory(panel.getByRole('combobox', { name: 'Person' }), 'Director', /Demo Director/)
    await checked()
    await panel.getByRole('checkbox', { name: 'This step has a deadline' }).check()
    await panel.getByLabel('Amount', { exact: true }).fill('2')
    await checked()
    await panel.getByRole('radio', { name: 'Tell the holder’s supervisor' }).check()
    await checked()
    await panel.getByRole('button', { name: 'Close' }).click()

    // The credit committee: the director and the head of finance, all of them.
    await addFirst('Parallel decision')
    await step(/^1\. Parallel decision$/)
      .getByRole('button', { name: 'Change' })
      .click()
    await step(/^1\. Parallel decision$/)
      .getByLabel('Name', { exact: true })
      .fill('Credit committee')
    panel = step(/^1\. Credit committee$/)
    await panel.getByRole('button', { name: 'Add someone' }).click()
    await panel.getByRole('button', { name: 'Add someone' }).click()
    for (const [n, who, option] of [
      [1, 'Director', /Demo Director/],
      [2, 'Finance', /Demo Head of Finance/],
    ] as const) {
      const group = panel.getByRole('group', { name: `Person or group ${String(n)}` })
      await chooseOption(group.getByRole('combobox', { name: 'Goes to', exact: true }), 'A person')
      await pickInDirectory(group.getByRole('combobox', { name: 'Person' }), who, option)
      await checked()
    }
    await chooseOption(panel.getByRole('combobox', { name: 'Leads to', exact: true }), 'End')
    await checked()
    await panel.getByRole('button', { name: 'Close' }).click()

    // The branch: classification rank 2 or more goes to the committee, anything else to the director.
    await addFirst('Branch')
    await step(/^1\. Branch$/)
      .getByRole('button', { name: 'Change' })
      .click()
    await step(/^1\. Branch$/)
      .getByLabel('Name', { exact: true })
      .fill('By classification')
    panel = step(/^1\. By classification$/)
    await chooseOption(panel.getByRole('combobox', { name: 'Attribute', exact: true }), 'Classification rank')
    await chooseOption(panel.getByRole('combobox', { name: 'Comparison', exact: true }), 'is at least')
    await panel.getByLabel('Value', { exact: true }).fill('2')
    await chooseOption(
      panel.getByRole('combobox', { name: 'If condition 1 holds, leads to', exact: true }),
      'Credit committee',
    )
    await chooseOption(panel.getByRole('combobox', { name: 'Otherwise', exact: true }), 'Director')
    await checked()
    await panel.getByRole('button', { name: 'Close' }).click()

    // The review by the head of credit, first.
    await addFirst('Review')
    await step(/^1\. Review$/)
      .getByRole('button', { name: 'Change' })
      .click()
    await step(/^1\. Review$/)
      .getByLabel('Name', { exact: true })
      .fill('Credit review')
    panel = step(/^1\. Credit review$/)
    await chooseOption(panel.getByRole('combobox', { name: 'Goes to', exact: true }), 'A person')
    await pickInDirectory(panel.getByRole('combobox', { name: 'Person' }), 'Credit', /Demo Head of Credit/)
    await checked()
    await checked()
    await panel.getByRole('button', { name: 'Close' }).click()

    // Checked as it was built; the diagram draws it.
    await expect(page.getByRole('status').filter({ hasText: 'No problems found.' })).toBeVisible()
    await expect(step(/^4\. Director$/).getByText(/^Due in 2 working days/)).toBeVisible()
    // The versioned-editor shell's bar (redesign E07 T7): Save, Submit for review.
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
    await page.getByRole('tab', { name: 'Diagram' }).click()
    await expect(
      page.getByRole('group', { name: 'Workflow diagram' }).getByLabel(/^Step 1 of 4, Review, Credit review\./),
    ).toBeVisible()
    await app.checkA11y()

    // Simulate both branches: nobody in the demo is cleared above rank 0, so the committee stops. Simulate opens the
    // side panel beside the views.
    await page.getByRole('button', { name: 'Simulate' }).click()
    const simulation = page.getByRole('region', { name: 'Simulate' })
    await pickInDirectory(simulation.getByRole('combobox', { name: /Started by/ }), 'Demo User', /Demo User/)
    await simulation.getByLabel('Classification rank').fill('0')
    await simulation.getByRole('button', { name: 'Simulate' }).click()
    await expect(simulation.getByText('It would be approved.')).toBeVisible()
    const path = simulation.getByRole('list', { name: 'Steps it would reach, in order' })
    await expect(path.getByText('Demo Director')).toBeVisible()
    await simulation.getByLabel('Classification rank').fill('2')
    await simulation.getByRole('button', { name: 'Simulate' }).click()
    await expect(simulation.getByText(/^It would stop and wait for an administrator/)).toBeVisible()
    await expect(path.getByText('Not cleared for this classification.').first()).toBeVisible()

    await page.getByRole('button', { name: 'Submit for review' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.getByText('Submitted for review.')).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/Version 1 · In review/)

    // A second administrator approves and publishes it (maker-checker, with a step-up).
    const reviewer = await pageAs(browser, 'reviewer')
    await reviewer.goto(definitionUrl)
    await reviewer.getByRole('button', { name: 'Approve and publish' }).click()
    await reviewer
      .getByRole('dialog', { name: 'Publish version 1?' })
      .getByRole('button', { name: 'Approve and publish' })
      .click()
    const publishedVersion = reviewer.getByRole('combobox', { name: 'Version' }).filter({ hasText: /Published/ })
    await confirmIfAsked(reviewer, demoSecret('MEMO_DEMO_TOTP_SECRET'), publishedVersion)
    await expect(publishedVersion).toHaveText(/Version 1 · Published/)

    // A memo type runs on it.
    const typeName = `E2E built ${stamp}`
    // Phase 3 E01: a type starts as a draft, and a second administrator publishes it (maker-checker, ADR-0043).
    await app.visit('/admin/memo-types')
    await page.getByRole('button', { name: 'New memo type' }).click()
    const typeDialog = page.getByRole('dialog')
    await typeDialog.getByLabel('Name', { exact: true }).fill(typeName)
    await typeDialog.getByLabel('Code', { exact: true }).fill(`B${stamp.slice(-8)}`)
    await typeDialog.getByRole('button', { name: 'Create draft' }).click()
    await expect(memoTypeVersion(page)).toHaveText(/Version 1 · Draft/)
    const typeUrl = page.url()
    await chooseOption(page.getByRole('combobox', { name: 'Workflow', exact: true }), name)
    await page.getByRole('radio', { name: 'The workflow names every step' }).check()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Submit for review' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(memoTypeVersion(page)).toHaveText(/Version 1 · In review/)
    await reviewer.goto(typeUrl)
    await publishMemoType(reviewer)

    // A memo of that type goes review → branch (rank 0) → director → Approved.
    const author = await pageAs(browser, 'user')
    await author.goto('/memos/new')
    await author.getByLabel('Subject').fill(`E2E built workflow ${stamp}`)
    await chooseMemoType(author, typeName)
    await author.getByRole('button', { name: 'Create draft' }).click()
    await expect(author.getByRole('heading', { level: 1, name: `E2E built workflow ${stamp}` })).toBeVisible()
    const memoUrl = author.url()
    await uploadWordFile(author, 'A memo routed by a built workflow', 'memo.docx')
    await act(author, memoUrl, 'Submit')
    await act(await pageAs(browser, 'headCredit'), memoUrl, 'Recommend')
    const director = await pageAs(browser, 'director')
    await director.goto(memoUrl)
    await expect(director.getByText(/^Due /)).toBeVisible()
    await act(director, memoUrl, 'Approve')
    await author.goto(memoUrl)
    await expect(author.locator('[data-tone]', { hasText: 'Approved' })).toBeVisible()
  })
})
