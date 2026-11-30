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
          /^(Nothing is waiting for your decision\.|More are waiting in your Inbox\.|Nothing else in your Inbox\.)$/,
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
