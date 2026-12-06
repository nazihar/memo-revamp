import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { operatorPage } from '../../platform'

/** The operator console (redesign E08) on its own host, as the demo operator; the helpers are in `../../platform`. */

/**
 * The operator console's bar (redesign E03 T7, Rules §10): dark in light and dark themes, "Memo & Meetings · Platform
 * administration", the current page, the operator's name; on a phone the pages in the ⋯ sheet with 44 px targets. axe
 * checks the bar's contrast in both themes.
 */
test('the operator bar stays dark in both themes, and its pages move into the ⋯ sheet on a phone', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.setViewportSize({ width: 1280, height: 800 })
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()

  const bar = operator.getByRole('banner')
  const nav = bar.getByRole('navigation', { name: 'Platform administration' })
  await expect(bar.getByText('Memo & Meetings', { exact: true })).toBeVisible()
  await expect(bar.getByText('Platform administration', { exact: true })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Organisations' })).toHaveAttribute('aria-current', 'page')
  await expect(bar.getByText('Operator · operator@demo.example')).toBeVisible()
  await expect(bar).toHaveCSS('background-color', 'rgb(24, 24, 27)')
  expect(Math.round((await bar.boundingBox())?.height ?? 0)).toBe(57) // 56 px and the bottom line
  await assertNoA11yViolations(operator)

  await bar.getByRole('button', { name: /Change theme/ }).click()
  await operator.getByRole('menuitemradio', { name: 'Dark' }).click()
  await expect(operator.locator('html')).toHaveClass(/dark/)
  await expect(bar).toHaveCSS('background-color', 'rgb(24, 24, 27)')
  await nav.getByRole('link', { name: 'Platform audit' }).click()
  await expect(operator.getByRole('heading', { level: 1, name: 'Platform audit' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Platform audit' })).toHaveAttribute('aria-current', 'page')
  await assertNoA11yViolations(operator)

  await operator.setViewportSize({ width: 390, height: 844 })
  await expect(bar.getByRole('navigation')).toHaveCount(0)
  await expect(bar.getByRole('button', { name: /^Sign out, / })).toBeVisible()
  await bar.getByRole('button', { name: 'Pages, language and theme' }).click()
  const sheet = operator.getByRole('dialog', { name: 'Pages, language and theme' })
  await expect(sheet).toBeVisible()
  const pages = [
    sheet.getByRole('button', { name: 'Organisations' }),
    sheet.getByRole('button', { name: /^Platform audit/ }),
  ]
  for (const link of pages) expect(Math.round((await link.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44)
  await assertNoA11yViolations(operator)
  await pages[0]?.click()
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
  await operator.context().close()
})
