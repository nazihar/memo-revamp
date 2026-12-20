import type { Page } from '@playwright/test'
import { at, bigPdf, isPhone } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { lookOf, sideways } from '../../focus'
import { committeeId, dayFromNow, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E01 T5: the officers' "Board book" panel on the meeting page's Agenda tab and the book in the document
 * viewer (design §6, test plan). The secretary publishes a Board Risk Committee agenda with one paper; the book is
 * planned at once and compiled by the backend's jobs (the local stack or CI's), and the panel turns from planning or
 * compiling to ready without a reload. Then: Open the book (page 1, the bookmarks, an entry, Escape and the browser's
 * Back), See someone's book, and a member (Demo Director sits on the committee) sees no panel. At 1440 px in English
 * and 390 px in Arabic, under axe and the CSP fixture, by keyboard where it matters.
 */

/** The item's bookmark: its number, then its title (the book's own words, `BookWords.line`). */
const ITEM = /^[\d.]+\. Liquidity plan$/

/** A scheduled Board Risk Committee meeting with "Liquidity plan" and its 12-page paper, agreed by the chair. */
async function meetingWithPaper(api: MeetingApi, title: string): Promise<{ id: string; draft: Draft }> {
  const brc = await committeeId(api, 'BRC')
  const day = dayFromNow(35)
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
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Liquidity plan', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Liquidity plan')
  if (!item) throw new Error('no item')
  const file = await api.upload(meeting.id, 'liquidity-plan.pdf', bigPdf(12, 2_000))
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
    { fileId: file },
    { version: draft.version },
  )
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  return { id: meeting.id, draft }
}

/** The panel once the book is ready: planned at publication, then compiled by the jobs, asked again every 2 s. */
async function readyPanel(page: Page, name: string, ready: RegExp) {
  const panel = page.getByRole('region', { name })
  await expect(panel).toBeVisible({ timeout: 20_000 })
  await expect(panel).toContainText(ready, { timeout: 150_000 })
  return panel
}

test.describe('the Board book panel at 1440 px (E01 T5)', () => {
  test.use({ ...at(1440), role: 'secretary' })

  test('publishing compiles the book; the secretary opens it with its bookmarks and as someone; a member sees no panel', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const api = new MeetingApi(page)
    const { id } = await meetingWithPaper(api, `E2E book ${String(Date.now())}`)

    // The Publish dialog says the book will be compiled.
    await app.visit(`/meetings/${id}/agenda`)
    await page.getByRole('button', { name: 'Publish revision 1' }).click()
    const publishing = page.getByRole('dialog', { name: 'Publish revision 1 of the agenda' })
    await expect(publishing).toContainText('The board book will be compiled for everyone the agenda is for.')
    await app.checkA11y()
    await publishing.getByRole('button', { name: 'Publish' }).press('Enter')
    await expect(page.getByText('Revision 1 of the agenda is published.').first()).toBeAttached()

    // The Agenda tab: the panel above the agenda, from planning or compiling to ready with no reload.
    await app.visit(`/meetings/${id}`)
    const panel = page.getByRole('region', { name: 'Board book' })
    await expect(panel).toContainText(/Planning the book|Compiling… \d+ of \d+ pages|Revision 1 · \d+ pages/, {
      timeout: 20_000,
    })
    await readyPanel(page, 'Board book', /Revision 1 · \d+ pages/)
    await expect(panel).toContainText(/versions? for \d+ (people|person)/)
    await expect(panel.getByRole('status')).toContainText(/Revision 1 · \d+ pages/)
    const agenda = page.getByRole('region', { name: 'Agenda', exact: true })
    expect((await panel.boundingBox())?.y ?? 0).toBeLessThan((await agenda.boundingBox())?.y ?? 0)
    await app.checkA11y()

    // Open the book by keyboard: page 1, the bookmarks beside the pages, no download.
    const open = panel.getByRole('button', { name: 'Open the book' })
    await open.focus()
    await page.keyboard.press('Enter')
    const viewer = page.getByRole('dialog', { name: /^Board book · / })
    await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })
    await expect(viewer.getByText(/^1 \/ \d+$/)).toBeVisible()
    await expect(page).toHaveURL(/[?&]book=/)
    const bookmarks = viewer.getByRole('navigation', { name: 'Bookmarks' })
    await expect(bookmarks).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'Bookmarks' })).toHaveAttribute('aria-expanded', 'true')
    for (const entry of ['Cover', 'Contents', 'For decision', 'liquidity-plan.pdf']) {
      await expect(bookmarks.getByRole('button', { name: entry, exact: true }).first()).toBeVisible()
    }
    await expect(bookmarks.getByRole('button', { name: ITEM })).toBeVisible()
    await expect(viewer.getByRole('button', { name: /download|print/i })).toHaveCount(0)
    await assertNoA11yViolations(page)
    // A bookmark moves the pages and the focus to its page.
    await bookmarks.getByRole('button', { name: 'liquidity-plan.pdf', exact: true }).first().press('Enter')
    await expect(viewer.getByText(/^1 \/ \d+$/)).toBeHidden()
    await expect(viewer.getByRole('region', { name: 'Pages' })).toBeFocused()
    // Escape is Back to the meeting: the focus returns to Open the book, the address loses the book.
    await page.keyboard.press('Escape')
    await expect(viewer).toBeHidden()
    await expect(open).toBeFocused()
    await expect(page).not.toHaveURL(/[?&]book=/)
    // The browser's Back closes it too.
    await open.press('Enter')
    await expect(viewer).toBeVisible()
    await page.goBack()
    await expect(viewer).toBeHidden()

    // See someone's book: Demo Director's, opened as them.
    const see = panel.getByRole('button', { name: 'See someone’s book' })
    await see.click()
    const picker = page.getByRole('dialog', { name: 'See someone’s book' })
    await app.checkA11y()
    await picker.getByRole('combobox', { name: /Person/ }).click()
    await page
      .getByRole('option', { name: /Director/ })
      .first()
      .click()
    await picker.getByRole('button', { name: 'Open their book' }).click()
    const theirs = page.getByRole('dialog', { name: /^Board book · .* · as / })
    await expect(theirs.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })
    await expect(page).toHaveURL(/[?&]as=/)
    await theirs.getByRole('button', { name: 'Back to the meeting' }).click()
    await expect(theirs).toBeHidden()
    await expect(see).toBeFocused()

    // A member of the committee reads the agenda with no panel.
    const director = await pageAs(browser, 'director')
    await director.goto(`/meetings/${id}`)
    await expect(director.getByRole('region', { name: 'Agenda', exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(director.getByText('Liquidity plan').first()).toBeVisible()
    await expect(director.getByRole('region', { name: 'Board book' })).toHaveCount(0)
    await director.context().close()
  })
})

test.describe('the Board book panel at 390 px in Arabic (E01 T5)', () => {
  test.use({ ...at(390), role: 'secretary' })

  test('the panel and the book read right to left on a phone, the bookmarks over the pages when asked for', async ({
    app,
    page,
  }) => {
    test.setTimeout(300_000)
    const api = new MeetingApi(page)
    const { id, draft } = await meetingWithPaper(api, `E2E book phone ${String(Date.now())}`)
    await api.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })

    await lookOf(page, 'light', 'ar')
    await app.visit(`/meetings/${id}`)
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    const panel = await readyPanel(page, 'كتاب المجلس', /النسخة 1 ·/)
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()

    const open = panel.getByRole('button', { name: 'فتح الكتاب' })
    expect((await open.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await open.click()
    const viewer = page.getByRole('dialog', { name: /^كتاب المجلس · / })
    await expect(viewer.getByRole('group', { name: /^الصفحة 1 من \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })
    // On a phone the bookmarks wait behind their button, then lie over the pages.
    const toggle = viewer.getByRole('button', { name: 'الإشارات المرجعية' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.click()
    const bookmarks = viewer.getByRole('navigation', { name: 'الإشارات المرجعية' })
    await expect(bookmarks).toBeVisible()
    expect(isPhone(390)).toBe(true)
    await assertNoA11yViolations(page)
    await bookmarks.getByRole('button', { name: ITEM }).click()
    await expect(bookmarks).toBeHidden()
    await expect(viewer.getByRole('region', { name: 'الصفحات' })).toBeFocused()
    await viewer.getByRole('button', { name: 'العودة إلى الاجتماع' }).click()
    await expect(viewer).toBeHidden()
    await expect(open).toBeFocused()
  })
})
