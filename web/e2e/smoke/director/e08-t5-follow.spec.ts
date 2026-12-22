import type { Locator, Page } from '@playwright/test'
import { bigPdf } from '../../committee-pages'
import { chooseDirectorMode, circulateForBrc, expectDirectorFrame, scrollsSideways } from '../../director'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { committeeId, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E08 T5 (design §7, board D7): the book follows the meeting, in two windows.
 * - The secretary prepares a Board Risk Committee meeting under way through the API: three items, the first two with a
 *   paper each, the third with none (so the reader's book does not carry it), published and started, the first item
 *   in progress.
 * - Demo Board Member (director mode, on by default) opens their own copy during the meeting: the viewer opens at the
 *   item in progress with "Now: item n". The secretary moves to the second item: the pages go to its first page and
 *   the move is said, focus unchanged. A bookmark (the reader's own move) pauses following: "Now: item n · Go to it";
 *   Go to it, by keyboard, goes back to the item in progress. The third item: "Now: item n · not in your book", and the
 *   pages stay.
 * - At director scale the meeting page and the viewer reflow at 320, 640, 1024 and 1280 px with no sideways scroll.
 * The demo's recused-reader case (an item hidden by a declaration) takes the same path as an item without papers: the
 * copy's items map has no first page for it (Vitest covers the hidden item).
 */

interface Meeting {
  id: string
  version: number
}

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

async function press(target: Locator) {
  await target.focus()
  await target.press('Enter')
}

interface LateRequests {
  version: number
  requests: { itemId: string; paperId?: string | null }[]
}

interface Mine {
  state: 'NONE' | 'PREPARING' | 'READY'
  copy?: {
    pages: number
    items: { itemId?: string | null; number?: string | null; firstPage?: number | null }[]
  } | null
}

/** The page counter "n / m" of the viewer. */
const counter = (viewer: Locator, page: number, pages: number) =>
  viewer.getByText(`${String(page)} / ${String(pages)}`, { exact: true })

test.describe('the book follows the meeting (E08 T5)', () => {
  test.use({ role: 'secretary' })

  test('opens at the item in progress, follows, pauses on a bookmark, Go to it, and an item not in the book', async ({
    page,
    browser,
  }) => {
    test.setTimeout(480_000)
    const stamp = String(Date.now())
    const titles = [`E2E follow first ${stamp}`, `E2E follow second ${stamp}`, `E2E follow third ${stamp}`]
    const api = new MeetingApi(page)
    const brc = await committeeId(api, 'BRC')
    const created = await api.send<Meeting>(`/forums/${brc}/meetings`, {
      kind: 'ORDINARY',
      title: `E2E follow ${stamp}`,
      startsAt: dhaka(-20),
      endsAt: dhaka(160),
      timeZone: 'Asia/Dhaka',
      mode: 'IN_PERSON',
      location: 'Board Room, Level 12',
    })
    let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For decision')
    if (!section) throw new Error('no section For decision')
    for (const title of titles) {
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title, purpose: 'DECISION', minutes: 15 },
        { version: draft.version },
      )
    }
    const idOf = (title: string) => {
      const id = draft.sections.flatMap((s) => s.items).find((i) => i.title === title)?.id
      if (!id) throw new Error(`no item ${title}`)
      return id
    }
    const ids = titles.map(idOf)
    for (const [i, itemId] of ids.slice(0, 2).entries()) {
      const paper = await api.upload(created.id, `follow-${String(i + 1)}.pdf`, bigPdf(8, 1_000))
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/items/${itemId}/papers`,
        { fileId: paper },
        { version: draft.version },
      )
    }
    // The meeting began 20 minutes ago: its papers are late, and its chair (Demo Board Member) agrees to them.
    const reader = await pageAs(browser, 'boardMember')
    const readerApi = new MeetingApi(reader)
    const late = await readerApi.get<LateRequests>(`/meetings/${created.id}/agenda/late-requests`)
    let version = late.version
    for (const request of late.requests) {
      const answered = await readerApi.send<LateRequests>(
        `/meetings/${created.id}/agenda/late-requests/decisions`,
        { agree: true, itemId: request.itemId, paperId: request.paperId ?? null },
        { version },
      )
      version = answered.version
    }
    draft = await api.get<Draft>(`/meetings/${created.id}/agenda/draft`)
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'In person' },
      { version: draft.version },
    )
    let meeting = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/schedule`, {}, { version: meeting.version })
    await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
    meeting = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/start`, {}, { version: meeting.version })
    await api.send(`/meetings/${created.id}/progress`, { itemId: ids[0] })

    try {
      // The reader's copy: compiled, then copied, by the backend's jobs.
      let mine: Mine = { state: 'NONE' }
      await expect
        .poll(
          async () => {
            mine = await readerApi.get<Mine>(`/meetings/${created.id}/book/mine`)
            return mine.state
          },
          { timeout: 300_000, intervals: [2_000] },
        )
        .toBe('READY')
      const lineOf = (itemId: string) => mine.copy?.items.find((l) => l.itemId === itemId)
      const [first, second] = [lineOf(ids[0]!), lineOf(ids[1]!)]
      const bookPages = mine.copy?.pages ?? 0
      if (!first?.firstPage || !second?.firstPage)
        throw new Error(`the copy does not carry the two papers: ${JSON.stringify({ ids, items: mine.copy?.items })}`)
      // The third item's number, as the reader's agenda gives it.
      const readerAgenda = await readerApi.get<{ sections: { items: { id: string; number?: string | null }[] }[] }>(
        `/meetings/${created.id}/agenda`,
      )
      const third = readerAgenda.sections.flatMap((s) => s.items).find((i) => i.id === ids[2])

      await reader.setViewportSize({ width: 1280, height: 800 })
      await reader.goto(`/meetings/${created.id}?copy=mine`)
      const viewer = reader.getByRole('dialog', { name: /^Board book · / })
      await expect(counter(viewer, first.firstPage, bookPages)).toBeVisible({ timeout: 60_000 })
      const chip = viewer.getByRole('group', { name: 'The meeting now' })
      await expect(chip).toHaveText(`Now: item ${first.number ?? ''}`)
      await assertNoA11yViolations(reader)
      const pages = viewer.getByRole('region', { name: 'Pages' })
      await pages.focus()

      // The secretary moves on: the pages follow, the move is said, focus stays.
      await api.send(`/meetings/${created.id}/progress`, { itemId: ids[1] })
      await expect(counter(viewer, second.firstPage, bookPages)).toBeVisible({ timeout: 20_000 })
      await expect(chip).toHaveText(`Now: item ${second.number ?? ''}`)
      await expect(
        viewer.locator('[aria-live="polite"]').filter({ hasText: `Now: item ${second.number ?? ''}` }),
      ).toHaveCount(1)
      await expect(pages).toBeFocused()

      // A bookmark is the reader's own move: following pauses; Go to it goes back and follows again.
      const contents = viewer.getByRole('navigation', { name: 'Bookmarks' })
      await press(contents.getByRole('button', { name: titles[0] }).first())
      await expect(counter(viewer, first.firstPage, bookPages)).toBeVisible()
      const go = chip.getByRole('button', { name: 'Go to it' })
      await expect(go).toBeVisible()
      await assertNoA11yViolations(reader)
      await press(go)
      await expect(counter(viewer, second.firstPage, bookPages)).toBeVisible()
      await expect(go).toBeHidden()

      // The third item has no papers: not in the reader's book; the pages stay.
      await api.send(`/meetings/${created.id}/progress`, { itemId: ids[2] })
      await expect(chip).toContainText('not in your book', { timeout: 20_000 })
      await expect(chip).toContainText(`Now: item ${third?.number ?? ''}`)
      await expect(counter(viewer, second.firstPage, bookPages)).toBeVisible()

      // At director scale the viewer and the meeting page reflow, with no sideways scroll.
      await expectDirectorFrameBehind(reader)
      for (const width of [1280, 1024, 640, 320]) {
        await reader.setViewportSize({ width, height: 800 })
        expect(await scrollsSideways(reader), `the viewer scrolls sideways at ${String(width)} px`).toBe(false)
      }
      await viewer.getByRole('button', { name: 'Back to the meeting' }).click()
      await expect(viewer).toBeHidden()
      for (const width of [320, 640, 1024, 1280]) {
        await reader.setViewportSize({ width, height: 800 })
        await expectDirectorFrame(reader)
        expect(await scrollsSideways(reader), `the meeting page scrolls sideways at ${String(width)} px`).toBe(false)
      }
      await assertNoA11yViolations(reader)
    } finally {
      await reader.context().close()
    }
  })
})

/** The viewer opens over the meeting page in the director frame (the scale is the frame's). */
async function expectDirectorFrameBehind(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'director')
}

test.describe('the opted-in pages at director scale (E08 T5, board D7)', () => {
  test.use({ role: 'boardMember' })

  test.beforeEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })

  test('the circulation, the minutes and Notifications reflow at 320, 640, 1024 and 1280 px', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(240_000)
    const circulation = await circulateForBrc(browser, `E2E director reflow ${String(Date.now())}`)
    const meetings = await new MeetingApi(page).get<{ id: string; label?: string | null; status: string }[]>(
      '/me/meetings',
    )
    const held = meetings.find((m) => m.label === 'BRC 1/2026')
    const paths = [`/meetings/${circulation}`, ...(held ? [`/meetings/${held.id}/minutes`] : []), '/notifications']
    for (const path of paths) {
      await app.visit(path)
      await expectDirectorFrame(page)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      for (const width of [320, 640, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        expect(await scrollsSideways(page), `${path} scrolls sideways at ${String(width)} px`).toBe(false)
      }
      await assertNoA11yViolations(page)
    }
  })
})
