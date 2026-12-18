import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { expectVisibleFocus, LOOKS, lookOf, sideways, stopsInMain } from '../focus'
import { chooseLanguage, chooseTheme } from '../preferences'

/**
 * Home (redesign E04, design §3). T10, the layout on today's reads: the date and the greeting, Needs your decision, My
 * meetings and My committees, Your unit for heads, Notifications and Saved searches, at 1280 and 390 px (the HomePhone
 * order, without Saved searches). Every visit runs axe and the CSP fixture, in light, dark and Arabic. T11 appends At a
 * glance, Your memos and the sidebar's badge below.
 */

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
      // The comma after the weekday is optional: WebKit on Linux formats with the system's ICU, which may leave it out.
      await expect(
        page.getByText(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? \d{1,2} \w+ \d{4}$/),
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

    // Redesign E06 T3: the card's links still open Search (`locationOf`) and the redesigned Saved searches page.
    test('Saved searches: one opens Search with its words in the fragment; All opens the page', async ({
      app,
      page,
    }) => {
      await app.visit('/')
      const card = page.getByRole('region', { name: 'Saved searches' })
      await expect(card.getByRole('link', { name: 'All' })).toBeVisible()
      const first = card.getByRole('listitem').first().getByRole('link')
      if ((await first.count()) > 0) {
        await first.click()
        await expect(page).toHaveURL((url) => url.pathname === '/search' && url.hash.startsWith('#q='))
        await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible()
        await expect(
          page.getByRole('list', { name: 'Results' }).or(page.getByText('No memos match', { exact: true })),
        ).toBeVisible()
        await page.goBack()
      }
      await card.getByRole('link', { name: 'All' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Saved searches' })).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', { name: 'New search' })).toHaveAttribute('href', '/search')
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

  /** "Inbox, 8 waiting for you", or "Inbox" when nothing waits. */
  const inboxName = (waiting: number) => (waiting === 0 ? 'Inbox' : `Inbox, ${String(waiting)} waiting for you`)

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
      await expect(tiles.nth(2)).toHaveAccessibleName(/^Your memos in review: \d+\. (Ongoing|None)$/)
      await expect(tiles.nth(3)).toHaveAccessibleName(
        /^Returned to you: \d+\. (Change and resubmit|Nothing to change)$/,
      )
      // The badge counts what Waiting for you does: the open tasks and the memos sent back (2026-12-14).
      const figure = async (n: number) =>
        Number(/: (\d+)\./.exec((await tiles.nth(n).getAttribute('aria-label')) ?? '')?.[1])
      const waiting = (await figure(0)) + (await figure(3))

      const nav = page.getByRole('navigation', { name: 'Main navigation' })
      const inbox = nav.getByRole('link', { name: /^Inbox/ })
      await expect(inbox).toHaveAccessibleName(inboxName(waiting))
      const mine = page.getByRole('region', { name: 'Your memos' })
      await expect(mine.getByRole('link', { name: 'Ongoing' })).toHaveAttribute(
        'href',
        '/inbox?tab=progress&part=wrote',
      )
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

    test('the Returned and In review tiles’ addresses: the memos sent back, and Ongoing narrowed to yours in review', async ({
      app,
      page,
    }) => {
      // Returned (more than one, or none): Waiting for you, asking only "Change and resubmit" (2026-12-14).
      await app.visit('/inbox?tab=tasks&ask=resubmit')
      await expect(page.getByRole('button', { name: 'Asks you to: Change and resubmit' })).toBeVisible()
      // Each memo sent back is a row of the list, "Change and resubmit" (the `InboxTasks` board).
      await expect(
        page
          .getByRole('table', { name: 'Waiting for you' })
          .getByText('Change and resubmit')
          .or(page.getByText('Nothing matches.'))
          .first(),
      ).toBeVisible()
      await app.checkA11y()

      // In review: Ongoing, the memos the person wrote, in review.
      await app.visit('/inbox?tab=progress&part=wrote&status=review')
      await expect(page.getByRole('tab', { name: 'Ongoing', selected: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Your part: I wrote' })).toBeVisible()
      await expect(page.getByRole('button', { name: /^Status: / })).toBeVisible()
      await expect(
        page.getByRole('table', { name: 'Ongoing' }).or(page.getByText('Nothing matches.')).first(),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Clear filters' }).first().click()
      await expect(page).toHaveURL(/\/inbox\?tab=progress$/)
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

/**
 * The close of E04 (T14): Home at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe and the CSP fixture;
 * the keyboard order through it in English and Arabic; and 400 % zoom (320 × 256 CSS px, WCAG 1.4.10). Each focused
 * control must show its outline and not sit under the top bar (WCAG 2.4.7, 2.4.11). As the head of credit, so Your
 * unit shows.
 */
const homeWords = {
  en: { newMemo: 'New memo', openInbox: 'Open Inbox', unit: /^Your unit/ },
  ar: { newMemo: 'مذكرة جديدة', openInbox: 'افتح صندوق الوارد', unit: /^وحدتك/ },
}

test.describe('Home at every width (T14)', () => {
  test.use({ role: 'headCredit' })

  for (const width of [390, 800, 1280, 1440]) {
    for (const look of LOOKS) {
      test(`${String(width)} px, ${look.name}`, async ({ app, page }) => {
        await page.setViewportSize({ width, height: 900 })
        await lookOf(page, look.theme, look.locale)
        await app.visit('/')
        const w = homeWords[look.locale]
        await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
        if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByRole('main').getByRole('link', { name: w.openInbox, exact: true })).toBeVisible()
        // The phone's Your unit is one compact card; from 640 px it has its own heading.
        await expect(page.getByRole('main').getByRole('heading', { level: 2, name: w.unit })).toBeVisible()
        expect(await sideways(page)).toBe(0)
      })
    }
  }
})

test.describe('Home by keyboard (T14)', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 900 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`New memo first, then each card’s links in the page’s order, each with its outline (${locale})`, async ({
      app,
      page,
    }) => {
      const w = homeWords[locale]
      await lookOf(page, 'light', locale)
      await app.visit('/')
      const stops = await stopsInMain(page)
      expectVisibleFocus(stops)
      expect(stops[0]?.name).toBe(w.newMemo)
      expect(stops.some((s) => s.name === w.openInbox)).toBe(true)
    })
  }
})

test.describe('Home at 400 % zoom (T14)', () => {
  test.use({ role: 'headCredit', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`Home reflows to 320 px, each control focusable in view (${locale})`, async ({ app, page }) => {
      await lookOf(page, 'light', locale)
      await app.visit('/')
      expect(await sideways(page)).toBe(0)
      expectVisibleFocus(await stopsInMain(page))
      expect(await sideways(page)).toBe(0)
    })
  }
})
