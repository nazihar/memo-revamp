import type { Page } from '@playwright/test'
import { moreOptionsRow, openDraftNotes } from '../draft'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { pageAs } from '../roles'

/**
 * Search (Phase 3 E05 test plan T8, ADR-0054): a note's words find the memo for its initiator, through the box in the
 * top bar, and a person who may not read the memo finds nothing; the search is saved and reopened from the Saved
 * searches page. The top bar's search button opens the search palette (redesign E03 T3) with ⌘K, Ctrl K or "/"; on a
 * phone it is an icon that goes to the Search page. An attachment's words find it once its text is extracted, which needs the text extractor (Tika): it
 * runs with the documents stack (nightly and on dev), so that test skips itself on the PR stack, as the editing journey
 * does. Each run writes a new memo with words of its own.
 */
/** Searches from the search palette: the words go in the page's address fragment, never in a request's URL. */
async function searchFor(page: Page, words: string) {
  await page.getByRole('button', { name: /^Search memos/ }).click()
  const box = page.getByRole('dialog', { name: 'Search memos' }).getByRole('combobox', { name: 'Search memos' })
  await box.fill(words)
  await box.press('Enter')
  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.hash.startsWith('#q='))
}

test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test("a note's words find the memo; someone without access finds nothing; the search is saved and reopened", async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(120_000)
    const stamp = String(Date.now())
    const subject = `E2E search ${stamp}`
    // A word no other memo has: letters and this run's digits form one word.
    const word = `quokka${stamp}`
    await app.visit('/memos/new')
    await chooseMemoType(page, 'General memo')
    await page.getByLabel('Subject').fill(subject)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()

    // On a draft the notes are a row of More options (the `Draft` board, 2026-12-13), opened in a dialog.
    const notes = await openDraftNotes(page)
    await notes.getByRole('button', { name: 'Write a note' }).click()
    const dialog = page.getByRole('dialog', { name: 'Write a note' })
    await dialog.getByRole('textbox', { name: 'Note' }).click()
    await page.keyboard.type(`The ${word} schedule is attached.`)
    await dialog.getByRole('button', { name: 'Post note' }).click()
    await expect(dialog).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(notes).toBeHidden()

    // The note is indexed with the change: found at once, with where the words were found.
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    await searchFor(page, word)
    const result = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: subject }) })
    await expect(result).toBeVisible()
    await expect(result.getByText(/^Found in: a note by /)).toBeVisible()
    await expect(result.locator('mark', { hasText: word })).toBeVisible()
    expect(
      requests.filter((url) => url.includes(word)),
      'search words in a request URL',
    ).toEqual([])
    await app.checkA11y()

    // Saving says what is saved (redesign E06 §4.1); the toast leads to Saved searches, where the row shows the words.
    await page.getByRole('button', { name: 'Save this search' }).click()
    const save = page.getByRole('dialog', { name: 'Save this search' })
    await expect(save.getByRole('list', { name: 'What is saved' })).toContainText(`“${word}”`)
    await save.getByLabel('Name').fill(`Quokka ${stamp}`)
    await expect(save.getByText(`${String(`Quokka ${stamp}`.length)} / 100`)).toBeVisible()
    await save.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Search saved.')).toBeVisible()
    await page.getByRole('button', { name: 'View saved searches' }).click()
    await expect(page).toHaveURL((url) => url.pathname === '/search/saved')
    const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: `Quokka ${stamp}` }) })
    await expect(row.getByText(`“${word}”`)).toBeVisible()
    await row.getByRole('link', { name: `Quokka ${stamp}`, exact: true }).click()
    await expect(page.getByRole('link', { name: subject })).toBeVisible()

    // A result opens the memo, which leads back to the same results (redesign E05 §4.1): through the history, so the
    // words stay in the fragment and never reach a server.
    await page.getByRole('link', { name: subject }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    expect(page.url()).not.toContain(word)
    await page.getByRole('link', { name: 'Back to Search' }).click()
    await expect(page.getByRole('link', { name: subject })).toBeVisible()

    // The head of finance takes no part in the memo and may not read it: nothing is found.
    const other = await pageAs(browser, 'headFinance')
    await other.goto('/inbox')
    await searchFor(other, word)
    await expect(other.getByText(/^No memos match\./)).toBeVisible()
    await expect(other.getByRole('link', { name: subject })).toHaveCount(0)
    await other.context().close()
  })

  test("an attachment's words find the memo once its text is extracted", async ({ app, page }) => {
    // The text extractor runs with the documents stack, as the document server does (ci/e2e-stack.sh E2E_DOCUMENTS).
    const editing = await page.request.get('/api/v1/files/editing')
    test.skip(!editing.ok() || !((await editing.json()) as { enabled: boolean }).enabled, 'no documents stack here')
    test.setTimeout(180_000)
    const stamp = String(Date.now())
    const subject = `E2E search attachment ${stamp}`
    const word = `wombat${stamp}`
    await app.visit('/memos/new')
    await chooseMemoType(page, 'General memo')
    await page.getByLabel('Subject').fill(subject)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    // On a draft the attachments are a row of More options, opened in a dialog (the `Draft` board, 2026-12-13).
    const attachments = (await moreOptionsRow(page, 'Add file', 'Attachments')).getByRole('region', {
      name: 'Attachments',
    })
    await attachments.getByLabel('Add an attachment').setInputFiles({
      name: 'rent-schedule.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(`Rent schedule for floors 3 and 4.\nThe ${word} clause applies from January.\n`),
    })
    await expect(attachments.getByRole('listitem').filter({ hasText: 'rent-schedule.txt' })).toBeVisible()

    // Extraction and indexing run in the background: search again (from another page, so it is asked anew) until found.
    await expect(async () => {
      await app.visit('/inbox')
      await searchFor(page, word)
      await expect(page.getByRole('link', { name: subject })).toBeVisible({ timeout: 3000 })
    }).toPass({ timeout: 120_000, intervals: [3000] })
    await expect(page.getByText('Found in: an attachment, rent-schedule.txt')).toBeVisible()
  })
})

/** The palette and the shortcuts (redesign E03 T3, research Q2). */
test.describe('the search palette', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('⌘K, Ctrl K and "/" open it with focus in the field; Escape closes it; Enter searches', async ({
    app,
    page,
  }) => {
    await app.visit('/search/saved')
    const button = page.getByRole('button', { name: /^Search memos/ })
    await expect(button).toBeVisible()
    expect(Math.round((await button.boundingBox())?.width ?? 0)).toBe(280)
    const dialog = page.getByRole('dialog', { name: 'Search memos' })
    const field = dialog.getByRole('combobox', { name: 'Search memos' })

    for (const keys of ['Control+k', 'Meta+k', '/']) {
      await page.getByRole('heading', { level: 1 }).click()
      await page.keyboard.press(keys)
      await expect(dialog).toBeVisible()
      await expect(field).toBeFocused()
      if (keys === '/') await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(button).toBeFocused()
    }

    await button.click()
    await expect(dialog.getByRole('option', { name: 'All saved searches' })).toBeVisible()
    await field.fill('lease schedule')
    await field.press('Enter')
    await expect(page).toHaveURL((url) => url.pathname === '/search' && url.hash === '#q=lease%20schedule')
    await expect(dialog).toBeHidden()
  })

  test('fills the top bar at 800 px', async ({ app, page }) => {
    await page.setViewportSize({ width: 800, height: 800 })
    await app.visit('/search/saved')
    const button = page.getByRole('button', { name: /^Search memos/ })
    await expect(button).toBeVisible()
    // Between the navigation button and the bell: well over the 280 px it has on wide screens.
    expect((await button.boundingBox())?.width ?? 0).toBeGreaterThan(400)
  })

  test('is a search icon on a phone that opens the Search page', async ({ app, page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit('/search/saved')
    await expect(page.getByRole('button', { name: /^Search memos/ })).toHaveCount(0)
    const icon = page.getByRole('banner').getByRole('link', { name: 'Search memos' })
    const box = await icon.boundingBox()
    expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(44)
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44)
    await icon.click()
    await expect(page).toHaveURL((url) => url.pathname === '/search')
    await expect(page.getByRole('dialog', { name: 'Search memos' })).toHaveCount(0)
  })
})
