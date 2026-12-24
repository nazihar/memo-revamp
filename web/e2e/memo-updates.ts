import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from './auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from './cycle'
import { openMemoAction } from './decide'
import { expect } from './fixtures'
import { MeetingApi } from './meetings'
import { chooseMemoType, publishMemoType } from './memo-type'
import { pageAs } from './roles'
import { versionState } from './version'

/** Steps the journeys of the Memos updates share (`docs/plan/feature-updates/memos`, `smoke/memo-updates/`). */

/** A one-page PDF saying nothing, its bytes different for each [text]. */
export function onePagePdf(text: string): Buffer {
  const objects = [
    '%PDF-1.4',
    `% ${text}`,
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj',
  ]
  let body = ''
  const offsets: number[] = []
  for (const line of objects) {
    offsets.push(body.length)
    body += `${line}\n`
  }
  const entries = offsets.slice(2).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
  const table = `xref\n0 4\n0000000000 65535 f \n${entries.join('')}`
  return Buffer.from(
    `${body}${table}trailer << /Size 4 /Root 1 0 R >>\nstartxref\n${String(body.length)}\n%%EOF\n`,
    'latin1',
  )
}

/** [name] as a PDF for a file input. */
export const pdfFile = (name: string) => ({ name, mimeType: 'application/pdf', buffer: onePagePdf(name) })

/** A new draft of [type] with [subject], open on [page]; its address. */
export async function newDraft(page: Page, subject: string, type = 'General memo'): Promise<string> {
  await page.goto('/memos/new')
  await chooseMemoType(page, type)
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  return page.url()
}

/** A memo of [type] with [subject] and the head of credit as its approver, submitted; its address. */
export async function submittedMemo(page: Page, subject: string, type?: string): Promise<string> {
  const memoUrl = await newDraft(page, subject, type)
  await uploadDocument(page, `${subject}, version 1`)
  await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
  await memoAction(page, memoUrl, 'Submit')
  await expect(memoStatus(page, 'In review')).toBeVisible()
  return memoUrl
}

/** The head of credit takes [button] on the memo at [memoUrl], with [remark] when given. */
export async function headOfCredit(browser: Browser, memoUrl: string, button: string, remark?: string): Promise<void> {
  const head = await pageAs(browser, 'headCredit')
  await head.goto(memoUrl)
  await openMemoAction(head, button)
  const dialog = head.getByRole('dialog')
  if (remark) await dialog.getByRole('textbox', { name: /Remark/ }).fill(remark)
  await dialog.getByRole('button', { name: button }).click()
  await confirmIfAsked(head, demoSecret('MEMO_DEMO_TOTP_SECRET'), head.getByText('Done.'))
  await expect(head.getByText('Done.')).toBeVisible()
  await head.context().close()
}

/**
 * A new memo type [name] (the administrator's [admin] page), its draft changed by [change] on the Settings tab, then
 * published by the second administrator.
 */
export async function publishedType(
  admin: Page,
  browser: Browser,
  name: string,
  change: (page: Page) => Promise<void>,
): Promise<void> {
  const stamp = String(Date.now()).slice(-8)
  const type = await new MeetingApi(admin).send<{ id: string }>('/admin/memo-types', { name, code: `U${stamp}` })
  await admin.goto(`/admin/memo-types/${type.id}?version=1`)
  await expect(versionState(admin, 1)).toHaveText('Draft')
  // Each run's own numbers: two series that can print the same ones are refused (ADR-0044).
  await admin.getByRole('tab', { name: 'Numbering' }).click()
  await admin.getByRole('textbox', { name: 'Text', exact: true }).first().fill(`U${stamp}-`)
  await admin.getByLabel('Series', { exact: true }).fill(`e2e-u${stamp}`)
  await admin.getByRole('tab', { name: 'Settings' }).click()
  await change(admin)
  await admin.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(admin.getByText('Saved.', { exact: true })).toBeVisible()
  await admin.getByRole('button', { name: 'Submit for review' }).click()
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
  await expect(versionState(admin, 1)).toHaveText('In review')
  const reviewer = await pageAs(browser, 'reviewer')
  await reviewer.goto(admin.url())
  await publishMemoType(reviewer)
  await reviewer.context().close()
}
