import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { chooseLanguage, chooseTheme } from '../preferences'

/**
 * Home (redesign E04, design §3). T10, the layout on today's reads: the date and the greeting, Needs your decision, My
 * meetings and My committees, Your unit for heads, Notifications and Saved searches, at 1280 and 390 px (the HomePhone
 * order, without Saved searches). Every visit runs axe and the CSP fixture, in light, dark and Arabic. T11 appends At a
 * glance, Your memos and the sidebar's badge below.
 */

/** How far the page scrolls sideways (it must not: WCAG 1.4.10). */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** The cards' headings, in the page's order. */
const cards = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()

test.describe('Home as the demo approver', () => {
  test.use({ role: 'user' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 900 } })

    test('the greeting and the date, then each card, in light, dark and Arabic', async ({ app, page }) => {
      await app.visit('/')
      await expect(
        page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Demo$/ }),
      ).toBeVisible()
      await expect(
        page.getByText(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), \d{1,2} \w+ \d{4}$/),
      ).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')

      const tasks = page.getByRole('region', { name: 'Needs your decision' })
      await expect(tasks.getByRole('link', { name: 'Open Inbox' })).toHaveAttribute('href', '/inbox')
      await expect(
        tasks.getByText(
          /^(Nothing is waiting for your decision\.|\d+ more in your Inbox(, none due this week)?\.|Nothing else in your Inbox\.)$/,
        ),
      ).toBeVisible()
      await expect(
        page.getByRole('region', { name: 'Notifications' }).getByRole('link', { name: 'See all' }),
      ).toBeVisible()
      await expect(
        page.getByRole('region', { name: 'Saved searches' }).getByRole('link', { name: 'All' }),
      ).toBeVisible()
      // The demo approver oversees no unit.
      await expect(page.getByRole('region', { name: 'Your unit' })).toHaveCount(0)
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('heading', { level: 1, name: /، Demo$/ })).toBeVisible()
      await expect(page.getByRole('region', { name: 'بانتظار قرارك' })).toBeVisible()
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('one column in the HomePhone order, without Saved searches', async ({ app, page }) => {
      await app.visit('/')
      await expect(
        page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Demo$/ }),
      ).toBeVisible()
      await expect(page.getByRole('region', { name: 'Notifications' })).toBeVisible()
      const order = await cards(page)
      expect(order.indexOf('Needs your decision')).toBe(0)
      expect(order.indexOf('Notifications')).toBe(order.length - 1)
      await expect(page.getByRole('region', { name: 'Saved searches' })).toHaveCount(0)
      await expect(page.getByRole('main').getByRole('link', { name: 'New memo' })).toHaveCount(0)
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })
  })
})

test.describe('Home as a unit head', () => {
  test.use({ role: 'headCredit' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 900 } })

    test('Your unit shows the figures, who is most overdue, and opens the dashboard for the unit', async ({
      app,
      page,
    }) => {
      await app.visit('/')
      const unit = page.getByRole('region', { name: 'Your unit' })
      await expect(unit.getByRole('term')).toHaveText(['Waiting', 'Overdue', 'Over 10 days'])
      await expect(unit.getByRole('list', { name: 'Waiting by working days' }).getByRole('listitem')).toHaveCount(4)
      await expect(unit.getByRole('link', { name: /^(Most overdue: .+|Nobody is overdue\.)$/ })).toBeVisible()
      await app.checkA11y()

      const open = unit.getByRole('link', { name: 'Open the dashboard' })
      await expect(open).toHaveAttribute('href', /^\/dashboards\/approvals\?scope=unit%3A[\w-]+$/)
      await open.click()
      await expect(page.getByRole('heading', { level: 1, name: 'Approvals dashboard' })).toBeVisible()
      await expect(page.getByText(/^Showing: (?!Me,)/)).toBeVisible()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('Your unit is one compact card after Needs your decision', async ({ app, page }) => {
      await app.visit('/')
      const unit = page.getByRole('region', { name: /^Your unit · / })
      await expect(unit.getByRole('link', { name: 'Dashboard' })).toBeVisible()
      await expect(unit.getByText(/^\d+ waiting · \d+ overdue · \d+ over 10 days$/)).toBeVisible()
      const order = await cards(page)
      expect(order.findIndex((name) => name.startsWith('Your unit · '))).toBeGreaterThan(
        order.indexOf('Needs your decision'),
      )
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })
  })
})

/**
 * T11: At a glance, Your memos and the sidebar's Inbox badge, on the demo approver's own figures (whatever the demo data
 * holds today): the tiles' names, the badge's words matching the Waiting figure, the collapsed dot and tooltip, and the
 * Returned tile's address on Sent with All / Returned / In review.
 */
test.describe('Home’s counts and the Inbox badge', () => {
  test.use({ role: 'user' })

  /** "Inbox, 8 tasks waiting", or "Inbox" when nothing waits. */
  const inboxName = (waiting: number) =>
    waiting === 0 ? 'Inbox' : waiting === 1 ? 'Inbox, 1 task waiting' : `Inbox, ${String(waiting)} tasks waiting`

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 900 } })

    test('the four tiles, Your memos, and the badge with the same count; collapsed, its dot and tooltip', async ({
      app,
      page,
    }) => {
      await app.visit('/')
      const tiles = page.getByRole('navigation', { name: 'At a glance' }).getByRole('link')
      await expect(tiles).toHaveCount(4)
      await expect(tiles.nth(0)).toHaveAccessibleName(/^Waiting for you: \d+\. (Oldest: .+ working days|Open Inbox)$/)
      await expect(tiles.nth(1)).toHaveAccessibleName(/^Overdue: \d+\. (Show them|Show it|Nothing overdue)$/)
      await expect(tiles.nth(1)).toHaveAttribute('href', '/inbox?due=overdue')
      await expect(tiles.nth(2)).toHaveAccessibleName(/^Your memos in review: \d+\. (Sent|None)$/)
      await expect(tiles.nth(3)).toHaveAccessibleName(
        /^Returned to you: \d+\. (Change and resubmit|Nothing to change)$/,
      )
      const waiting = Number(/: (\d+)\./.exec((await tiles.nth(0).getAttribute('aria-label')) ?? '')?.[1])

      const nav = page.getByRole('navigation', { name: 'Main navigation' })
      const inbox = nav.getByRole('link', { name: /^Inbox/ })
      await expect(inbox).toHaveAccessibleName(inboxName(waiting))
      const mine = page.getByRole('region', { name: 'Your memos' })
      await expect(mine.getByRole('link', { name: 'Sent and drafts' })).toHaveAttribute('href', '/inbox?tab=sent')
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()

      // Collapsed, the label keeps the words; the dot shows while anything waits, and the tooltip repeats the name.
      await page.getByRole('button', { name: 'Toggle navigation' }).click()
      await expect(nav).toHaveAttribute('data-collapsible', 'icon')
      await expect(inbox).toHaveAccessibleName(inboxName(waiting))
      await expect(inbox.locator('[data-slot="sidebar-menu-dot"]')).toBeVisible({ visible: waiting > 0 })
      // The collapsed sidebar's tooltips are a chunk of their own: point again until it has loaded.
      const tip = page.locator('[data-slot="tooltip-content"]')
      await expect(async () => {
        await nav.getByRole('link', { name: 'Home' }).hover()
        await inbox.hover()
        await expect(tip).toHaveText(inboxName(waiting), { timeout: 2000 })
      }).toPass()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Toggle navigation' }).click()
      await expect(nav).not.toHaveAttribute('data-collapsible', 'icon')
    })

    test('the Returned tile’s address shows Sent’s returned memos, with All / Returned / In review', async ({
      app,
      page,
    }) => {
      await app.visit('/inbox?tab=sent&status=RETURNED')
      const filter = page.getByRole('tablist', { name: 'Which memos' })
      await expect(filter.getByRole('tab')).toHaveText(['All', 'Returned', 'In review'])
      await expect(filter.getByRole('tab', { name: 'Returned' })).toHaveAttribute('aria-selected', 'true')
      const table = page.getByRole('table', { name: 'Sent' })
      await expect(table.or(page.getByText('None of your memos is back with you.')).first()).toBeVisible()
      await app.checkA11y()

      await filter.getByRole('tab', { name: 'In review' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=sent&status=IN_REVIEW$/)
      await filter.getByRole('tab', { name: 'All' }).click()
      await expect(page).toHaveURL(/\/inbox\?tab=sent$/)
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('At a glance is a 2 × 2 grid above Needs your decision, and Your memos comes before Notifications', async ({
      app,
      page,
    }) => {
      await app.visit('/')
      const tiles = page.getByRole('navigation', { name: 'At a glance' }).getByRole('link')
      await expect(tiles).toHaveCount(4)
      const [first, second, third] = await Promise.all([0, 1, 2].map((i) => tiles.nth(i).boundingBox()))
      // Two in a row, then the next row.
      expect(Math.round(first?.y ?? 0)).toBe(Math.round(second?.y ?? -1))
      expect(third?.y ?? 0).toBeGreaterThan(first?.y ?? 0)
      await expect(page.getByRole('region', { name: 'Your memos' })).toBeVisible()
      const order = await cards(page)
      expect(order.indexOf('Your memos')).toBeLessThan(order.indexOf('Notifications'))
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })
  })
})
