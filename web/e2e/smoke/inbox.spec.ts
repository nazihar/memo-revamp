import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { docx } from '../docx'
import { expect, test } from '../fixtures'
import { chooseOption } from '../choose'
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
