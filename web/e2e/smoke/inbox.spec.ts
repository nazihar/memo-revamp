import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { docx } from '../docx'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { chooseLanguage, chooseTheme } from '../preferences'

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
  await page.getByLabel('Upload the document').setInputFiles({
    name: 'memo.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(subject),
  })
  await expect(page.getByText(/^Version 1 ·/)).toBeVisible()
  await page.getByRole('toolbar', { name: 'Actions' }).getByRole('button', { name: 'Submit' }).click()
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
      await expect(page.getByRole('combobox', { name: 'Sort' })).toHaveText(/Due/)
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
