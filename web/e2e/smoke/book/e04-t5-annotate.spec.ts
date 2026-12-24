import type { Locator, Page } from '@playwright/test'
import { at, bigPdf } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { committeeId, dayFromNow, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E04 T5: a member marks their own board book (boards A1, A2, A3, A5 and A7, test plan). The secretary
 * publishes a Board Risk Committee agenda with two papers, "Liquidity plan" and "Capital plan"; once Demo Director's
 * copy is made, they:
 * - select words on the Liquidity plan's first page and highlight them from the bar;
 * - add a note from the keyboard (Note, Add a note to this page, the arrow keys, Enter, the words, Save);
 * - draw a stroke with the mouse in Draw;
 * - highlight a search result on the Capital plan with "Highlight this".
 * After a reload every mark is there, listed in the Notes panel, and nothing of them is in the browser's storage. Then
 * the Capital plan is replaced and revision 2 published (the late change the seed will hold from E03 T7): in revision
 * 2 the Liquidity plan's three marks are carried forward, and the Capital plan's highlight is "On an earlier version"
 * with Open revision 1, which opens it. At 1440 px in English, under axe and the CSP fixture.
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

/** The marks of a copy as `GET /meetings/{id}/book/annotations` lists them (only what the journey reads). */
interface Marks {
  mine: { id: string; type: string; page: number }[]
  elsewhere: { id: string; type: string; madeOnRevision: number }[]
}

/** Asks for the member's book until its current copy is [revision]: compiled, then copied, by the backend's jobs. */
async function copyReady(api: MeetingApi, id: string, revision: number): Promise<NonNullable<Mine['copy']>> {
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
  if (!mine.copy) throw new Error('no copy')
  return mine.copy
}

/** A scheduled Board Risk Committee meeting with two items, each with its paper (the papers' file ids), agreed. */
async function meetingWithTwoPapers(api: MeetingApi, title: string) {
  const brc = await committeeId(api, 'BRC')
  const day = dayFromNow(36)
  const meeting = await api.send<{ id: string }>(`/forums/${brc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: `${day}T10:00:00`,
    endsAt: `${day}T12:00:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Board Room, Level 12',
  })
  let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections.find((s) => s.title === 'For decision')
  if (!section) throw new Error('no For decision section')
  const papers: Record<string, { item: string; file: string }> = {}
  for (const [name, pages] of [
    ['Liquidity plan', 6],
    ['Capital plan', 5],
  ] as const) {
    draft = await api.send<Draft>(
      `/meetings/${meeting.id}/agenda/items`,
      { kind: 'ITEM', sectionId: section.id, title: name, purpose: 'DECISION', minutes: 30 },
      { version: draft.version },
    )
    const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === name)
    if (!item) throw new Error(`no item ${name}`)
    const file = await api.upload(meeting.id, `${name.toLowerCase().replace(' ', '-')}.pdf`, bigPdf(pages, 2_000))
    draft = await api.send<Draft>(
      `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
      { fileId: file },
      { version: draft.version },
    )
    papers[name] = { item: item.id, file }
  }
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  const liquidity = papers['Liquidity plan']
  const capital = papers['Capital plan']
  if (!liquidity || !capital) throw new Error('no papers')
  return { id: meeting.id, draft, liquidity, capital }
}

/** The viewer's dialog at [revision]. */
const viewerAt = (page: Page, revision: 1 | 2) =>
  page.getByRole('dialog', {
    name: revision === 1 ? /^Board book · .+ · revision 1$/ : /^Board book · .+ · revision 2$/,
  })

/** Drags the mouse over [target]'s box from [from] to [to] (fractions of its width and height). */
async function drag(page: Page, target: Locator, from: [number, number], to: [number, number], steps = 12) {
  const box = await target.boundingBox()
  if (!box) throw new Error('nothing to drag over')
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps })
  await page.mouse.up()
}

test.describe('a member marks their board book at 1440 px (E04 T5)', () => {
  test.use({ ...at(1440), role: 'director' })

  test('highlights, a note from the keyboard and a drawing kept after a reload; carried into revision 2', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(720_000)
    const secretary = await pageAs(browser, 'secretary')
    const office = new MeetingApi(secretary)
    const { id, draft, liquidity, capital } = await meetingWithTwoPapers(office, `E2E book marks ${String(Date.now())}`)
    await office.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })
    const api = new MeetingApi(page)
    const copy = await copyReady(api, id, 1)
    const line = copy.items.find((i) => i.itemId === liquidity.item)
    if (!line?.firstPage) throw new Error('no Liquidity plan in the book')
    const first = line.firstPage
    const total = String(copy.pages)
    const listed = () => api.get<Marks>(`/meetings/${id}/book/annotations?copy=${copy.copyId}`)

    // The Liquidity plan's first page, from its link; the tools once the marks are read, private in Read.
    await app.visit(`/meetings/${id}?copy=mine&item=${liquidity.item}`)
    const viewer = viewerAt(page, 1)
    await expect(viewer.getByText(`${String(first)} / ${total}`, { exact: true })).toBeVisible({ timeout: 30_000 })
    const tools = viewer.getByRole('group', { name: 'Mark the page' })
    await expect(tools.getByRole('button', { name: 'Read' })).toHaveAttribute('aria-pressed', 'true')
    await expect(viewer.getByText('Only you see your notes unless you share one.').first()).toBeVisible()
    const sheet = viewer.getByRole('group', { name: `Page ${String(first)} of ${total}` })
    const words = sheet.locator('.doc-viewer-text span', { hasText: 'Page 1' }).first()
    await expect(words).toBeVisible({ timeout: 30_000 })

    // Words selected in Read: the bar offers Highlight.
    await drag(page, words, [0.02, 0.5], [0.98, 0.5])
    const bar = viewer.getByRole('toolbar', { name: 'Selected words' })
    await expect(bar).toBeVisible()
    await bar.getByRole('button', { name: 'Highlight', exact: true }).click()
    await expect(page.getByText(`Highlight added on page ${String(first)}.`)).toBeVisible()
    await expect(sheet.locator('rect[data-mark]')).not.toHaveCount(0)

    // A note from the keyboard: Note, Add a note to this page, the arrows, Enter, the words, Save.
    await tools.getByRole('button', { name: 'Note', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(viewer.getByText('Click where the note goes, or add it from the keyboard.')).toBeVisible()
    await viewer.getByRole('button', { name: 'Add a note to this page' }).focus()
    await page.keyboard.press('Enter')
    const fresh = viewer.getByRole('button', { name: /^New note at the top right of page \d+\. Arrow keys move it\.$/ })
    await expect(fresh).toBeFocused()
    await expect(viewer.getByRole('note')).toHaveText(
      'Arrow keys move the note. Enter writes it. Escape takes it away.',
    )
    const notePage = /page (\d+)\./.exec((await fresh.getAttribute('aria-label')) ?? '')?.[1] ?? String(first)
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) {
      await page.keyboard.press(key)
    }
    const card = viewer.getByRole('dialog', { name: `Your note · page ${notePage}` })
    const field = card.getByRole('textbox', { name: 'Your note' })
    await expect(field).toBeFocused()
    await page.keyboard.type('Ask treasury about the stress case')
    await assertNoA11yViolations(page)
    await card.getByRole('button', { name: 'Save' }).focus()
    await page.keyboard.press('Enter')
    const marker = viewer.getByRole('button', {
      name: `Your note on page ${notePage}: Ask treasury about the stress case`,
    })
    await expect(marker).toBeFocused()

    // A stroke with the mouse in Draw.
    await tools.getByRole('button', { name: 'Draw', exact: true }).click()
    await expect(viewer.getByRole('button', { name: 'Undo last stroke' })).toBeDisabled()
    await drag(page, sheet, [0.2, 0.16], [0.7, 0.22], 20)
    await expect(sheet.locator('g[data-mark] path')).toHaveCount(1)
    await expect(viewer.getByRole('button', { name: 'Undo last stroke' })).toBeEnabled()
    await viewer.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(tools.getByRole('button', { name: 'Read' })).toHaveAttribute('aria-pressed', 'true')

    // Highlight this: the Capital plan's third page, found by Search (the last "page 3" in the book).
    await viewer.getByRole('region', { name: 'Pages' }).focus()
    await page.keyboard.press('f')
    const search = viewer.getByRole('region', { name: 'Search' })
    // Enter on the field itself: the viewer may still be putting the focus back after Done went away with its bar.
    const field3 = search.getByRole('searchbox', { name: 'Search this book' })
    await field3.fill('page 3')
    await field3.press('Enter')
    const result = search
      .getByRole('list', { name: 'Results' })
      .getByRole('button', { name: /^Page \d+/ })
      .last()
    const target = /^Page (\d+)…/.exec((await result.textContent()) ?? '')?.[1]
    if (!target) throw new Error('no page in the last result')
    await result.click()
    await search.getByRole('button', { name: 'Highlight this' }).click()
    await expect(page.getByText(`Highlight added on page ${target}.`)).toBeVisible({ timeout: 20_000 })

    // Saved: the server lists the four.
    await expect.poll(async () => (await listed()).mine.length, { timeout: 20_000 }).toBe(4)

    // After a reload every mark is back, and the Notes panel lists them; nothing of them is in the browser's storage.
    await page.reload()
    await expect(marker).toBeVisible({ timeout: 30_000 })
    await expect(sheet.locator('rect[data-mark]')).not.toHaveCount(0)
    await expect(sheet.locator('g[data-mark] path')).toHaveCount(1)
    await viewer.getByRole('button', { name: 'Notes', exact: true }).click()
    const notes = viewer.getByRole('region', { name: 'Notes' })
    await expect(notes.getByRole('tab', { name: 'Mine (4)' })).toBeVisible()
    await expect(notes.getByRole('group', { name: 'Your notes' })).toContainText('Ask treasury about the stress case')
    await expect(notes.getByRole('tab', { name: 'Earlier (0)' })).toBeVisible()
    await assertNoA11yViolations(page)
    const stored = await page.evaluate(() =>
      [localStorage, sessionStorage]
        .flatMap((s) => Array.from({ length: s.length }, (_, i) => s.getItem(s.key(i) ?? '') ?? ''))
        .join(' '),
    )
    expect(stored).not.toContain('stress case')

    // Revision 2 replaces the Capital plan: the Liquidity plan's marks are carried forward, the other is earlier.
    await office.replace(capital.file, 'capital-plan.pdf', bigPdf(7, 2_000))
    const next = await office.get<Draft>(`/meetings/${id}/agenda/draft`)
    await office.send(`/meetings/${id}/agenda/publish`, { note: 'Capital plan updated' }, { version: next.version })
    const second = await copyReady(api, id, 2)
    await expect
      .poll(async () => {
        const marks = await api.get<Marks>(`/meetings/${id}/book/annotations?copy=${second.copyId}`)
        return [marks.mine.length, marks.elsewhere.length]
      })
      .toEqual([3, 1])
    await app.visit(`/meetings/${id}?copy=mine&panel=notes`)
    const current = viewerAt(page, 2)
    const panel = current.getByRole('region', { name: 'Notes' })
    await expect(panel.getByRole('tab', { name: 'Mine (3)' })).toBeVisible({ timeout: 30_000 })
    await expect(panel).toContainText('Ask treasury about the stress case')
    await panel.getByRole('tab', { name: 'Earlier (1)' }).click()
    const earlier = panel.getByRole('list', { name: 'On an earlier version' })
    await expect(earlier).toContainText(/Highlight\s*revision 1 · item [\d.]+/)
    await expect(earlier).toContainText('“Page 3”')
    await assertNoA11yViolations(page)
    await earlier.getByRole('button', { name: 'Open revision 1' }).click()
    const older = viewerAt(page, 1)
    await expect(older.getByText('This is revision 1. Your current version is revision 2.')).toBeVisible({
      timeout: 30_000,
    })
    // An earlier version shows its marks but cannot be marked.
    await expect(older.getByRole('group', { name: 'Mark the page' })).toHaveCount(0)

    await secretary.context().close()
  })
})
