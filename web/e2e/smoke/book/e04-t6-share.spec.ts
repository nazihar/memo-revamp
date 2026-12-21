import type { Page } from '@playwright/test'
import { meetingWithPaper } from '../../books'
import { at } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { MeetingApi, myId } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E04 T6: sharing a note, the notes shared with a reader, and printing with one's notes (boards A2, A3, A4 and
 * A6, test plan). The secretary publishes a Management Credit Committee agenda with one twelve-page paper; Head of
 * Finance declares an interest in its item (and so is recused from it). Demo Director, the chair, then:
 * - writes a note on the paper's first page from the keyboard and shares it with Head of Credit and Head of Finance:
 *   refused, since Head of Finance no longer sees the item ("Someone you chose cannot see this item now."); unticked,
 *   shared with Head of Credit alone;
 * - prints the item with "Include my notes" (window.print stubbed): the last page is "My notes" with the note, and the
 *   auditor sees `book.copy.printed` with `withNotes`.
 * Head of Credit opens the share notice's link (`?copy=mine&panel=notes`): the Notes panel at "Shared with me (1)" with
 * the note; its row goes to its page and opens it read only, its marker there with the author's initials. Head of
 * Finance's list has nothing of it. Once the chair stops sharing, Head of Credit's open viewer loses it within the
 * minute. At 1440 px in English, under axe and the CSP fixture.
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
  after?: Record<string, unknown> | null
}

const NOTE = 'Compare the tenor with last year'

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
const viewerOf = (page: Page) => page.getByRole('dialog', { name: /^Board book · .+ · revision 1$/ })

/** Whether [reader]'s current copy lists a note shared with them that says [words] (a withheld copy lists nothing). */
async function seesShared(reader: Page, meetingId: string, words: string): Promise<boolean> {
  const mine = await reader.request.get(`/api/v1/meetings/${meetingId}/book/mine`)
  if (!mine.ok()) return false
  const copy = ((await mine.json()) as Mine).copy
  if (!copy) return false
  const list = await reader.request.get(`/api/v1/meetings/${meetingId}/book/annotations?copy=${copy.copyId}`)
  if (!list.ok()) return false
  const shared = ((await list.json()) as { shared?: { body?: { text?: string } }[] }).shared ?? []
  return shared.some((s) => s.body?.text === words)
}

test.describe('sharing notes and printing with them at 1440 px (E04 T6)', () => {
  test.use({ ...at(1440), role: 'director' })

  test('shares a note (a recused reader refused), the reader sees it, print with notes, withdrawn', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(900_000)
    const secretary = await pageAs(browser, 'secretary')
    const office = new MeetingApi(secretary)
    const { id, draft } = await meetingWithPaper(office, `E2E book share ${String(Date.now())}`, 'MCC')
    await office.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })
    const copy = await copyReady(new MeetingApi(page), id)
    const line = copy.items.find((i) => i.itemId && i.firstPage && i.pages)
    if (!line?.itemId || !line.firstPage || !line.pages) throw new Error('no item with papers in the book')
    const first = line.firstPage

    // Head of Finance declares an interest in the item: recused from it, they cannot be given a note on it.
    const finance = await pageAs(browser, 'headFinance')
    await new MeetingApi(finance).send(`/meetings/${id}/items/${line.itemId}/declarations`, {
      nature: 'A family member works for the borrower.',
      intent: 'LEAVE',
    })
    const credit = await pageAs(browser, 'headCredit')
    const names = await new MeetingApi(page).get<{ members: { userId: string; name: string }[] }>(
      `/meetings/${id}/book/annotations/recipients`,
    )
    const nameOf = async (who: Page) => {
      const userId = await myId(who)
      const found = names.members.find((m) => m.userId === userId)
      if (!found) throw new Error(`no reader ${userId}`)
      return found.name
    }
    const creditName = await nameOf(credit)
    const financeName = await nameOf(finance)

    // A note from the keyboard on the paper's first page.
    await app.visit(`/meetings/${id}?copy=mine&item=${line.itemId}`)
    const viewer = viewerOf(page)
    await expect(viewer.getByText(`${String(first)} / ${String(copy.pages)}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    })
    const tools = viewer.getByRole('group', { name: 'Mark the page' })
    await tools.getByRole('button', { name: 'Note', exact: true }).click()
    await viewer.getByRole('button', { name: 'Add a note to this page' }).click()
    await expect(viewer.getByRole('button', { name: /^New note at the top right of page \d+\./ })).toBeFocused()
    await page.keyboard.press('Enter')
    const fresh = viewer.getByRole('dialog', { name: /^Your note · page \d+$/ })
    await expect(fresh.getByRole('textbox', { name: 'Your note' })).toBeFocused()
    await page.keyboard.type(NOTE)
    await fresh.getByRole('button', { name: 'Save' }).click()
    const marker = viewer.getByRole('button', { name: new RegExp(`^Your note on page \\d+: ${NOTE}$`) })
    await expect(marker).toBeVisible()

    // Share: Head of Finance cannot see the item, so the share is refused; without them, it goes.
    await marker.click()
    const card = viewer.getByRole('dialog', { name: /^Your note · page \d+$/ })
    await expect(card).toContainText('Only you can see this note.')
    await expect(card.getByRole('button', { name: 'Share' })).toBeVisible({ timeout: 20_000 })
    await card.getByRole('button', { name: 'Share' }).click()
    const dialog = page.getByRole('dialog', { name: 'Share this note' })
    await expect(dialog).toContainText('Only you can see this note until you share it.')
    const who = dialog.getByRole('group', { name: 'Who can see this note' })
    await who.getByRole('checkbox', { name: creditName }).check()
    await who.getByRole('checkbox', { name: financeName }).check()
    await assertNoA11yViolations(page)
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(dialog).toContainText('Someone you chose cannot see this item now. Untick them and try again.')
    await who.getByRole('checkbox', { name: financeName }).uncheck()
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(page.getByText(`Note shared with ${creditName}. They have been told.`)).toBeVisible()
    await expect(dialog).toBeHidden()
    await expect(card).toContainText(`Shared with ${creditName}.`)

    // Head of Credit opens the notice's link: the Notes panel at Shared with me, the note on its page.
    await credit.goto(`/meetings/${id}?copy=mine&panel=notes`)
    const theirs = viewerOf(credit)
    const panel = theirs.getByRole('region', { name: 'Notes' })
    await expect(panel.getByRole('tab', { name: 'Shared with me (1)' })).toHaveAttribute('aria-selected', 'true', {
      timeout: 120_000,
    })
    const sharedList = panel.getByRole('group', { name: 'Notes shared with you' })
    await expect(sharedList).toContainText(NOTE)
    // Its row goes to the page (the book opens at its cover) and opens the note, read only.
    await sharedList.getByRole('button', { name: new RegExp(NOTE) }).click()
    const sharedCard = theirs.getByRole('dialog', { name: `· page ${String(first)}` })
    await expect(sharedCard).toContainText(NOTE)
    await expect(sharedCard).toContainText('Shared with you. Only')
    await expect(sharedCard.getByRole('button', { name: 'Share' })).toHaveCount(0)
    const sharedMarker = theirs.getByRole('button', { name: /’s note, shared with you$/ })
    await expect(sharedMarker).toHaveCount(1)
    await assertNoA11yViolations(credit)
    // Head of Finance, recused from the item, has nothing of it.
    expect(await seesShared(finance, id, NOTE)).toBe(false)

    // Print the item with my notes: recorded withNotes; "My notes" last; nothing left afterwards.
    await card.getByRole('button', { name: 'Close the note' }).click()
    await page.evaluate(() => {
      const noted: { pages: number; notes: string }[] = []
      Object.assign(window, { printed: noted })
      window.print = () => {
        const out = document.querySelector('.book-print-pages')
        noted.push({
          pages: out?.querySelectorAll('img[src^="data:image/jpeg"]').length ?? -1,
          notes: out?.querySelector('.book-print-notes')?.textContent ?? '',
        })
        window.dispatchEvent(new Event('afterprint'))
      }
    })
    await viewer.getByRole('button', { name: 'Print' }).click()
    const print = page.getByRole('dialog', { name: 'Print from your book' })
    await expect(print.getByRole('radio', { name: /This item/ })).toBeChecked()
    const include = print.getByRole('checkbox', { name: /^Include my notes/ })
    await expect(include).not.toBeChecked()
    await include.check()
    await assertNoA11yViolations(page)
    await print.getByRole('button', { name: 'Print' }).click()
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { printed: unknown[] }).printed), { timeout: 60_000 })
      .toEqual([{ pages: line.pages, notes: expect.stringContaining(`My notes1 · page ${String(first)} · ${NOTE}`) }])
    await expect(page.locator('.book-print-pages > *')).toHaveCount(0)
    const auditor = await pageAs(browser, 'auditor')
    const entries = await new MeetingApi(auditor).get<{ items: AuditEntry[] }>(
      `/admin/audit?action=book.copy.printed&objectId=${copy.copyId}`,
    )
    expect(entries.items.map((e) => ({ withNotes: e.after?.withNotes, meetingId: e.after?.meetingId }))).toEqual([
      { withNotes: true, meetingId: id },
    ])

    // The chair stops sharing: Head of Credit's open viewer loses it within the minute.
    await marker.click()
    await card.getByRole('button', { name: 'Share' }).click()
    await expect(dialog).toContainText(`Shared with ${creditName}.`)
    await dialog.getByRole('button', { name: 'Stop sharing' }).click()
    await expect(page.getByText('You stopped sharing this note. Only you can see it now.')).toBeVisible()
    await expect(sharedMarker).toHaveCount(0, { timeout: 75_000 })
    await expect(panel.getByRole('tab', { name: 'Shared with me (0)' })).toBeVisible()

    for (const other of [auditor, credit, finance, secretary]) await other.context().close()
  })
})
