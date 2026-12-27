import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../cycle'
import { uploadWordFile } from '../draft'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { expectVisibleFocus, LOOKS, lookOf, sideways, stopsInMain } from '../focus'
import { chooseLanguage, chooseTheme } from '../preferences'
import { pageAs } from '../roles'

/**
 * The Inbox (redesign E04, design §4; the tabs by purpose, 2026-12-14). T5, the frame: the tabs segmented in the
 * board's order at 1280 px and as pills that scroll at 390 px, each an address; Ongoing as a table (a list of cards on
 * phones). Every visit runs axe and the CSP fixture, in light, dark and Arabic. The tab tasks (T6–T9, T12, T13) append
 * their parts below; each run writes a memo.
 */

/** The tabs everyone has, in the board's order (Committee actions and Team come and go with the person). */
const EVERYONE = ['Waiting for you', 'Drafts', 'Ongoing', 'Ended']

/** Creates a Credit under authority memo with its document and submits it (the credit desk routes it). */
async function sendMemo(page: Page, subject: string) {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'Credit under authority')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  await uploadWordFile(page, subject, 'memo.docx')
  await page.getByRole('button', { name: 'Submit for approval' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
}

/** Sends a credit-desk memo as Demo User. */
async function sendToDesk(browser: Browser, subject: string) {
  const user = await pageAs(browser, 'user')
  await sendMemo(user, subject)
  await user.context().close()
}

/** The names of the tabs shown, without the counts' digits. */
async function tabNames(page: Page, list = 'Memos'): Promise<string[]> {
  const names = await page.getByRole('tablist', { name: list }).getByRole('tab').allTextContents()
  return names.map((name) => name.replace(/[\d٠-٩]+$/, ''))
}

test.describe('the Inbox frame', () => {
  test.use({ role: 'user' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 800 } })

    test('the tabs are segmented in the board’s order, each an address; Ongoing is a table, in light, dark and Arabic', async ({
      app,
      page,
    }) => {
      test.setTimeout(180_000)
      const subject = `E2E inbox ${String(Date.now())}`
      await sendMemo(page, subject)

      await app.visit('/inbox')
      const tabs = page.getByRole('tablist', { name: 'Memos' })
      await expect(tabs).toHaveAttribute('data-look', 'segmented')
      await expect(tabs.getByRole('tab', { name: 'Waiting for you', selected: true })).toBeVisible()
      expect((await tabNames(page)).filter((name) => EVERYONE.includes(name))).toEqual(EVERYONE)

      await tabs.getByRole('tab', { name: 'Ongoing' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=progress$/)
      const table = page.getByRole('table', { name: 'Ongoing' })
      await expect(table.getByRole('columnheader')).toHaveText([
        'Memo',
        'Your part',
        'Where it is now',
        'Latest change',
        'Updates',
      ])
      const row = table.getByRole('row').filter({ has: page.getByRole('link', { name: subject }) })
      await expect(row).toBeVisible()
      await expect(row.getByText('In review')).toBeVisible()
      await expect(row.getByText('You started it')).toBeVisible()
      // Its author always follows it, so the row has no bell.
      await expect(row.getByRole('button', { name: /^Watch / })).toHaveCount(0)
      await app.checkA11y()

      // The address keeps the tab.
      await page.reload()
      await expect(page.getByRole('tab', { name: 'Ongoing', selected: true })).toBeVisible()
      await expect(row).toBeVisible()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('tab', { name: 'الجارية', selected: true })).toBeVisible()
      await expect(page.getByRole('table', { name: 'الجارية' }).getByRole('link', { name: subject })).toBeVisible()
      await app.checkA11y()

      // Back to Waiting for you: the address is the Inbox's own.
      await page.getByRole('tablist', { name: 'المذكرات' }).getByRole('tab', { name: 'بانتظارك' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=tasks$/)
      await app.checkA11y()
    })

    test('the Dashboard’s link to Waiting for you by due time opens as before', async ({ app, page }) => {
      await app.visit('/inbox?tab=tasks&sort=due')
      await expect(page.getByRole('tab', { name: 'Waiting for you', selected: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Sort: Due first' })).toBeVisible()
    })

    test('the old Sent, Closed and Watching addresses open Ongoing and Ended', async ({ app, page }) => {
      await app.visit('/inbox?tab=sent')
      await expect(page.getByRole('tab', { name: 'Ongoing', selected: true })).toBeVisible()
      await app.visit('/inbox?tab=closed')
      await expect(page.getByRole('tab', { name: 'Ended', selected: true })).toBeVisible()
      await app.visit('/inbox?tab=watching')
      await expect(page.getByRole('tab', { name: 'Ongoing', selected: true })).toBeVisible()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('the tabs are pills that scroll sideways; Ongoing is a list of cards, in light, dark and Arabic', async ({
      app,
      page,
    }) => {
      await app.visit('/inbox?tab=progress')
      const tabs = page.getByRole('tablist', { name: 'Memos' })
      await expect(tabs).toHaveAttribute('data-look', 'pills')
      await expect(tabs.getByRole('tab', { name: 'Ongoing', selected: true })).toBeVisible()
      // One row that scrolls, never a page that scrolls sideways.
      expect(await tabs.evaluate((list) => list.scrollWidth > list.clientWidth)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      const cards = page.getByRole('list', { name: 'Ongoing' })
      const empty = page.getByText('Nothing ongoing')
      await expect(cards.or(empty)).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)

      await tabs.getByRole('tab', { name: 'Ended' }).scrollIntoViewIfNeeded()
      await tabs.getByRole('tab', { name: 'Ended' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=done$/)
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('tablist', { name: 'المذكرات' })).toHaveAttribute('data-look', 'pills')
      await app.checkA11y()
    })
  })
})

/**
 * Ongoing's bell (2026-12-14: Watch is notifications only). The head of credit, whose desk Demo User's memos reach, has
 * a part in each as a decider: the row says the memo waits for them, and its bell turns the memo's updates on and off.
 * The words go only in the fragment; Updates stays in the address. The authors never get a bell.
 */
test.describe('Ongoing', () => {
  test.use({ role: 'headCredit' })

  test('1280 px: your part, where it is, the bell on and off, words and Updates, in light, dark and Arabic', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 1280, height: 800 })
    const subject = `E2E ongoing ${String(Date.now())}`
    await sendToDesk(browser, subject)

    await app.visit('/inbox?tab=progress')
    const search = page.getByRole('searchbox', { name: 'Search memos' })
    await search.fill(subject)
    await expect(page).toHaveURL(/\/inbox\?tab=progress#q=/)
    expect(page.url()).not.toContain('?q=')
    const table = page.getByRole('table', { name: 'Ongoing' })
    const row = table.getByRole('row').filter({ has: page.getByRole('link', { name: subject }) })
    await expect(row.getByText('Decider')).toBeVisible()
    await expect(row.getByText('Waiting for you')).toBeVisible()
    await expect(row.getByText('In review')).toBeVisible()
    await app.checkA11y()

    const bell = row.getByRole('button', { name: /^Watch / })
    await expect(bell).toHaveAttribute('aria-pressed', 'false')
    await bell.click()
    await expect(page.getByText('You’ll get this memo’s updates.')).toBeVisible()
    await expect(bell).toHaveAttribute('aria-pressed', 'true')

    // Updates: Watching, kept in the address beside the words in the fragment.
    await page.getByRole('button', { name: 'Updates', exact: true }).click()
    await page.getByRole('dialog', { name: 'Updates' }).getByRole('radio', { name: 'Watching', exact: true }).click()
    await expect(page).toHaveURL(/[?&]updates=on/)
    await expect(page.getByRole('button', { name: 'Updates: Watching' })).toBeVisible()
    await expect(row).toBeVisible()

    await chooseTheme(page, 'Dark')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await bell.click()
    await expect(page.getByText('You won’t get this memo’s updates any more.')).toBeVisible()
    // No longer watched, so no longer under Updates: Watching.
    await expect(row).toHaveCount(0)
    await expect(page.getByText('Nothing matches.').first()).toBeVisible()
    await app.checkA11y()

    // The toolbar's Clear filters turns the filters off and keeps the words.
    await page.getByRole('button', { name: 'Clear filters' }).first().click()
    await expect(page).not.toHaveURL(/updates=/)
    await expect(row).toBeVisible()

    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('tab', { name: 'الجارية', selected: true })).toBeVisible()
    await app.checkA11y()
  })

  test('390 px: each memo is a card with its bell, and Filters is a bottom sheet', async ({ app, page, browser }) => {
    test.setTimeout(180_000)
    // The memo is written at desktop width; the Inbox is then read on a phone.
    await page.setViewportSize({ width: 1280, height: 800 })
    const subject = `E2E ongoing phone ${String(Date.now())}`
    await sendToDesk(browser, subject)
    await page.setViewportSize({ width: 390, height: 844 })

    await app.visit('/inbox?tab=progress')
    await page.getByRole('searchbox', { name: 'Search memos' }).fill(subject)
    const card = page
      .getByRole('list', { name: 'Ongoing' })
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: subject }) })
    await expect(card.getByText('In review')).toBeVisible()
    await expect(card.getByRole('button', { name: /^Watch / })).toBeVisible()
    await expect(page.getByRole('table')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await app.checkA11y()

    await page.getByRole('button', { name: 'Filters', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    await expect(sheet.getByRole('radio', { name: 'Watching', exact: true })).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('Escape')
  })
})

/**
 * T8, Team: the head of credit's filters are buttons that show their values and live in the address, so a reload and
 * the Dashboard's links land on the same list; the line above the table is the server's count. At 390 px the tasks are
 * cards behind Select. Axe and the CSP fixture on each step, in light, dark and Arabic.
 */
test.describe('the Team tab', () => {
  test.use({ role: 'headCredit' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 800 } })

    test('Unit, Due and Person are filter buttons kept in the address, in light, dark and Arabic', async ({
      app,
      page,
    }) => {
      await app.visit('/inbox?tab=team')
      await expect(page.getByRole('tab', { name: 'Team', selected: true })).toBeVisible()
      const line = page.getByText(/^\d+ tasks? · \d+ overdue · overdue first, then by due time$/)
      await expect(line).toBeVisible()
      await expect(page.getByRole('table', { name: 'Team' }).getByRole('columnheader')).toHaveText([
        '',
        'Memo',
        'Held by',
        'Due',
        'Waiting',
        'Actions',
      ])

      await page.getByRole('button', { name: 'Due', exact: true }).click()
      await page.getByRole('dialog', { name: 'Due' }).getByRole('radio', { name: 'Overdue' }).click()
      await expect(page).toHaveURL(/[?&]status=overdue/)
      await expect(page.getByRole('button', { name: 'Due: Overdue' })).toBeVisible()

      await page.getByRole('button', { name: 'Unit', exact: true }).click()
      await page.getByRole('dialog', { name: 'Unit' }).getByRole('radio', { name: 'Retail Credit' }).click()
      await expect(page).toHaveURL(/[?&]unit=[\w-]+/)
      await expect(page.getByRole('button', { name: 'Unit: Retail Credit' })).toBeVisible()
      await expect(line.or(page.getByText('Nothing matches.')).first()).toBeVisible()
      await app.checkA11y()

      // The address keeps both.
      await page.reload()
      await expect(page.getByRole('button', { name: 'Due: Overdue' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Unit: Retail Credit' })).toBeVisible()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('tab', { name: 'الفريق', selected: true })).toBeVisible()
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('the tasks are cards, the filters are a sheet, and the page never scrolls sideways', async ({ app, page }) => {
      await app.visit('/inbox?tab=team')
      await expect(page.getByText(/^\d+ tasks? · \d+ overdue · overdue first, then by due time$/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)
      const cards = page.getByRole('list', { name: 'Team' })
      const empty = page.getByText('No open tasks')
      await expect(cards.or(empty)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await app.checkA11y()
    })
  })
})

/**
 * Committee actions (2026-12-15: like the other tabs), as the demo director: one table of the director's parts, Your
 * part opening on the two that need them, with the toolbar above it (Your part, Where from, Status, Sort), each choice an
 * address; the rows with their part, where from, colour in words and due date (cards on phones), or the empty words. No
 * list buttons and no key. axe and the CSP fixture on each step, in light, dark and Arabic.
 */
test.describe('Committee actions', () => {
  test.use({ role: 'director' })

  const EMPTY = 'You have no actions.'

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 800 } })

    test('one table under the toolbar, each choice an address, in light, dark and Arabic', async ({ app, page }) => {
      await app.visit('/actions')
      const toolbar = page.getByRole('search', { name: 'Search and filter actions' })
      await expect(toolbar.getByRole('button', { name: 'Your part: Assigned to you, You verify it' })).toBeVisible()
      await expect(toolbar.getByRole('button', { name: 'Sort: Due first' })).toBeVisible()
      await expect(page.getByRole('group', { name: 'Which actions' })).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Key' })).toHaveCount(0)
      const table = page.getByRole('table', { name: 'Actions', exact: true })
      await expect(table.getByRole('columnheader')).toHaveText([
        'Action',
        'Your part',
        'Where from',
        'Status',
        'Due',
        'Latest update',
      ])
      const rows = table.getByRole('row').filter({ has: page.locator('[data-rag]') })
      await expect(rows.first().or(page.getByText('Nothing matches.')).or(page.getByText(EMPTY))).toBeVisible()
      await app.checkA11y()

      // Every part, then the latest update first: each in the address.
      await toolbar.getByRole('button', { name: /^Your part/ }).click()
      await page.getByRole('checkbox', { name: 'Involved' }).click()
      await expect(page).toHaveURL(/\/actions\?list=mine%2Cverify%2Cinvolved$/)
      await page.keyboard.press('Escape')
      await toolbar.getByRole('button', { name: 'Sort: Due first' }).click()
      await page.getByRole('menuitemradio', { name: 'Latest update first' }).click()
      await expect(page).toHaveURL(/sort=changed/)
      await expect(rows.first().or(page.getByText(EMPTY))).toBeVisible()
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('table', { name: 'الإجراءات', exact: true }).getByRole('columnheader')).toHaveCount(6)
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('each action is a card, the filters in a sheet, in light and dark', async ({ app, page }) => {
      await app.visit('/actions?list=all')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await expect(page.getByRole('table')).toHaveCount(0)
      const cards = page.getByRole('list', { name: 'Actions', exact: true })
      await expect(cards.or(page.getByText(EMPTY))).toBeVisible()
      await expect(
        page.getByRole('search', { name: 'Search and filter actions' }).getByRole('button', { name: /^Filters/ }),
      ).toBeVisible()
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()
    })
  })
})

/**
 * Waiting for you (T6, design §4.3; My tasks until 2026-12-14), as the head of credit: Demo User sends a Credit under
 * authority memo to the credit desk (a queue the head shares), so the head has a shared task no one has claimed. The
 * words filter by POST and stay in the fragment; Memo type and Due are filter buttons kept in the address; the row's ⋯
 * menu claims and releases; a memo opened from the list comes back to the same view. On phones, Filters is a bottom
 * sheet and Select shows the checkboxes. Each run writes a memo.
 */
test.describe('Waiting for you', () => {
  test.use({ role: 'headCredit' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 800 } })

    test('the words in the fragment, Memo type and Due in the address, Claim and Release from the row, a memo and back', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(240_000)
      const subject = `E2E tasks ${String(Date.now())}`
      await sendToDesk(browser, subject)

      await app.visit('/inbox')
      const table = page.getByRole('table', { name: 'Waiting for you' })
      await expect(table.getByRole('columnheader')).toHaveText([
        '',
        'Memo',
        'Your action',
        'Type',
        'From',
        'Received',
        'Due',
        'Actions',
      ])
      await expect(page.getByRole('button', { name: 'Sort: Due first' })).toBeVisible()

      // The words: a POST whose address never holds them, the fragment, never the query string. The server's answer
      // (the one row) shows they went in the body.
      const asked = page.waitForRequest(
        (request) => request.url().endsWith('/api/v1/inbox/tasks/query') && request.method() === 'POST',
      )
      await page.getByRole('searchbox', { name: 'Search what waits for you' }).fill(subject)
      expect((await asked).url()).not.toContain('E2E')
      await expect(page).toHaveURL(/\/inbox[^#]*#q=E2E/)
      expect(new URL(page.url()).search).not.toContain('E2E')
      const row = table.getByRole('row').filter({ has: page.getByRole('link', { name: subject }) })
      await expect(table.getByRole('row')).toHaveCount(2)
      await expect(row).toBeVisible()
      await expect(row.getByText('Shared')).toBeVisible()
      await expect(row.getByText('Credit under authority')).toBeVisible()
      await app.checkA11y()

      // A shared task no one has claimed: Claim and Watch (or Stop watching), not Release.
      const menu = row.getByRole('button', { name: /^More actions for / })
      await menu.click()
      await expect(page.getByRole('menuitem', { name: 'Claim' })).toBeVisible()
      await expect(page.getByRole('menuitem', { name: /^(Watch|Stop watching)$/ })).toBeVisible()
      await expect(page.getByRole('menuitem', { name: 'Release' })).toHaveCount(0)
      await app.checkA11y()
      await page.getByRole('menuitem', { name: 'Claim' }).click()
      await expect(page.getByText('Done.')).toBeVisible()
      await expect(row.getByText('Claimed by you')).toBeVisible()
      await menu.click()
      await expect(page.getByRole('menuitem', { name: 'Claim' })).toHaveCount(0)
      await page.getByRole('menuitem', { name: 'Release' }).click()
      await expect(row.getByText('Shared')).toBeVisible()

      // Memo type, kept in the address beside the words.
      await page.getByRole('button', { name: 'Memo type', exact: true }).click()
      await page
        .getByRole('dialog', { name: 'Memo type' })
        .getByRole('checkbox', { name: 'Credit under authority' })
        .check()
      await expect(page).toHaveURL(/[?&]type=[\w-]+.*#q=E2E/)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: 'Memo type: Credit under authority' })).toBeVisible()
      await expect(row).toBeVisible()

      // The memo, then back to the same view.
      await row.getByRole('link', { name: subject }).click()
      await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
      await page.goBack()
      await expect(page.getByRole('searchbox', { name: 'Search what waits for you' })).toHaveValue(subject)
      await expect(page.getByRole('button', { name: 'Memo type: Credit under authority' })).toBeVisible()
      await expect(row).toBeVisible()

      // Due: the new task is not overdue, so nothing matches; Clear filters.
      await page.getByRole('button', { name: 'Due', exact: true }).click()
      await page.getByRole('dialog', { name: 'Due' }).getByRole('radio', { name: 'Overdue' }).check()
      await expect(page).toHaveURL(/[?&]due=overdue/)
      await expect(page.getByRole('button', { name: 'Due: Overdue' })).toBeVisible()
      await expect(page.getByText('Nothing matches.')).toBeVisible()
      await app.checkA11y()
      // Clear filters is in the toolbar and in the empty list's words: the toolbar's turns the filters off and keeps
      // the words; the empty list's clears the words too.
      await page.getByRole('button', { name: 'Clear filters' }).first().click()
      await expect(page).not.toHaveURL(/due=/)
      await expect(page.getByRole('searchbox', { name: 'Search what waits for you' })).toHaveValue(subject)
      await expect(row).toBeVisible()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('Filters is a bottom sheet with Memo type and Due, the sort a button, and Select shows the checkboxes', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(180_000)
      const subject = `E2E tasks phone ${String(Date.now())}`
      await sendToDesk(browser, subject)

      await app.visit('/inbox?sort=newest')
      await expect(page.getByRole('button', { name: 'Sort: Newest first' })).toBeVisible()
      const cards = page.getByRole('list', { name: 'Waiting for you' })
      await expect(cards.getByRole('link', { name: subject })).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

      // Select mode: the checkboxes and the bulk bar.
      const select = page.getByRole('button', { name: 'Select', exact: true })
      await select.click()
      await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveAttribute('aria-pressed', 'true')
      await cards
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: subject }) })
        .getByRole('checkbox', { name: /^Select / })
        .check()
      await expect(page.getByRole('toolbar', { name: 'Bulk actions' })).toBeVisible()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Done', exact: true }).click()

      await page.getByRole('button', { name: 'Filters', exact: true }).click()
      const sheet = page.getByRole('dialog', { name: 'Filters' })
      await expect(sheet.getByRole('group', { name: 'Memo type' })).toBeVisible()
      await sheet.getByRole('radio', { name: 'Due soon' }).check()
      await expect(page).toHaveURL(/[?&]due=soon/)
      await app.checkA11y()
      await sheet.getByRole('button', { name: /^Show (\d+ tasks?|tasks)$/ }).click()
      await expect(sheet).toBeHidden()
      await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible()

      await page.getByRole('button', { name: 'Filters (1)' }).click()
      await page.getByRole('dialog', { name: 'Filters' }).getByRole('button', { name: 'Clear filters' }).click()
      await expect(page).not.toHaveURL(/due=/)
    })
  })
})

/**
 * Unread markers (T12, design §8): Demo User sends a credit-desk memo, so the head of credit has a task on a memo they
 * have not opened since its news. Its row has the dot, a semibold subject and "Unread: " in the link's name; opening
 * the memo (the visit) and coming back clears it.
 */
test.describe('Unread markers', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 800 } })

  test('an unread task is marked until its memo is opened, then cleared when the person comes back', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const subject = `E2E unread ${String(Date.now())}`
    const user = await pageAs(browser, 'user')
    await sendMemo(user, subject)
    await user.context().close()

    await app.visit(`/inbox#${new URLSearchParams({ q: subject }).toString()}`)
    const table = page.getByRole('table', { name: 'Waiting for you' })
    const unread = table.getByRole('link', { name: `Unread: ${subject}` })
    await expect(unread).toBeVisible()
    await expect(unread).toHaveClass(/font-semibold/)
    await app.checkA11y()

    await unread.click()
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await page.goBack()
    const read = table.getByRole('link', { name: subject, exact: true })
    await expect(read).toBeVisible()
    await expect(read).toHaveClass(/font-medium/)
    await expect(table.getByRole('link', { name: /^Unread: / })).toHaveCount(0)
  })
})

/** A General memo with its document, routed to the head of credit alone and submitted, as [page] (Demo User). */
async function sendToHeadOfCredit(page: Page, subject: string) {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'General memo')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = page.url()
  await uploadDocument(page, subject)
  await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
  await memoAction(page, memoUrl, 'Submit')
  await expect(memoStatus(page, 'In review')).toBeVisible()
}

test.describe('the reading pane', () => {
  // T13 (design §7): only at 1400 px and wider.
  test.use({ role: 'headCredit', viewport: { width: 1440, height: 900 } })

  test('the switch, J and K, and a decision that opens the next task in the pane', async ({ app, page, browser }) => {
    test.setTimeout(300_000)
    const words = `E2E pane ${String(Date.now())}`
    const sender = await pageAs(browser, 'user')
    for (const n of [1, 2]) await sendToHeadOfCredit(sender, `${words} ${String(n)}`)
    await sender.context().close()

    await app.visit('/inbox')
    await page.getByRole('switch', { name: 'Reading pane' }).click()
    await page.getByRole('searchbox', { name: 'Search what waits for you' }).fill(words)
    const list = page.getByRole('list', { name: 'Waiting for you' })
    await expect(list.getByRole('button')).toHaveCount(2)
    // The first row is selected; the list's order is due first.
    const selected = list.locator('[aria-current="true"]')
    const first = ((await selected.textContent()) ?? '').includes(`${words} 1`) ? `${words} 1` : `${words} 2`
    const second = first === `${words} 1` ? `${words} 2` : `${words} 1`

    const pane = page.getByRole('region', { name: 'Selected memo' })
    await expect(pane.getByRole('heading', { level: 1, name: first })).toBeVisible()
    await expect(pane.getByText('1 of 2')).toBeVisible()
    await expect(pane.getByRole('toolbar', { name: 'Your decision' })).toBeVisible()
    await app.checkA11y()

    // J and K move the selection (from the list, not the filter field); the address keeps the task, never the words.
    await list.getByRole('button').first().focus()
    await page.keyboard.press('j')
    await expect(pane.getByRole('heading', { level: 1, name: second })).toBeVisible()
    await expect(page).toHaveURL(/[?&]task=/)
    expect(page.url().split('#')[0]).not.toContain('E2E')
    await page.keyboard.press('k')
    await expect(pane.getByRole('heading', { level: 1, name: first })).toBeVisible()

    // Approve in the pane: no next-task box, and the next task opens there.
    await pane.getByRole('button', { name: 'Approve', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /^Approve / })
    await expect(dialog.getByRole('checkbox', { name: 'Open my next task after this' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), () =>
      pane.getByRole('heading', { level: 1, name: second }).isVisible(),
    )
    await expect(pane.getByRole('heading', { level: 1, name: second })).toBeVisible()

    // The last one: Nothing else waits for you.
    await pane.getByRole('button', { name: 'Approve', exact: true }).click()
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), () =>
      pane.getByText('Nothing else waits for you.').isVisible(),
    )
    await expect(pane.getByText('Nothing else waits for you.')).toBeVisible()
    await expect(pane.getByText('New tasks show here as they reach you.')).toBeVisible()
    await app.checkA11y()
  })
})

/**
 * The close of E04 (T14): every tab of the Inbox at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe and
 * the CSP fixture on each; the keyboard order through Waiting for you in English and Arabic; and 400 % zoom (1280 px at
 * 400 % is 320 × 256 CSS px, WCAG 1.4.10) on Waiting for you, Team, Ongoing and Ended; and the reading pane at 1440 px by keyboard.
 * Each focused control must show its outline and not sit under the top bar or the bulk bar (WCAG 2.4.7, 2.4.11). The
 * head of credit has every tab.
 */
const ADDRESSES = ['tasks', 'drafts', 'progress', 'done', 'team'] as const
const inboxWords = {
  en: {
    tabs: 'Memos',
    filter: 'Search what waits for you',
    newMemo: 'New memo',
    pane: 'Reading pane',
    selected: 'Selected memo',
  },
  ar: {
    tabs: 'المذكرات',
    filter: 'ابحث فيما ينتظرك',
    newMemo: 'مذكرة جديدة',
    pane: 'جزء القراءة',
    selected: 'المذكرة المحددة',
  },
}

test.describe('every tab at every width (T14)', () => {
  test.use({ role: 'headCredit' })

  for (const width of [390, 800, 1280, 1440]) {
    for (const look of LOOKS) {
      test(`${String(width)} px, ${look.name}`, async ({ app, page }) => {
        test.setTimeout(180_000)
        await page.setViewportSize({ width, height: 900 })
        await lookOf(page, look.theme, look.locale)
        for (const tab of ADDRESSES) {
          // Each visit runs axe and the CSP fixture once the tab's list has come.
          await app.visit(`/inbox?tab=${tab}`)
          await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
          if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
          const tabs = page.getByRole('tablist', { name: inboxWords[look.locale].tabs })
          await expect(tabs).toHaveAttribute('data-look', width < 640 ? 'pills' : 'segmented')
          await expect(page.getByRole('tabpanel').first()).toBeVisible()
          expect(await sideways(page), `/inbox?tab=${tab} scrolls sideways`).toBe(0)
        }
        // Actions, a page of its own in the menu (feature updates, item 31).
        await app.visit('/actions')
        await expect(
          page.getByRole('table').or(page.getByRole('list')).or(page.locator('[data-slot="empty-state"]')).first(),
        ).toBeVisible()
        expect(await sideways(page), '/actions scrolls sideways').toBe(0)
      })
    }
  }
})

test.describe('the Inbox by keyboard (T14)', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 800 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`New memo, one stop for the tabs, then Waiting for you’s search, filters and rows, each with its outline (${locale})`, async ({
      app,
      page,
    }) => {
      const w = inboxWords[locale]
      await lookOf(page, 'light', locale)
      await app.visit('/inbox')
      const stops = await stopsInMain(page)
      expectVisibleFocus(stops)
      expect(stops[0]?.name).toBe(w.newMemo)
      // The tab list is one stop (the chosen tab); the arrow keys move between the tabs.
      const tabStop = stops.findIndex((s) => s.role === 'tab')
      expect(stops.filter((s) => s.role === 'tab')).toHaveLength(1)
      expect(stops.findIndex((s) => s.name === w.filter)).toBeGreaterThan(tabStop)

      // The arrows move along the tabs in the reading direction; Enter opens the tab, which goes into the address.
      const tabs = page.getByRole('tablist', { name: w.tabs })
      await tabs.getByRole('tab', { selected: true }).focus()
      await page.keyboard.press(locale === 'ar' ? 'ArrowLeft' : 'ArrowRight')
      const second = tabs.getByRole('tab').nth(1)
      await expect(second).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(second).toHaveAttribute('aria-selected', 'true')
      await expect(page).toHaveURL(/[?&]tab=(actions|drafts)/)
    })
  }
})

test.describe('the Inbox at 400 % zoom (T14)', () => {
  test.use({ role: 'headCredit', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`Waiting for you, Team, Ongoing and Ended reflow to 320 px, each control focusable in view (${locale})`, async ({
      app,
      page,
    }) => {
      test.setTimeout(180_000)
      await lookOf(page, 'light', locale)
      for (const tab of ['tasks', 'team', 'progress', 'done']) {
        await app.visit(`/inbox?tab=${tab}`)
        expect(await sideways(page), `/inbox?tab=${tab} scrolls sideways`).toBe(0)
        // New memo, the tab and the panel at least (an empty tab has nothing more).
        expectVisibleFocus(await stopsInMain(page), 3)
        expect(await sideways(page), `/inbox?tab=${tab} scrolls sideways once tabbed through`).toBe(0)
      }
    })
  }
})

test.describe('the reading pane by keyboard (T14)', () => {
  test.use({ role: 'headCredit', viewport: { width: 1440, height: 900 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`the switch, the list and the pane, each stop with its outline (${locale})`, async ({ app, page }) => {
      const w = inboxWords[locale]
      await lookOf(page, 'light', locale)
      await app.visit('/inbox')
      await page.getByRole('switch', { name: w.pane }).click()
      await expect(page.getByRole('region', { name: w.selected })).toBeVisible()
      await app.checkA11y()
      const stops = await stopsInMain(page, 80)
      expectVisibleFocus(stops)
      expect(stops.some((s) => s.role === 'switch' && s.name === w.pane)).toBe(true)
      expect(await sideways(page)).toBe(0)
    })
  }
})
