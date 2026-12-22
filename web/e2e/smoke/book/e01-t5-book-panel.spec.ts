import { confirmIfAsked, demoSecret, STEP_UP_AR } from '../../auth'
import { BOOK_ITEM as ITEM, meetingWithPaper, readyPanel } from '../../books'
import { at, isPhone } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { lookOf, sideways } from '../../focus'
import { MeetingApi } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E01 T5: the officers' "Board book" panel on the meeting page's Agenda tab and the book in the document
 * viewer (design §6, test plan). The secretary publishes a Board Risk Committee agenda with one paper; the book is
 * planned at once and compiled by the backend's jobs (the local stack or CI's), and the panel turns from planning or
 * compiling to ready without a reload. Then: Open the book (page 1, the bookmarks, an entry, Escape and the browser's
 * Back), See someone's book, and a member (Demo Director sits on the committee) sees no panel. At 1440 px in English
 * and 390 px in Arabic, under axe and the CSP fixture, by keyboard where it matters.
 */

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
    // The book's state, said politely (the copies' progress has a live region of its own, E02 T4).
    await expect(panel.getByRole('status').first()).toContainText(/Revision 1 · \d+ pages/)
    const agenda = page.getByRole('region', { name: 'Agenda', exact: true })
    expect((await panel.boundingBox())?.y ?? 0).toBeLessThan((await agenda.boundingBox())?.y ?? 0)
    await app.checkA11y()

    // Open the book by keyboard: page 1, the bookmarks beside the pages, no download.
    const open = panel.getByRole('button', { name: 'Open the book' })
    await open.focus()
    await page.keyboard.press('Enter')
    const viewer = page.getByRole('dialog', { name: /^Board book · / })
    const first = viewer.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')
    // The book itself carries no reader's name, so it asks for a step-up once the session's last code is past the
    // organisation's window (PR #409 security review M4); a long run gets there, a short one may not.
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), first)
    await expect(first).toBeVisible({ timeout: 30_000 })
    await expect(viewer.getByText(/^1 \/ \d+$/)).toBeVisible()
    // The book, or the secretary's own copy once it is made (E02 T4).
    await expect(page).toHaveURL(/[?&](book|copy)=/)
    const bookmarks = viewer.getByRole('navigation', { name: 'Bookmarks' })
    await expect(bookmarks).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'Bookmarks' })).toHaveAttribute('aria-expanded', 'true')
    for (const entry of ['Cover', 'Contents', 'For decision', 'liquidity-plan.pdf']) {
      await expect(bookmarks.getByRole('button', { name: entry, exact: true }).first()).toBeVisible()
    }
    await expect(bookmarks.getByRole('button', { name: ITEM })).toBeVisible()
    // Never a download here: the meeting's policy is PRINT (E03 T6), and the book without a reader's name has none.
    await expect(viewer.getByRole('button', { name: /download/i })).toHaveCount(0)
    await assertNoA11yViolations(page)
    // A bookmark moves the pages and the focus to its page.
    await bookmarks.getByRole('button', { name: 'liquidity-plan.pdf', exact: true }).first().press('Enter')
    await expect(viewer.getByText(/^1 \/ \d+$/)).toBeHidden()
    await expect(viewer.getByRole('region', { name: 'Pages' })).toBeFocused()
    // Escape is Back to the meeting: the focus returns to Open the book, the address loses the book.
    await page.keyboard.press('Escape')
    await expect(viewer).toBeHidden()
    await expect(open).toBeFocused()
    await expect(page).not.toHaveURL(/[?&](book|copy)=/)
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
    // Their book as them, or their copy once it is made (E02 T4).
    const theirs = page.getByRole('dialog', { name: /^Board book · .* · as |^Copy for / })
    const theirFirst = theirs.getByRole('group', { name: /^Page 1 of \d+$/ }).locator('canvas')
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), theirFirst)
    await expect(theirFirst).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveURL(/[?&]as=/)
    await theirs.getByRole('button', { name: 'Back to the meeting' }).click()
    await expect(theirs).toBeHidden()
    await expect(see).toBeFocused()

    // A member of the committee reads the agenda with no panel.
    const director = await pageAs(browser, 'director')
    await director.goto(`/meetings/${id}`)
    await expect(director.getByRole('region', { name: 'Agenda', exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(director.getByText('Liquidity plan').first()).toBeVisible()
    await expect(director.getByRole('region', { name: 'Board book', exact: true })).toHaveCount(0)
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
    const first = viewer.getByRole('group', { name: /^الصفحة 1 من \d+$/ }).locator('canvas')
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), first, STEP_UP_AR)
    await expect(first).toBeVisible({ timeout: 30_000 })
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
