import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../cycle'
import { docx } from '../docx'
import { expect, test } from '../fixtures'
import { chooseOption } from '../choose'
import { chooseMemoType } from '../memo-type'
import { expectVisibleFocus, LOOKS, lookOf, sideways, stopsInMain } from '../focus'
import { chooseLanguage, chooseTheme } from '../preferences'
import { pageAs } from '../roles'

/**
 * The Inbox (redesign E04, design §4). T5, the frame: the tabs segmented in the board's order at 1280 px and as pills
 * that scroll at 390 px, each an address; Sent as a table (a list of cards on phones). Every visit runs axe and the CSP
 * fixture, in light, dark and Arabic. The tab tasks (T6–T9, T12, T13) append their parts below; each run writes a memo.
 */

/** The tabs everyone has, in the board's order (My actions and Team come and go with the person). */
const EVERYONE = ['My tasks', 'Drafts', 'Sent', 'Closed', 'Watching']

/** Creates a Credit under authority memo with its document and submits it (the credit desk routes it). */
async function sendMemo(page: Page, subject: string) {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'Credit under authority')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  await page.getByLabel('Upload a Word file').setInputFiles({
    name: 'memo.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(subject),
  })
  await expect(page.getByText(/^Version 1 ·/)).toBeVisible()
  await page.getByRole('button', { name: 'Submit for approval' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
}

/** The names of the tabs shown, without the counts' digits. */
async function tabNames(page: Page, list = 'Inbox'): Promise<string[]> {
  const names = await page.getByRole('tablist', { name: list }).getByRole('tab').allTextContents()
  return names.map((name) => name.replace(/[\d٠-٩]+$/, ''))
}

test.describe('the Inbox frame', () => {
  test.use({ role: 'user' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 800 } })

    test('the tabs are segmented in the board’s order, each an address; Sent is a table, in light, dark and Arabic', async ({
      app,
      page,
    }) => {
      test.setTimeout(180_000)
      const subject = `E2E inbox ${String(Date.now())}`
      await sendMemo(page, subject)

      await app.visit('/inbox')
      const tabs = page.getByRole('tablist', { name: 'Inbox' })
      await expect(tabs).toHaveAttribute('data-look', 'segmented')
      await expect(tabs.getByRole('tab', { name: 'My tasks', selected: true })).toBeVisible()
      expect((await tabNames(page)).filter((name) => EVERYONE.includes(name))).toEqual(EVERYONE)

      await tabs.getByRole('tab', { name: 'Sent' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=sent$/)
      const table = page.getByRole('table', { name: 'Sent' })
      await expect(table.getByRole('columnheader')).toHaveText(['Memo', 'Status', 'With', 'Updated'])
      const row = table.getByRole('row').filter({ has: page.getByRole('link', { name: subject }) })
      await expect(row).toBeVisible()
      await expect(row.getByText('In review')).toBeVisible()
      await app.checkA11y()

      // The address keeps the tab.
      await page.reload()
      await expect(page.getByRole('tab', { name: 'Sent', selected: true })).toBeVisible()
      await expect(row).toBeVisible()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('tab', { name: 'المرسلة', selected: true })).toBeVisible()
      await expect(page.getByRole('table', { name: 'المرسلة' }).getByRole('link', { name: subject })).toBeVisible()
      await app.checkA11y()

      // Back to My tasks: the address is the Inbox's own.
      await page.getByRole('tablist', { name: 'صندوق الوارد' }).getByRole('tab', { name: 'مهامي' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=tasks$/)
      await app.checkA11y()
    })

    test('the Dashboard’s link to My tasks by due time opens as before', async ({ app, page }) => {
      await app.visit('/inbox?tab=tasks&sort=due')
      await expect(page.getByRole('tab', { name: 'My tasks', selected: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Sort: Due first' })).toBeVisible()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('the tabs are pills that scroll sideways; Sent is a list of cards, in light, dark and Arabic', async ({
      app,
      page,
    }) => {
      await app.visit('/inbox?tab=sent')
      const tabs = page.getByRole('tablist', { name: 'Inbox' })
      await expect(tabs).toHaveAttribute('data-look', 'pills')
      await expect(tabs.getByRole('tab', { name: 'Sent', selected: true })).toBeVisible()
      // One row that scrolls, never a page that scrolls sideways.
      expect(await tabs.evaluate((list) => list.scrollWidth > list.clientWidth)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      const cards = page.getByRole('list', { name: 'Sent' })
      const empty = page.getByText('None of your memos is in review.')
      await expect(cards.or(empty)).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)

      await tabs.getByRole('tab', { name: 'Closed' }).scrollIntoViewIfNeeded()
      await tabs.getByRole('tab', { name: 'Closed' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=closed$/)
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('tablist', { name: 'صندوق الوارد' })).toHaveAttribute('data-look', 'pills')
      await app.checkA11y()
    })
  })
})

/**
 * Watching (T7, design §4.4): the memos the person watches with their status in words and why, the footer's note, Stop
 * watching from a row's ⋯ menu and in bulk; on phones, cards and Select mode. The person watches the memos they send
 * (the default notification settings), so each test sends its own.
 */
test.describe('Watching', () => {
  test.use({ role: 'user' })

  test('1280 px: status and why, Stop watching per row and in bulk, in light, dark and Arabic', async ({
    app,
    page,
  }) => {
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 1280, height: 800 })
    const stamp = String(Date.now())
    const one = `E2E watching one ${stamp}`
    const two = `E2E watching two ${stamp}`
    await sendMemo(page, one)
    await sendMemo(page, two)

    await app.visit('/inbox?tab=watching')
    await expect(page.getByRole('tab', { name: 'Watching', selected: true })).toBeVisible()
    const table = page.getByRole('table', { name: 'Watching' })
    for (const column of ['Memo', 'Status', 'Why you watch it', 'Watching since']) {
      await expect(table.getByRole('columnheader', { name: column, exact: true })).toBeVisible()
    }
    const rowOf = (subject: string) => table.getByRole('row').filter({ has: page.getByRole('link', { name: subject }) })
    for (const subject of [one, two]) {
      await expect(rowOf(subject).getByText('In review')).toBeVisible()
      await expect(rowOf(subject).getByText('You started it')).toBeVisible()
    }
    await expect(page.getByText('Newest first · news from these memos reaches you in Notifications')).toBeVisible()
    await app.checkA11y()

    // One memo, from its ⋯ menu.
    await rowOf(one)
      .getByRole('button', { name: /^More actions for / })
      .click()
    await page.getByRole('menuitem', { name: 'Stop watching' }).click()
    await expect(page.getByText('You no longer watch this memo.')).toBeVisible()
    await expect(rowOf(one)).toHaveCount(0)

    // The other, in bulk, in dark.
    await chooseTheme(page, 'Dark')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await rowOf(two)
      .getByRole('checkbox', { name: /^Select / })
      .check()
    await expect(page.getByText(/^1 of \d+ selected$/)).toBeVisible()
    const bar = page.getByRole('toolbar', { name: 'Bulk actions' })
    await expect(bar).toContainText('1 selected')
    await app.checkA11y()
    await bar.getByRole('button', { name: 'Stop watching' }).click()
    await expect(page.getByText('1 no longer watched').first()).toBeVisible()
    await expect(rowOf(two)).toHaveCount(0)
    await app.checkA11y()

    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('tab', { name: 'المتابَعة', selected: true })).toBeVisible()
    await expect(page.getByRole('table', { name: 'المتابَعة' }).or(page.getByText('لا تتابع أي مذكرة.'))).toBeVisible()
    await app.checkA11y()
  })

  test('390 px: each memo is a card, and Select shows the checkboxes and the bulk bar', async ({ app, page }) => {
    test.setTimeout(180_000)
    // The memo is written at desktop width; the Inbox is then read on a phone.
    await page.setViewportSize({ width: 1280, height: 800 })
    const subject = `E2E watching phone ${String(Date.now())}`
    await sendMemo(page, subject)
    await page.setViewportSize({ width: 390, height: 844 })

    await app.visit('/inbox?tab=watching')
    const cards = page.getByRole('list', { name: 'Watching' })
    const card = cards.getByRole('listitem').filter({ has: page.getByRole('link', { name: subject }) })
    await expect(card.getByText('In review')).toBeVisible()
    await expect(card).toContainText(/You started it.*since /)
    await expect(page.getByRole('table')).toHaveCount(0)
    await expect(cards.getByRole('checkbox')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await app.checkA11y()

    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await card.getByRole('checkbox').check()
    const bar = page.getByRole('toolbar', { name: 'Bulk actions' })
    await expect(bar).toContainText('1 selected')
    await app.checkA11y()
    await bar.getByRole('button', { name: 'Stop watching' }).click()
    await expect(card).toHaveCount(0)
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

    test('Unit, Status and Person are filter buttons kept in the address, in light, dark and Arabic', async ({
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

      await page.getByRole('button', { name: 'Status', exact: true }).click()
      await page.getByRole('dialog', { name: 'Status' }).getByRole('radio', { name: 'Overdue' }).click()
      await expect(page).toHaveURL(/[?&]status=overdue/)
      await expect(page.getByRole('button', { name: 'Status: Overdue' })).toBeVisible()

      await page.getByRole('button', { name: 'Unit', exact: true }).click()
      await chooseOption(
        page.getByRole('dialog', { name: 'Unit' }).getByRole('combobox', { name: 'Unit' }),
        'Retail Credit',
      )
      await expect(page).toHaveURL(/[?&]unit=[\w-]+/)
      await expect(page.getByRole('button', { name: 'Unit: Retail Credit' })).toBeVisible()
      await expect(line).toBeVisible()
      await app.checkA11y()

      // The address keeps both.
      await page.reload()
      await expect(page.getByRole('button', { name: 'Status: Overdue' })).toBeVisible()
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

    test('the tasks are cards, the filters wrap, and the page never scrolls sideways', async ({ app, page }) => {
      await app.visit('/inbox?tab=team')
      await expect(page.getByText(/^\d+ tasks? · \d+ overdue · overdue first, then by due time$/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Person', exact: true })).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)
      const cards = page.getByRole('list', { name: 'Team' })
      const empty = page.getByText('No task matches.')
      await expect(cards.or(empty)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await app.checkA11y()
    })
  })
})

/**
 * My actions (T9, design §4.6), as the demo director: the lists are pills with their counts, To do pressed by default,
 * each an address; the rows a table (cards on phones) with the colour in words, or the list's empty words; the key
 * below. axe and the CSP fixture on each step, in light, dark and Arabic.
 */
test.describe('My actions', () => {
  test.use({ role: 'director' })

  /** The pills, each with its count. */
  const LISTS = [/^To do \(\d+\)$/, /^To verify \(\d+\)$/, /^I’m involved \(\d+\)$/]

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 800 } })

    test('the lists are pills with counts, each an address, above a table and the key, in light, dark and Arabic', async ({
      app,
      page,
    }) => {
      await app.visit('/inbox?tab=actions')
      const lists = page.getByRole('group', { name: 'Which actions' })
      const pills = lists.getByRole('button')
      await expect(pills).toHaveCount(3)
      for (const [i, name] of LISTS.entries()) await expect(pills.nth(i)).toHaveText(name)
      await expect(lists.getByRole('button', { name: LISTS[0], pressed: true })).toBeVisible()
      const table = page.getByRole('table', { name: 'My actions' })
      await expect(table.getByRole('columnheader')).toHaveText(['Status', 'Action', 'Open'])
      const rows = table.getByRole('row').filter({ has: page.locator('[data-rag]') })
      const empty = page.getByText('You have no actions. Actions given to you by a committee will appear here.')
      await expect(rows.first().or(empty)).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Key' })).toBeVisible()
      await app.checkA11y()

      await lists.getByRole('button', { name: LISTS[1] }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=actions&list=verify$/)
      await expect(lists.getByRole('button', { name: LISTS[1], pressed: true })).toBeVisible()
      await expect(
        rows
          .first()
          .or(
            page.getByText(
              'Nothing is waiting for you to verify. Actions marked as done that you check will appear here.',
            ),
          ),
      ).toBeVisible()
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('group', { name: 'أي الإجراءات' }).getByRole('button')).toHaveCount(3)
      await expect(page.getByRole('heading', { name: 'مفتاح الألوان' })).toBeVisible()
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('the pills stay in one row and each action is a card, in light and dark', async ({ app, page }) => {
      await app.visit('/inbox?tab=actions')
      const lists = page.getByRole('group', { name: 'Which actions' })
      await expect(lists.getByRole('button')).toHaveCount(3)
      // One row: the pills share a top, and the page never scrolls sideways.
      const tops = await lists
        .getByRole('button')
        .evaluateAll((pills) => pills.map((p) => p.getBoundingClientRect().top))
      expect(new Set(tops).size).toBe(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await expect(page.getByRole('table')).toHaveCount(0)
      const cards = page.getByRole('list', { name: 'My actions' })
      const empty = page.getByText('You have no actions. Actions given to you by a committee will appear here.')
      await expect(cards.or(empty)).toBeVisible()
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()
    })
  })
})

/**
 * My tasks (T6, design §4.3), as the head of credit: Demo User sends a Credit under authority memo to the credit desk (a
 * queue the head shares), so the head has a shared task no one has claimed. The words filter by POST and stay in the
 * fragment; Memo type and Due are filter buttons kept in the address; the row's ⋯ menu claims and releases; a memo
 * opened from the list comes back to the same view. On phones, Filters is a bottom sheet and Select shows the
 * checkboxes. Each run writes a memo.
 */
test.describe('My tasks', () => {
  test.use({ role: 'headCredit' })

  /** Sends a credit-desk memo as Demo User. */
  async function sendToDesk(browser: Browser, subject: string) {
    const user = await pageAs(browser, 'user')
    await sendMemo(user, subject)
    await user.context().close()
  }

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
      const table = page.getByRole('table', { name: 'My tasks' })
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
      await page.getByRole('searchbox', { name: 'Filter tasks' }).fill(subject)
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
      await expect(page.getByRole('searchbox', { name: 'Filter tasks' })).toHaveValue(subject)
      await expect(page.getByRole('button', { name: 'Memo type: Credit under authority' })).toBeVisible()
      await expect(row).toBeVisible()

      // Due: the new task is not overdue, so nothing matches; Clear filters.
      await page.getByRole('button', { name: 'Due', exact: true }).click()
      await page.getByRole('dialog', { name: 'Due' }).getByRole('radio', { name: 'Overdue' }).check()
      await expect(page).toHaveURL(/[?&]due=overdue/)
      await expect(page.getByRole('button', { name: 'Due: Overdue' })).toBeVisible()
      await expect(page.getByText('No task matches.')).toBeVisible()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Clear filters' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=tasks$/)
      await expect(page.getByRole('searchbox', { name: 'Filter tasks' })).toHaveValue('')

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
      const cards = page.getByRole('list', { name: 'My tasks' })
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
    const table = page.getByRole('table', { name: 'My tasks' })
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
    await page.getByRole('searchbox', { name: 'Filter tasks' }).fill(words)
    const list = page.getByRole('list', { name: 'My tasks' })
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

    // The last one: My tasks is clear.
    await pane.getByRole('button', { name: 'Approve', exact: true }).click()
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), () =>
      pane.getByText('My tasks is clear.').isVisible(),
    )
    await expect(pane.getByText('My tasks is clear.')).toBeVisible()
    await expect(pane.getByText('Nothing is waiting for you.')).toBeVisible()
    await app.checkA11y()
  })
})

/**
 * The close of E04 (T14): every tab of the Inbox at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe and
 * the CSP fixture on each; the keyboard order through My tasks in English and Arabic; and 400 % zoom (1280 px at 400 %
 * is 320 × 256 CSS px, WCAG 1.4.10) on My tasks, Team, Watching and Sent; and the reading pane at 1440 px by keyboard.
 * Each focused control must show its outline and not sit under the top bar or the bulk bar (WCAG 2.4.7, 2.4.11). The
 * head of credit has every tab.
 */
const ADDRESSES = ['tasks', 'actions', 'drafts', 'sent', 'closed', 'watching', 'team'] as const
const inboxWords = {
  en: { tabs: 'Inbox', filter: 'Filter tasks', newMemo: 'New memo', pane: 'Reading pane', selected: 'Selected memo' },
  ar: {
    tabs: 'صندوق الوارد',
    filter: 'تصفية المهام',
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
          // Sent holds its own tabs (All, Returned, In review); the Inbox's panel is the outer one.
          await expect(page.getByRole('tabpanel').first()).toBeVisible()
          expect(await sideways(page), `/inbox?tab=${tab} scrolls sideways`).toBe(0)
        }
      })
    }
  }
})

test.describe('the Inbox by keyboard (T14)', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 800 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`New memo, one stop for the tabs, then My tasks’ filters and rows, each with its outline (${locale})`, async ({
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
    test(`My tasks, Team, Watching and Sent reflow to 320 px, each control focusable in view (${locale})`, async ({
      app,
      page,
    }) => {
      test.setTimeout(180_000)
      await lookOf(page, 'light', locale)
      for (const tab of ['tasks', 'team', 'watching', 'sent']) {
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
