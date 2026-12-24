import type { Page } from '@playwright/test'
import { meetingWithPaper } from '../../books'
import { at, bigPdf } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E03 T5: a member's own board book (design §4, test plan). The secretary publishes a Board Risk Committee
 * agenda with one paper; once Demo Director's copy is made, the meeting page shows them "Your board book", and Open
 * the book opens their copy at `?copy=mine`, marked with its code on page 1, the bookmarks beside the pages. A link
 * with `&item=` opens it at the item's first page. Revision 2 is published while the book is open: the viewer keeps
 * revision 1 and says a newer version is ready; Open it moves to revision 2, and the versions menu goes back to
 * revision 1 with its notice. Fifteen minutes without use close the book (the browser's clock runs ahead); Open it
 * again brings it back. At 1440 px in English, by keyboard where the board does, under axe and the CSP fixture.
 */

/** The member's book as `GET /meetings/{id}/book/mine` answers it (only what the journey reads). */
interface Mine {
  state: 'NONE' | 'PREPARING' | 'READY'
  copy?: {
    revision: number
    pages: number
    items: { itemId?: string | null; firstPage?: number | null }[]
  } | null
}

/** Asks for the member's book until its current copy is [revision]: compiled, then copied, by the backend's jobs. */
async function copyReady(api: MeetingApi, id: string, revision: number): Promise<Mine> {
  let mine: Mine = { state: 'NONE' }
  await expect
    .poll(
      async () => {
        mine = await api.get<Mine>(`/meetings/${id}/book/mine`)
        return mine.state === 'READY' ? mine.copy?.revision : undefined
      },
      { timeout: 300_000, intervals: [2_000] },
    )
    .toBe(revision)
  return mine
}

/** The viewer's dialog at [revision]. */
const viewerAt = (page: Page, revision: 1 | 2) =>
  page
    .getByRole('dialog', { name: /^Board book · / })
    .filter({ has: page.getByRole('button', { name: revision === 1 ? /^Revision 1, / : /^Revision 2, / }) })

/** Page 1 of the book in [viewer], marked with the copy's code. */
const markedPage = (viewer: ReturnType<typeof viewerAt>) =>
  expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ })).toContainText(/ · Copy [0-9A-Z]{8}/, {
    timeout: 30_000,
  })

test.describe('a member’s board book at 1440 px (E03 T5)', () => {
  test.use({ ...at(1440), role: 'director' })

  test('opens from the card and at an item, says a newer version is ready, and closes after 15 minutes without use', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(600_000)
    const secretary = await pageAs(browser, 'secretary')
    const office = new MeetingApi(secretary)
    const { id, draft, paper } = await meetingWithPaper(office, `E2E my book ${String(Date.now())}`)
    await office.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })

    const api = new MeetingApi(page)
    const first = await copyReady(api, id, 1)
    const line = first.copy?.items.find((i) => i.itemId && i.firstPage)
    if (!first.copy || !line?.itemId || !line.firstPage) throw new Error('no item with papers in the book')
    const firstPage = String(line.firstPage)

    // The browser's clock, installed before the page loads, so the idle close can be reached without waiting for it.
    await page.clock.install()

    // The card: the current revision, no officers' panel.
    await app.visit(`/meetings/${id}`)
    const card = page.getByRole('region', { name: 'Your board book' })
    await expect(card).toContainText(/Revision 1 · \d+ pages · issued /, { timeout: 20_000 })
    await expect(page.getByRole('region', { name: 'Board book', exact: true })).toHaveCount(0)

    // Open the book by keyboard: their own copy, marked with its code on page 1, the bookmarks beside the pages.
    const open = card.getByRole('button', { name: 'Open the book' })
    await open.focus()
    await page.keyboard.press('Enter')
    const viewer = viewerAt(page, 1)
    await markedPage(viewer)
    await expect(page).toHaveURL(/[?&]copy=mine(&|$)/)
    // The item's bookmark ends with its first page.
    const bookmarks = viewer.getByRole('navigation', { name: 'Bookmarks' })
    await expect(bookmarks.getByRole('button', { name: /^[\d.]+\. Liquidity plan \d+$/ })).toHaveText(
      new RegExp(`${firstPage}$`), // eslint-disable-line security/detect-non-literal-regexp -- a number
    )
    // The meeting's policy is PRINT (E03 T6): Print on the current copy, never Download.
    await expect(viewer.getByRole('button', { name: 'Print', exact: true })).toBeVisible()
    await expect(viewer.getByRole('button', { name: /download/i })).toHaveCount(0)
    await assertNoA11yViolations(page)
    await viewer.getByRole('button', { name: 'Back to the meeting' }).click()
    await expect(viewer).toBeHidden()

    // A link to the item (E07, E08): the book opens at the item's first page.
    await app.visit(`/meetings/${id}?copy=mine&item=${line.itemId}`)
    await expect(viewer.getByText(`${firstPage} / ${String(first.copy.pages)}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    })

    // Revision 2 while the book is open: it stays on revision 1 and says a newer one is ready.
    await office.replace(paper, 'liquidity-plan.pdf', bigPdf(13, 2_000))
    const next = await office.get<Draft>(`/meetings/${id}/agenda/draft`)
    await office.send(`/meetings/${id}/agenda/publish`, { note: 'Liquidity plan updated' }, { version: next.version })
    await copyReady(api, id, 2)
    await page.mouse.move(400, 400)
    await page.clock.fastForward('01:00')
    await expect(viewer.getByText('A new version of your book is ready (revision 2).')).toBeVisible({
      timeout: 20_000,
    })
    await assertNoA11yViolations(page)
    await viewer.getByRole('button', { name: 'Open it' }).click()
    const second = viewerAt(page, 2)
    await markedPage(second)

    // The versions menu: revision 1 again, with its notice.
    await second.getByRole('button', { name: /^Revision 2, current/ }).click()
    await page.getByRole('menuitemradio', { name: /^Revision 1/ }).click()
    await expect(viewer.getByText('This is revision 1. Your current version is revision 2.')).toBeVisible({
      timeout: 30_000,
    })
    await viewer.getByRole('button', { name: 'Open it' }).click()
    await expect(second.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })

    // Fifteen minutes without use: the pages are gone, and Open it again brings them back.
    // A jump fires every due timer once, at its end (E10 C30). One of them can move the pages (a layout still settling on
    // a slow runner), and a scroll counts as use: the idle check that runs after it then waits another 15 minutes. So
    // the clock jumps again until the viewer says so; a page left alone closes after one jump.
    // A closed book has no version to name: the dialog itself.
    const dialog = page.getByRole('dialog', { name: /^Board book · / })
    const closed = dialog.getByText('The book was closed after 15 minutes without use.')
    await page.clock.fastForward('15:01')
    await expect(async () => {
      if (!(await closed.isVisible())) await page.clock.fastForward('15:01')
      await expect(closed).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 30_000 })
    await expect(dialog.locator('canvas')).toHaveCount(0)
    await assertNoA11yViolations(page)
    await dialog.getByRole('button', { name: 'Open it again' }).click()
    await expect(second.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })

    await secretary.context().close()
  })
})
