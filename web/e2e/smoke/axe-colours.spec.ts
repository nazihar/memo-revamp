import { axeOn, expect, test } from '../fixtures'

/**
 * Colour contrast is checked in every browser (E10 T1, `axeOn` in `e2e/fixtures.ts`). Firefox writes `bg-muted/50`
 * (`color-mix(in oklab, …)`) as `oklab(0.970151 2.98023e-8 0 / 0.5)`; behind text in a stacking context, axe 4.13 could
 * not read it and skipped the rule for the whole page, so no text was checked (nightly 47683403376, `/patterns`).
 */
const PAGE = `<!doctype html><html lang="en"><head><title>Colours</title></head><body><main>
  <h1>Colours</h1>
  <div style="position: relative; z-index: 1; background-color: color-mix(in oklab, #f5f5f5 50%, transparent)">
    <button type="button">On a mixed grey</button>
  </div>
  <p>Words after it</p>
</main></body></html>`

test('colour contrast is checked on a page with a colour mixed in oklab', async ({ page }) => {
  await page.setContent(PAGE)
  const results = await axeOn(page).withRules(['color-contrast']).analyze()
  const checked = [...results.passes, ...results.violations, ...results.incomplete].flatMap((r) =>
    r.nodes.map((n) => n.html),
  )
  expect(checked.some((html) => html.includes('On a mixed grey'))).toBe(true)
  expect(checked.some((html) => html.includes('Words after it'))).toBe(true)
  const errors = results.incomplete.flatMap((r) => r.nodes.flatMap((n) => n.none.concat(n.any, n.all)))
  expect(errors.filter((c) => c.id === 'error-occurred').map((c) => c.message)).toEqual([])
})
