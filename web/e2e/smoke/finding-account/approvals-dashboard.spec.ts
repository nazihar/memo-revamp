import { as, at } from '../../finding-account'
import { sideways } from '../../focus'
import { expect, test } from '../../fixtures'
import { networkSettled } from '../../settled'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

// E06 T5: the Approvals dashboard (design §4.3; Phase 3 E05 T7's journey, moved here from `dashboard.spec.ts` at T10),
// as the head of Credit, who heads Credit Division and so has a unit scope as well as Me. The charts are Recharts SVG;
// the CSP fixture fails the test on any report, so drawing them, showing a table and changing the scope must not need
// an inline style, a <style> element or eval.
test.describe('the Approvals dashboard as a unit head at 1280 px', () => {
  test.use({ ...at(1280), role: as.headOfUnit })

  test('opens on the first unit, draws its charts with no CSP violation, and shows a table in a chart’s place', async ({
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

    // A filter button (owner feedback 2026-12-19): the units first, Me last. Me by its whole name, in the button's own
    // popover: dev's data has a unit whose name starts with "Me" (E10 T1).
    await page.getByRole('button', { name: /^Scope: / }).click()
    const choices = page.getByRole('radiogroup', { name: 'Scope' })
    await expect(choices.getByRole('radio').last()).toHaveAccessibleName('Me')
    await choices.getByRole('radio', { name: 'Me', exact: true }).click()
    await expect(page.getByText(/^Showing: Me, /)).toBeVisible()
    await expect(page).toHaveURL(/[?&]scope=me/)
    await expect(page.getByRole('figure', { name: 'Pending by person' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'View list' })).toHaveAttribute('href', /tab=tasks/)
    await networkSettled(page)
    await app.checkA11y()
  })
})

test.describe('the Approvals dashboard as a unit head at 390 px', () => {
  test.use({ ...at(390), role: as.headOfUnit })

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

/*
 * The close of E06 (T10): every E06 page at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe and the CSP
 * fixture on each visit and no sideways scroll (WCAG 1.4.10); the keyboard order through the pages in English and
 * Arabic; and 400 % zoom (1280 px at 400 % is 320 × 256 CSS px) on the same pages. Each focused control must be named,
 * show its outline and not sit under the top bar (WCAG 2.4.7, 2.4.11). The signed-in pages are the head of Credit's
 * (a unit head, so the dashboard has a unit); the sign-in screens are a visitor's. One session per role and worker
 * slot is reused (`roles.ts`), and the signed-out pass makes no sign-in, so the demo accounts' limits are not touched.
 */
