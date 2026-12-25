import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures'
import { pageWidth } from './focus'
import { committeeId, type MeetingApi } from './meetings'
import type { SignedInRole } from './roles'

/**
 * Helpers of the committee pages' specs (`smoke/committee-pages/`, redesign E09 T1, design §3.3): the committee pages
 * by role at a desktop and a phone width.
 */

/**
 * Presses one of an action's actions (the `Action` board, 2026-12-17): a button in its toolbar, or an item under ⋯ (a
 * menu on desktops, a sheet on phones).
 */
export async function pressAction(page: Page, name: string): Promise<void> {
  const bar = page.getByRole('toolbar', { name: 'Action’s actions' })
  await expect(bar).toBeVisible()
  const button = bar.getByRole('button', { name, exact: true })
  if ((await button.count()) > 0) {
    await button.click()
    return
  }
  await bar.getByRole('button', { name: 'More actions for the action' }).click()
  await page
    .getByRole('menuitem', { name, exact: true })
    .or(page.getByRole('dialog', { name: 'More actions for the action' }).getByRole('button', { name, exact: true }))
    .click()
}

/**
 * The Management Credit Committee's people (backend `DemoForums`): the company secretary (of every demo committee),
 * Demo Head of Finance (a member), Demo Director (its chair) and the tenant administrator. For `test.use({ role })`.
 */
export const as = {
  secretary: 'secretary',
  member: 'headFinance',
  chair: 'director',
  admin: 'tenantAdmin',
} as const satisfies Record<string, SignedInRole>

/** The widths each committee page is checked at: desktop and a phone. */
export const WIDTHS = [1280, 390] as const

/** Below 640 px: cards for tables, bottom sheets for dialogs and menus, pills for tabs. */
export function isPhone(width: number): boolean {
  return width < 640
}

/** A viewport [width] wide (a phone's height below 640 px), for `test.use(at(width))`. */
export function at(width: number): { viewport: { width: number; height: number } } {
  return { viewport: { width, height: isPhone(width) ? 844 : 900 } }
}

/** A long form: a side sheet at the end on desktop (the right in English), a tall bottom sheet on phones. */
export async function expectLongForm(sheet: Locator, width: number) {
  await expect(sheet).toBeVisible()
  // The sheet slides in from the side (owner feedback 2026-12-19): measure it once it has come to rest.
  const edge = async () => {
    const box = await sheet.boundingBox()
    return isPhone(width) ? (box?.width ?? 0) : (box?.x ?? 0) + (box?.width ?? 0)
  }
  await expect.poll(edge).toBeCloseTo(await pageWidth(sheet.page()), 0)
  if (!isPhone(width)) expect((await sheet.boundingBox())?.width).toBeLessThan(width)
}

/**
 * A held meeting of the Management Credit Committee that has minutes: the demo's "Monthly credit review", approved by
 * circulation, on a fresh stack; another held one on an older stack.
 */
export async function heldMeetingOfMcc(api: MeetingApi): Promise<string> {
  const mcc = await committeeId(api, 'MCC')
  const page = await api.get<{ items: { id: string; title?: string | null; status: string }[] }>(
    `/forums/${mcc}/meetings?status=MINUTES_APPROVED&status=HELD`,
  )
  const meeting = page.items.find((m) => m.title === 'Monthly credit review') ?? page.items[0]
  if (!meeting) throw new Error('no held meeting of MCC')
  return meeting.id
}

/**
 * A PDF of [pages] pages, each saying "Page n" and carrying [padding] bytes of comment in its content stream, so the file
 * is large enough for PDF.js to read it in ranges (more than two 64 KiB chunks).
 */
export function bigPdf(pages: number, padding: number): Buffer {
  const objects: string[] = ['<</Type/Catalog/Pages 2 0 R>>']
  const kids = Array.from({ length: pages }, (_, i) => `${String(4 + i)} 0 R`).join(' ')
  objects.push(`<</Type/Pages/Kids[${kids}]/Count ${String(pages)}>>`)
  objects.push('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>')
  // The page dictionaries together, then the contents: PDF.js reads every page's dictionary as it opens a file.
  for (let i = 0; i < pages; i += 1) {
    objects.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ${String(4 + pages + i)} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
    )
  }
  for (let i = 0; i < pages; i += 1) {
    const content = `%${'x'.repeat(padding)}\nBT /F1 28 Tf 72 760 Td (Page ${String(i + 1)}) Tj ET`
    objects.push(`<</Length ${String(content.length)}>>\nstream\n${content}\nendstream`)
  }
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, i) => {
    offsets.push(body.length)
    body += `${String(i + 1)} 0 obj\n${object}\nendobj\n`
  })
  const xref = body.length
  body +=
    `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<</Size ${String(objects.length + 1)}/Root 1 0 R>>\nstartxref\n${String(xref)}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}
