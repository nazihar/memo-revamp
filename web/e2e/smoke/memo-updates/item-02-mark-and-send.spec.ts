import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../../auth'
import { at, bigPdf } from '../../committee-pages'
import { openMemoAction } from '../../decide'
import { drag } from '../../drag'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { submittedMemo } from '../../memo-updates'
import { pageAs } from '../../roles'

/**
 * Mark a memo and choose what to send (feature updates, item 2, boards 5 and 6). Demo Head of Credit reads Demo User's
 * memo, highlights words and writes about them, adds a note and draws a line: all of it theirs alone. Returning the
 * memo offers the two comments, neither of them ticked, and never the drawing; one is sent. Demo User sees that one on
 * the note sheet, opens it on the page with "Show on the page", and is told of nothing else, on screen or by the API.
 *
 * The memo's pages are given here (a PDF of three pages) because the PR stack has no document server to make them from
 * the Word file; the marks, the decision and who sees what are the server's own.
 */

/** What the journey reads of `GET /memos/{id}/marks`. */
interface Marks {
  marks: { id: string; type: string; sent?: unknown }[]
}

const SENT = 'Which valuation is this?'
const KEPT = 'Ask the branch before Sunday'

/** Every version of every file on [page] reads as the same three-page PDF. */
async function withPages(page: Page): Promise<void> {
  await page.route(/\/api\/v1\/files\/[^/]+\/versions\/[^/]+\/renditions$/, async (route) => {
    const answer = await route.fetch()
    await route.fulfill({ response: answer, json: { ...((await answer.json()) as object), preview: 'PDF' } })
  })
  await page.route(/\/renditions\/pdf$/, (route) =>
    route.fulfill({ contentType: 'application/pdf', body: bigPdf(3, 100) }),
  )
}

test.describe('at 1440 px', () => {
  test.use({ ...at(1440), role: 'user' })

  test('marks stay private; only the ticked comment goes with the decision, and opens on its page', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(120_000)
    const memoUrl = await submittedMemo(page, `E2E marks ${String(Date.now())}`)
    const memoId = new URL(memoUrl).pathname.split('/').pop() ?? ''
    const head = await pageAs(browser, 'headCredit')
    await head.setViewportSize({ width: 1440, height: 900 })
    await withPages(head)
    await withPages(page)
    const marksOf = async (who: Page) =>
      ((await (await who.request.get(`/api/v1/memos/${memoId}/marks`)).json()) as Marks).marks

    // The approver reads the document (the memo's Open button needs the document server) and marks its first page.
    await head.goto(`${memoUrl}/document?mode=view`)
    await expect(head.getByText('Version 1, current')).toBeVisible()
    const first = head.getByRole('group', { name: 'Page 1 of 3' })
    const words = first.locator('.doc-viewer-text span', { hasText: 'Page 1' }).first()
    await expect(words).toBeVisible({ timeout: 30_000 })
    const tools = head.getByRole('group', { name: 'Mark the page' })
    await expect(tools.getByRole('button', { name: 'Highlight', exact: true })).toBeVisible()

    // Selected words, highlighted with something to say about them.
    await drag(head, words, [0.02, 0.5], [0.98, 0.5])
    await head
      .getByRole('toolbar', { name: 'Selected words' })
      .getByRole('button', { name: 'Highlight and add a note', exact: true })
      .click()
    const card = head.getByRole('dialog', { name: /^Your (note|highlight) · page 1$/ })
    await card.getByRole('textbox').fill(SENT)
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(card.getByText('Only you can see this note.')).toBeVisible()
    await card.getByRole('button', { name: 'Close the note' }).click()
    // A highlight has no marker of its own to go back to: the pages take the focus.
    await expect(head.getByRole('region', { name: 'Pages' })).toBeFocused()

    // A note of their own from the keyboard.
    await tools.getByRole('button', { name: 'Note', exact: true }).press('Enter')
    await head.getByRole('button', { name: 'Add without a mouse' }).press('Enter')
    await expect(head.getByRole('button', { name: /^New note at the top right of page 1\./ })).toBeFocused()
    await head.keyboard.press('ArrowDown')
    await head.keyboard.press('Enter')
    await card.getByRole('textbox').fill(KEPT)
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(card).toHaveCount(0)

    // And a drawn line.
    await tools.getByRole('button', { name: 'Draw', exact: true }).click()
    await drag(head, first, [0.2, 0.3], [0.7, 0.36], 20)
    await head.getByRole('button', { name: 'Done', exact: true }).click()
    await expect.poll(async () => (await marksOf(head)).length, { timeout: 20_000 }).toBe(3)

    await head.getByRole('button', { name: 'Notes', exact: true }).click()
    const notes = head.getByRole('region', { name: 'Notes' })
    await expect(notes.getByRole('group', { name: 'Your notes' })).toContainText(KEPT)
    await expect(notes).toContainText('Only you see these. When you decide, you choose which comments to send.')
    await expect(notes).toContainText('Drawings always stay private.')
    await assertNoA11yViolations(head)

    // Nobody else is told of them.
    expect(await marksOf(page)).toEqual([])

    // Returning the memo: both comments offered, none ticked, the drawing not among them.
    await head.getByRole('link', { name: 'Back to the memo' }).click()
    await openMemoAction(head, 'Return')
    const dialog = head.getByRole('dialog')
    await dialog.getByRole('textbox', { name: /Remark/ }).fill('Please see my comment.')
    const offered = dialog.getByRole('region', { name: 'Send your comments too (0 of 2)' })
    await expect(offered.getByRole('checkbox')).toHaveCount(2)
    await expect(offered.getByRole('checkbox', { checked: true })).toHaveCount(0)
    await offered.getByRole('checkbox', { name: SENT }).check()
    await expect(dialog.getByRole('region', { name: 'Send your comments too (1 of 2)' })).toBeVisible()
    await assertNoA11yViolations(head)
    await dialog.getByRole('button', { name: 'Return', exact: true }).click()
    await confirmIfAsked(head, demoSecret('MEMO_DEMO_TOTP_SECRET'), head.getByText('Done.'))
    await expect(head.getByText('Done.')).toBeVisible()
    await head.context().close()

    // The initiator reads the one comment on the note sheet; the other and the drawing are nowhere.
    await page.goto(memoUrl)
    await page.getByRole('tab', { name: /^Note sheet/ }).click()
    const sent = page.getByRole('list', { name: 'Comments on the document' })
    await expect(sent.getByRole('listitem')).toHaveCount(1)
    await expect(sent.getByRole('listitem')).toContainText('Comment 1 · Page 1 · Version 1')
    await expect(sent.getByRole('listitem')).toContainText(SENT)
    await app.checkA11y()
    const said = await (await page.request.get(`/api/v1/memos/${memoId}/notes`)).text()
    expect(said).toContain(SENT)
    expect(said).not.toContain(KEPT)
    expect(await marksOf(page)).toEqual([])

    // On the page: the comment open where it was made, read-only.
    await sent.getByRole('link', { name: 'Show on the page' }).click()
    const shown = page.getByRole('dialog', { name: 'Demo Head of Credit · page 1' })
    await expect(shown).toContainText(SENT, { timeout: 30_000 })
    await expect(shown.getByRole('textbox')).toHaveCount(0)
    await expect(page.getByText(KEPT)).toHaveCount(0)
    await app.checkA11y()
  })
})
