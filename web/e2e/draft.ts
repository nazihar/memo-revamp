import type { Locator, Page } from '@playwright/test'
import { docx } from './docx'
import { expect } from './fixtures'
import { pickInDirectory } from './picker'

/**
 * The draft page's steps (redesign E05 T18, design §10.1): the Document section's upload, the Approvers section's "Add
 * approver" menu and unsaved bar, and the readiness checklist's "Submit for approval", which takes the place of the
 * toolbar's Submit on a draft.
 */

/** Uploads a Word document with [text] as the draft's document, from the Document section. */
export async function uploadWordFile(page: Page, text: string, name = 'memo.docx'): Promise<void> {
  await page.getByLabel('Upload a Word file').setInputFiles({
    name,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(text),
  })
  await expect(page.getByText(/^Version 1 ·/)).toBeVisible()
}

/** Adds the person [name] (typed [search]) at the end of the draft's approvers, still unsaved. */
export async function addApprover(page: Page, search: string, name: string | RegExp): Promise<void> {
  await page.getByRole('region', { name: 'Approvers' }).getByRole('button', { name: 'Add approver' }).click()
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
