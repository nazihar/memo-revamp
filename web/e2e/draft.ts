import type { Locator, Page } from '@playwright/test'
import { docx } from './docx'
import { expect } from './fixtures'
import { pickInDirectory } from './picker'

/**
 * The draft's steps (the `Draft` board, 2026-12-13): the type's details (step 1, when it has any) saved with "Save and
 * continue", the document step's "Upload your own Word file" (behind "Add the document" while the step is closed), the
 * approvers' "Add approver" menu and unsaved bar, the submit panel's "Submit for approval", and More options, closed,
 * whose rows open the attachments, co-authors, sharing, interests and notes.
 */

/** The steps named alike for every type; its heading says "(done)" or "(to do)" after the name. */
const STEPS = {
  Document: /^Document \((done|to do)\)$/,
  Approvers: /^Approvers \((done|to do)\)$/,
}

/** The draft's step [name] (the type's details are "{type} details", see [fillDetails]). */
export function draftStep(page: Page, name: keyof typeof STEPS): Locator {
  return page.getByRole('region', { name: STEPS[name] })
}

/**
 * Fills the type's details in step 1 with [fill] and saves them; the document step opens next. Fill the fields from the
 * locator it is given, the details step.
 */
export async function fillDetails(page: Page, fill: (details: Locator) => Promise<void>): Promise<void> {
  const details = page.getByRole('region', { name: / details \((done|to do)\)$/ })
  const save = details.getByRole('button', { name: 'Save and continue' })
  await save
    .or(details.getByRole('button', { name: /^(Fill in|Edit)$/ }))
    .first()
    .waitFor()
  if (!(await save.isVisible())) await details.getByRole('button', { name: /^(Fill in|Edit)$/ }).click()
  await fill(details)
  await save.click()
  await expect(save).toBeHidden()
}

/**
 * Uploads a Word document with [text] as the draft's document: "Upload your own Word file" while it has none (opening
 * the step first if it is closed), else "Upload a new version". Waits for the version it makes, [version] (1 by
 * default).
 */
export async function uploadWordFile(page: Page, text: string, name = 'memo.docx', version = 1): Promise<void> {
  const step = draftStep(page, 'Document')
  const own = step.getByLabel(/Upload your own Word file$/)
  const add = step.getByRole('button', { name: 'Add the document' })
  const again = step.getByRole('button', { name: 'Upload a new version' })
  await own.or(add).or(again).first().waitFor({ state: 'attached' })
  // The page can open the step itself as the draft settles, which takes "Add the document" away mid-click: try again
  // until the step is open, whoever opened it.
  await expect(async () => {
    if ((await own.count()) > 0 || (await again.isVisible())) return
    await add.click({ timeout: 2_000 })
    expect(await own.count()).toBeGreaterThan(0)
  }).toPass({ timeout: 30_000 })
  let input = own
  if (await again.isVisible()) {
    if ((await again.getAttribute('aria-expanded')) !== 'true') await again.click()
    input = step.getByLabel(/Upload a new version$/)
  }
  await input.setInputFiles({
    name,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(text),
  })
  await expect(step.getByText(`Version ${String(version)} · `)).toBeVisible()
}

/** Starts the draft's document from the type's template, from the document step. */
export async function startFromTemplate(page: Page): Promise<void> {
  const step = draftStep(page, 'Document')
  const add = step.getByRole('button', { name: 'Add the document' })
  const fill = step.getByRole('button', { name: /^Start from the template/ })
  await fill.or(add).first().waitFor()
  // As in [uploadWordFile]: the step may open itself mid-click.
  await expect(async () => {
    if (await fill.isVisible()) return
    await add.click({ timeout: 2_000 })
    await expect(fill).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
  await fill.click()
  await expect(step.getByText(/^Version 1 ·/)).toBeVisible()
}

/** Opens More options' row [row] (its button [button], by default the row's name) and returns the dialog it opens. */
export async function moreOptionsRow(page: Page, button: string | RegExp, dialog: string | RegExp): Promise<Locator> {
  const toggle = page.getByRole('button', { name: /^More options/ })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await page
    .getByRole('region', { name: /^More options/ })
    // Exact: the toggle's own name ends "… interests and notes".
    .getByRole('button', { name: button, exact: true })
    .click()
  const opened = page.getByRole('dialog', { name: dialog })
  await expect(opened).toBeVisible()
  return opened
}

/** Opens the draft's notes from More options; returns the Notes dialog, whose "Write a note" opens the writing dialog. */
export async function openDraftNotes(page: Page): Promise<Locator> {
  return moreOptionsRow(page, 'Notes', 'Notes')
}

/** Adds the person [name] (typed [search]) at the end of the draft's approvers, still unsaved. */
export async function addApprover(page: Page, search: string, name: string | RegExp): Promise<void> {
  const step = draftStep(page, 'Approvers')
  const add = step.getByRole('button', { name: 'Add approver' })
  const edit = step.getByRole('button', { name: 'Edit', exact: true })
  // Closed, the step sums the route up with Edit; open, the route editor.
  await add.or(edit).first().waitFor()
  if (!(await add.isVisible())) await edit.click()
  await add.click()
  await page.getByRole('menuitem', { name: /^A person/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Add a person' })
  await pickInDirectory(dialog.getByLabel('Person', { exact: true }), search, name)
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dialog).toBeHidden()
}

/** Saves the approvers from the unsaved bar. */
export async function saveApprovers(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save approvers' }).click()
  await expect(page.getByText('Approvers saved.')).toBeVisible()
}

/**
 * The button that opens [button]'s dialog: on a draft, Submit is the checklist's "Submit for approval"; everything
 * else is in the page's Actions toolbar.
 */
export function actionButton(page: Page, button: string): Locator {
  return button === 'Submit'
    ? page.getByRole('button', { name: 'Submit for approval' })
    : page.getByRole('toolbar', { name: 'Actions' }).getByRole('button', { name: button })
}
