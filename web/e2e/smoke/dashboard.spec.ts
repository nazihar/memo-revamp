import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/**
 * The Approvals dashboard (Phase 3 E05 T7, test plan "Charts render with no CSP violation"; the board's layout, redesign
 * E06 T5). The charts are Recharts SVG; the CSP-violation fixture (fixtures.ts) fails the test on any report, so drawing
 * them, showing a table and changing the scope must not need an inline style, a <style> element or eval. Runs against
 * the demo stack as the Head of Credit, who heads Credit Division and so has a unit scope as well as Me.
 */

/** How far the page scrolls sideways (it must not: WCAG 1.4.10). */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test.describe('as a unit head', () => {
  test.use({ role: 'headCredit' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 900 } })

    test('the dashboard opens on the first unit, draws its charts with no CSP violation, and shows a table in a chart’s place', async ({
      app,
      page,
    }) => {
      await app.visit('/dashboards/approvals')
      await expect(page.getByRole('heading', { level: 1, name: 'Approvals dashboard' })).toBeVisible()
      // No scope in the address: the first unit, written into the address in place (E06 §4.3).
      await expect(page.getByText(/^Showing: (?!Me,)/)).toBeVisible()
      await expect(page).toHaveURL(/[?&]scope=unit%3A[\w-]+/)
      await expect(page.getByRole('term')).toHaveText(['Pending now', 'Overdue', 'Decided', 'Created'])
      await expect(page.getByRole('link', { name: 'View list' })).toBeVisible()

      const age = page.getByRole('figure', { name: 'Pending by age' })
      const throughput = page.getByRole('figure', { name: 'Throughput per week' })
      // Pending by age and throughput always draw (zero values included); cycle time draws when memos were decided.
      await expect(age.locator('svg.recharts-surface')).toBeVisible()
      await expect(throughput.locator('svg.recharts-surface')).toBeVisible()
      await expect(throughput.locator('.recharts-line')).toHaveCount(2)
      await expect(page.getByRole('figure', { name: 'Pending by person' })).toBeVisible()

      // Keyboard: the chart takes focus, and the arrow keys move its tooltip (Recharts' accessibility layer).
      await age.locator('svg.recharts-surface').focus()
      await page.keyboard.press('ArrowRight')
      await age.getByRole('button', { name: 'Show as table' }).click()
      await expect(age.getByRole('table', { name: 'Pending by age' })).toBeVisible()
      await expect(age.locator('svg.recharts-surface')).toHaveCount(0)
      await expect(age.getByRole('button', { name: 'Show as chart' })).toBeFocused()
      await app.checkA11y()

      // The period: segmented tabs, each an address.
      await page.getByRole('tablist', { name: 'Period' }).getByRole('tab', { name: 'Last 4 weeks' }).click()
      await expect(page).toHaveURL(/[?&]weeks=4/)
      await expect(page.getByRole('tab', { name: 'Last 4 weeks' })).toHaveAttribute('aria-selected', 'true')

      // A Combobox (redesign E02 T6a): the units first, Me last.
      await page.getByRole('combobox', { name: 'Scope' }).click()
      await expect(page.getByRole('option').last()).toHaveText('Me')
      await page.getByRole('option', { name: 'Me' }).click()
      await expect(page.getByText(/^Showing: Me, /)).toBeVisible()
      await expect(page).toHaveURL(/[?&]scope=me/)
      await expect(page.getByRole('figure', { name: 'Pending by person' })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'View list' })).toHaveAttribute('href', /tab=tasks/)
      await page.waitForLoadState('networkidle')
      await app.checkA11y()
    })
  })

  test.describe('390 px', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('on a phone the figures are stacked cards, the period a Select, and nothing scrolls sideways', async ({
      app,
      page,
    }) => {
      await app.visit('/dashboards/approvals')
      await expect(page.getByText(/^Showing: (?!Me,)/)).toBeVisible()
      await expect(page.getByRole('combobox', { name: 'Period' })).toHaveText('Last 12 weeks')
      await expect(page.getByRole('link', { name: 'View list' })).toBeVisible()
      await expect(page.getByRole('figure', { name: 'Pending by person' })).toBeVisible()
      const age = page.getByRole('figure', { name: 'Pending by age' })
      await age.getByRole('button', { name: 'Show as table' }).click()
      await expect(age.getByRole('table', { name: 'Pending by age' })).toBeVisible()
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })
  })
})
