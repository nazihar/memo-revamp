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

// E06 T5: Memo reports (Phase 3 E05 T7's journey; the layout of feature updates round 2, item 36), as the head of Credit,
// who heads Credit Division and so has a unit scope as well as Me. The weeks' chart is Recharts SVG and the bars are
// sized through the CSSOM; the CSP fixture fails the test on any report, so drawing them, showing the tables and
// changing the scope must not need an inline style, a <style> element or eval.
const ATTENTION = /^(Needs attention|Nothing needs attention\.)$/

test.describe('Memo reports as a unit head at 1280 px', () => {
  test.use({ ...at(1280), role: as.headOfUnit })

  test('opens on the first unit with what needs attention, answers its questions, and shows them as tables', async ({
    app,
    page,
  }) => {
    await app.visit('/dashboards/approvals')
    await expect(page.getByRole('heading', { level: 1, name: 'Memo reports' })).toBeVisible()
    // No scope in the address: the first unit, written into the address in place (E06 §4.3).
    await expect(page.getByText(/^Showing: (?!Me,).+ – /)).toBeAttached()
    await expect(page).toHaveURL(/[?&]scope=unit%3A[\w-]+/)
    await expect(page.getByText(ATTENTION)).toBeVisible()
    await expect(page.getByRole('figure').getByRole('heading')).toHaveText([
      'Who has memos waiting?',
      'How long have they been waiting?',
      'How long do decisions take?',
      'Are we keeping up?',
    ])
    await expect(
      page.getByRole('list', { name: 'How long have they been waiting?' }).getByRole('listitem'),
    ).toHaveCount(4)

    // The weeks behind their button; the chart takes focus, and the arrow keys move its tooltip.
    const flow = page.getByRole('figure', { name: 'Are we keeping up?' })
    await flow.getByRole('button', { name: 'See it week by week', exact: true }).click()
    const chart = flow.locator('svg.recharts-surface')
    await expect(chart).toBeVisible()
    await expect(flow.locator('.recharts-line')).toHaveCount(2)
    await chart.focus()
    await page.keyboard.press('ArrowRight')
    await app.checkA11y()

    await page.getByRole('button', { name: 'Show as tables', exact: true }).click()
    await expect(page.getByRole('table', { name: 'How long have they been waiting?' })).toBeVisible()
    await expect(page.getByRole('table', { name: 'Are we keeping up?' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Show as charts', exact: true })).toBeFocused()
    await app.checkA11y()

    // The period: one button, each choice an address.
    await page.getByRole('button', { name: 'Period: Last 12 weeks', exact: true }).click()
    await page.getByRole('radio', { name: 'Last 4 weeks', exact: true }).click()
    await expect(page).toHaveURL(/[?&]weeks=4/)
    await expect(page.getByRole('button', { name: 'Period: Last 4 weeks', exact: true })).toBeVisible()

    // A filter button (owner feedback 2026-12-19): the units first, Me last. Me by its whole name, in the button's own
    // popover: dev's data has a unit whose name starts with "Me" (E10 T1).
    await page.getByRole('button', { name: /^Showing: / }).click()
    const choices = page.getByRole('radiogroup', { name: 'Showing' })
    await expect(choices.getByRole('radio').last()).toHaveAccessibleName('Me')
    await choices.getByRole('radio', { name: 'Me', exact: true }).click()
    await expect(page.getByText(/^Showing: Me, /)).toBeAttached()
    await expect(page).toHaveURL(/[?&]scope=me/)
    await expect(page.getByRole('figure', { name: 'Who has memos waiting?' })).toHaveCount(0)
    await networkSettled(page)
    await app.checkA11y()
  })
})

test.describe('Memo reports as a unit head at 390 px', () => {
  test.use({ ...at(390), role: as.headOfUnit })

  test('on a phone the questions are stacked cards, and nothing scrolls sideways', async ({ app, page }) => {
    await app.visit('/dashboards/approvals')
    await expect(page.getByText(/^Showing: (?!Me,).+ – /)).toBeAttached()
    await expect(page.getByText(ATTENTION)).toBeVisible()
    await expect(page.getByRole('figure', { name: 'Who has memos waiting?' })).toBeVisible()
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()
    await page.getByRole('button', { name: 'Show as tables', exact: true }).click()
    await expect(page.getByRole('table', { name: 'How long have they been waiting?' })).toBeVisible()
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
