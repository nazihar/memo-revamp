import type { Page } from '@playwright/test'
import { withBoardReadOnly } from '../../board-type'
import { meetingWithPaper } from '../../books'
import { at } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { MeetingApi } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E03 T6: search and print in a member's own board book (design §4.4, boards B3 and B4, test plan). The
 * secretary publishes a Board Risk Committee agenda with one twelve-page paper; once Demo Director's copy is made:
 * - **Search:** F opens Search, "Page 7" finds the paper's seventh page, "1 result" is said, and choosing it moves the
 *   pages there with the words marked (the CSS Custom Highlight API).
 * - **Print:** the item opened from its link, Print prints "This item": recorded first (the auditor sees
 *   `book.copy.printed` with the item's pages), its pages drawn into the print-only container for `window.print`
 *   (stubbed: the browser's dialog cannot be driven), and nothing of them left afterwards.
 * - **Read only:** a Board of Directors meeting, whose committee type (the demo's Board) lets members read only (the
 *   book policy, E03 T2; `withBoardReadOnly` makes it so for the step, then puts back the policy it found): no Print,
 *   and Ctrl+P says "This book cannot be printed". The server's own refusal is covered by `BookSearchPrintIT`.
 * At 1440 px in English, by keyboard where the boards do, under axe and the CSP fixture.
 */

/** The member's book as `GET /meetings/{id}/book/mine` answers it (only what the journey reads). */
interface Mine {
  state: 'NONE' | 'PREPARING' | 'READY'
  copy?: {
    copyId: string
    revision: number
    pages: number
    items: { itemId?: string | null; firstPage?: number | null; pages?: number }[]
  } | null
}

/** An audit entry as `GET /admin/audit` lists it (only what the journey reads). */
interface AuditEntry {
  action: string
  objectId?: string | null
  after?: Record<string, unknown> | null
}

/** Asks for the member's book until its current copy is ready: compiled, then copied, by the backend's jobs. */
async function copyReady(api: MeetingApi, id: string): Promise<NonNullable<Mine['copy']>> {
  let mine: Mine = { state: 'NONE' }
  await expect
    .poll(
      async () => {
        mine = await api.get<Mine>(`/meetings/${id}/book/mine`)
        return mine.state
      },
      { timeout: 300_000, intervals: [2_000] },
    )
    .toBe('READY')
  if (!mine.copy) throw new Error('no copy')
  return mine.copy
}

/** The viewer's dialog on revision 1. */
const viewerOf = (page: Page) =>
  page
    .getByRole('dialog', { name: /^Board book · / })
    .filter({ has: page.getByRole('button', { name: /^Revision 1, / }) })

/** Replaces `window.print` with a stub that notes what the printer would get, then says the dialog closed. */
async function stubPrint(page: Page) {
  await page.evaluate(() => {
    const noted: { pages: number; printing: boolean }[] = []
    Object.assign(window, { printed: noted })
    window.print = () => {
      const out = document.querySelector('.book-print-pages')
      noted.push({
        pages: out?.querySelectorAll('img[src^="data:image/jpeg"]').length ?? -1,
        printing: document.documentElement.classList.contains('book-printing'),
      })
      window.dispatchEvent(new Event('afterprint'))
    }
  })
}

test.describe('search and print in a member’s board book at 1440 px (E03 T6)', () => {
  test.use({ ...at(1440), role: 'director' })

  test('searches and moves to a result; prints an item, recorded; read only has no Print', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(900_000)
    const secretary = await pageAs(browser, 'secretary')
    const office = new MeetingApi(secretary)
    const { id, draft } = await meetingWithPaper(office, `E2E book print ${String(Date.now())}`)
    await office.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })
    const copy = await copyReady(new MeetingApi(page), id)
    const line = copy.items.find((i) => i.itemId && i.firstPage && i.pages)
    if (!line?.itemId || !line.firstPage || !line.pages) throw new Error('no item with papers in the book')
    const total = String(copy.pages)

    // Search: F opens it, the words are found on the paper's seventh page, and choosing the result goes there.
    await app.visit(`/meetings/${id}?copy=mine`)
    const viewer = viewerOf(page)
    await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })
    await viewer.getByRole('region', { name: 'Pages' }).focus()
    await page.keyboard.press('f')
    const search = viewer.getByRole('region', { name: 'Search' })
    const field = search.getByRole('searchbox', { name: 'Search this book' })
    await expect(field).toBeFocused()
    await field.fill('page 7')
    await page.keyboard.press('Enter')
    await expect(search.getByRole('status')).toHaveText(/^\d+ results?$/)
    // The paper's seventh page, wherever the book put it (after the cover and the contents): the last result.
    const result = search.getByRole('list', { name: 'Results' }).getByRole('button').last()
    const label = (await result.textContent()) ?? ''
    const target = /^Page (\d+)…/.exec(label)?.[1]
    if (!target) throw new Error(`no page in the result "${label}"`)
    expect(Number(target)).toBeGreaterThanOrEqual(line.firstPage)
    await assertNoA11yViolations(page)
    await result.click()
    await expect(viewer.getByText(`${target} / ${total}`, { exact: true })).toBeVisible()
    await expect(viewer.getByRole('group', { name: `Page ${target} of ${total}` })).toContainText('Page 7')
    await expect
      .poll(() => page.evaluate(() => CSS.highlights.get('book-search')?.size ?? 0), { timeout: 20_000 })
      .toBeGreaterThan(0)
    await page.keyboard.press('Escape')
    await expect(search).toBeHidden()
    await expect(viewer).toBeVisible()

    // Print this item: recorded, drawn into the print-only container, printed, and the container emptied.
    await app.visit(`/meetings/${id}?copy=mine&item=${line.itemId}`)
    await expect(viewer.getByText(`${String(line.firstPage)} / ${total}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    })
    await expect(viewer.getByRole('button', { name: 'Download' })).toHaveCount(0)
    await stubPrint(page)
    await viewer.getByRole('button', { name: 'Print' }).click()
    const dialog = page.getByRole('dialog', { name: 'Print from your book' })
    const thisItem = dialog.getByRole('radio', { name: /This item/ })
    await expect(thisItem).toBeChecked()
    const first = line.firstPage
    const last = line.firstPage + line.pages - 1
    await expect(dialog).toContainText(`pages ${String(first)}–${String(last)} (${String(line.pages)} pages)`)
    await assertNoA11yViolations(page)
    await dialog.getByRole('button', { name: 'Print' }).click()
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { printed: unknown[] }).printed), { timeout: 60_000 })
      .toEqual([{ pages: line.pages, printing: true }])
    await expect(page.locator('.book-print-pages img')).toHaveCount(0)
    await expect(page.locator('html')).not.toHaveClass(/book-printing/)
    await expect(page.getByRole('dialog', { name: 'Preparing to print' })).toHaveCount(0)

    // The auditor sees the print: this copy, the item's pages.
    const auditor = await pageAs(browser, 'auditor')
    const entries = await new MeetingApi(auditor).get<{ items: AuditEntry[] }>(
      `/admin/audit?action=book.copy.printed&objectId=${copy.copyId}`,
    )
    expect(entries.items.map((e) => ({ from: e.after?.from, to: e.after?.to, meetingId: e.after?.meetingId }))).toEqual(
      [{ from: first, to: last, meetingId: id }],
    )

    // Read only: a Board of Directors meeting, whose committee type lets members read only (E03 T2): no Print, and
    // Ctrl+P says why.
    await withBoardReadOnly(browser, async () => {
      const board = await meetingWithPaper(office, `E2E book read only ${String(Date.now())}`, 'BOD')
      await office.send(`/meetings/${board.id}/agenda/publish`, {}, { version: board.draft.version })
      await copyReady(new MeetingApi(page), board.id)
      const policy = await new MeetingApi(page).get<{ policy: { members: string } }>(`/meetings/${board.id}/book/mine`)
      expect(policy.policy.members).toBe('READ_ONLY')
      await app.visit(`/meetings/${board.id}?copy=mine`)
      await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')).toBeVisible({
        timeout: 30_000,
      })
      await expect(viewer.getByRole('button', { name: 'Print' })).toHaveCount(0)
      await expect(viewer.getByRole('button', { name: 'Download' })).toHaveCount(0)
      await page.keyboard.press('Control+p')
      const refused = page.getByRole('alertdialog', { name: 'This book cannot be printed' })
      await expect(refused).toContainText(/Printing is turned off for the .+\./)
      await assertNoA11yViolations(page)
      await refused.getByRole('button', { name: 'Close' }).click()
      await expect(refused).toBeHidden()
      await expect(viewer).toBeVisible()
    })

    await auditor.context().close()
    await secretary.context().close()
  })
})
