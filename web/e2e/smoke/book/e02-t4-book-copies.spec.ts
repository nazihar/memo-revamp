import { readyPanel, meetingWithPaper } from '../../books'
import { at, bigPdf } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { lookOf, sideways } from '../../focus'
import { MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E02 T4: the readers' watermarked copies on the officers' "Board book" panel (design §6, test plan). The
 * secretary publishes a Board Risk Committee agenda with one paper; the backend's jobs compile the book, then make a
 * copy for each reader, and the panel turns to "n copies made, each marked with its reader's name" without a reload.
 * Open the book opens the secretary's own copy in the readers' viewer (E03 T5); See someone's book opens Demo Director's, "Copy for Demo Director", with
 * the name on page 1. The paper is replaced and revision 2 published: "What changed in revision 2" lists the readers who
 * got a new version and the item's line. Demo Director (a member) sees no panel, only their own card (E03 T5). At 1440 px in English by keyboard, and
 * at 390 px in Arabic, under axe and the CSP fixture.
 */

/** The copies line once every copy is made. */
const MADE = /\d+ cop(y|ies) made, each marked with its reader’s name/

/** Replaces the meeting's paper with a new version and publishes the next revision. */
async function replaceAndPublish(api: MeetingApi, id: string, paper: string): Promise<void> {
  await api.replace(paper, 'liquidity-plan.pdf', bigPdf(13, 2_000))
  const draft = await api.get<Draft>(`/meetings/${id}/agenda/draft`)
  await api.send(`/meetings/${id}/agenda/publish`, { note: 'Liquidity plan updated' }, { version: draft.version })
}

test.describe('the readers’ copies at 1440 px (E02 T4)', () => {
  test.use({ ...at(1440), role: 'secretary' })

  test('copies are made after publishing; the secretary opens hers and Demo Director’s; revision 2 says what changed; a member sees no panel', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(420_000)
    const api = new MeetingApi(page)
    const { id, draft, paper } = await meetingWithPaper(api, `E2E copies ${String(Date.now())}`)
    await api.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })

    // The panel: the book ready, then the copies made, with no reload.
    await app.visit(`/meetings/${id}`)
    const panel = await readyPanel(page, 'Board book', /Revision 1 · \d+ pages/)
    await expect(panel).toContainText(/Making copies… \d+ of \d+|\d+ cop(y|ies) made/, { timeout: 30_000 })
    await expect(panel).toContainText(MADE, { timeout: 150_000 })
    await expect(panel.getByRole('progressbar')).toHaveCount(0)
    await expect(panel.getByText(/What changed/)).toHaveCount(0)
    await app.checkA11y()

    // Open the book by keyboard: the secretary's own copy, marked with its code on page 1.
    const open = panel.getByRole('button', { name: 'Open the book' })
    await open.focus()
    await page.keyboard.press('Enter')
    const mine = page
      .getByRole('dialog', { name: /^Board book · / })
      .filter({ has: page.getByRole('button', { name: /^Revision 1, / }) })
    await expect(mine.getByRole('group', { name: /^Page 1 of \d+$/ })).toContainText(/ · Copy [0-9A-Z]{8}/, {
      timeout: 30_000,
    })
    await expect(page).toHaveURL(/[?&]copy=/)
    // The meeting's policy is PRINT (E03 T6): Print on one's own current copy, never Download.
    await expect(mine.getByRole('button', { name: 'Print', exact: true })).toBeVisible()
    await expect(mine.getByRole('button', { name: /download/i })).toHaveCount(0)
    await assertNoA11yViolations(page)
    // The first Escape closes the Bookmarks panel beside the pages (E03 T5), the second the viewer.
    await page.keyboard.press('Escape')
    await expect(mine.getByRole('region', { name: 'Bookmarks' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(mine).toBeHidden()
    await expect(open).toBeFocused()

    // See someone's book: Demo Director's copy, their name on page 1.
    const see = panel.getByRole('button', { name: 'See someone’s book' })
    await see.press('Enter')
    const picker = page.getByRole('dialog', { name: 'See someone’s book' })
    await picker.getByRole('combobox', { name: /Person/ }).click()
    await page.getByRole('option', { name: 'Demo Director', exact: true }).click()
    await picker.getByRole('button', { name: 'Open their book' }).click()
    const theirs = page.getByRole('dialog', { name: /^Copy for Demo Director · / })
    await expect(theirs.getByRole('group', { name: /^Page 1 of \d+$/ })).toContainText('Demo Director', {
      timeout: 30_000,
    })
    await expect(page).toHaveURL(/[?&]as=/)
    await assertNoA11yViolations(page)
    await page.keyboard.press('Escape')
    await expect(theirs).toBeHidden()
    await expect(see).toBeFocused()

    // Revision 2 replaces the paper: new copies, and what changed for whom.
    await replaceAndPublish(api, id, paper)
    await app.visit(`/meetings/${id}`)
    const second = await readyPanel(page, 'Board book', /Revision 2 · \d+ pages/)
    await expect(second).toContainText(MADE, { timeout: 150_000 })
    const changed = second.getByText('What changed in revision 2')
    await changed.focus()
    await page.keyboard.press('Enter')
    await expect(second).toContainText(/New version for \d+ (person|people) · \d+ unchanged/)
    await expect(second.getByText(/^\d+ (person|people): 1 item changed$/)).toBeVisible()
    await expect(
      second.getByRole('listitem').filter({ hasText: /^Item [\d.]+ · Liquidity plan: paper replaced$/ }),
    ).toHaveCount(1)
    await app.checkA11y()

    // Demo Director, a member, reads the agenda with no panel.
    const director = await pageAs(browser, 'director')
    await director.goto(`/meetings/${id}`)
    await expect(director.getByRole('region', { name: 'Agenda', exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(director.getByText('Liquidity plan').first()).toBeVisible()
    await expect(director.getByRole('region', { name: 'Board book', exact: true })).toHaveCount(0)
    await expect(director.getByRole('region', { name: 'Your board book' })).toBeVisible()
    await director.context().close()
  })
})

test.describe('the readers’ copies at 390 px in Arabic (E02 T4)', () => {
  test.use({ ...at(390), role: 'secretary' })

  test('the copies and what changed read right to left on a phone', async ({ app, page }) => {
    test.setTimeout(420_000)
    const api = new MeetingApi(page)
    const { id, draft, paper } = await meetingWithPaper(api, `E2E copies phone ${String(Date.now())}`)
    await api.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })
    await lookOf(page, 'light', 'ar')
    await app.visit(`/meetings/${id}`)
    const panel = await readyPanel(page, 'كتاب المجلس', /النسخة 1 ·/)
    await expect(panel).toContainText(/أُعدّت .+، تحمل كل منها اسم قارئها/, { timeout: 150_000 })

    await replaceAndPublish(api, id, paper)
    await app.visit(`/meetings/${id}`)
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    const second = await readyPanel(page, 'كتاب المجلس', /النسخة 2 ·/)
    await expect(second).toContainText(/أُعدّت .+، تحمل كل منها اسم قارئها/, { timeout: 150_000 })
    const changed = second.getByText('ما الذي تغيّر في النسخة 2')
    expect((await changed.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await changed.click()
    await expect(second).toContainText(/نسخة جديدة لـ.+ · [\d٠-٩]+ دون تغيير/)
    await expect(second).toContainText(/Liquidity plan: استُبدلت ورقة/)
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()

    // Open the book: the secretary's own copy.
    const open = second.getByRole('button', { name: 'فتح الكتاب' })
    expect((await open.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await open.click()
    const mine = page.getByRole('dialog', { name: /^كتاب المجلس · / })
    await expect(mine.getByRole('group', { name: /^الصفحة 1 من \d+$/ }).locator('canvas')).toBeVisible({
      timeout: 30_000,
    })
    await assertNoA11yViolations(page)
    await mine.getByRole('button', { name: 'العودة إلى الاجتماع' }).click()
    await expect(mine).toBeHidden()
    await expect(open).toBeFocused()
  })
})
