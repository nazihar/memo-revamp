import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { operatorPage } from '../../platform'

/** The operator console (redesign E08) on its own host, as the demo operator; the helpers are in `../../platform`. */

/**
 * Organisations' tabs and an organisation on a phone (redesign E08 T3, design §4.2 and §4.4): No administrator lives
 * in the address; a search that finds nothing offers Clear filters, which clears the tab and the search; at 390 px the
 * organisations are cards and Rename and Suspend are in the ⋯ sheet named for the organisation, at 44 px.
 */
test('Organisations: the tabs in the address, Clear filters, and an organisation on a phone', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.setViewportSize({ width: 1280, height: 800 })
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
  const table = operator.getByRole('table', { name: 'Organisations, by address' })
  await expect(table).toBeVisible()

  await operator.getByRole('tab', { name: 'No administrator' }).click()
  await expect(operator).toHaveURL(/\?tab=no-admin$/)
  // Whatever the stack holds: no organisation listed here has an administrator.
  await expect(table.or(operator.getByText('No organisations match.'))).toBeVisible()
  await expect(table.getByRole('cell', { name: 'Yes', exact: true })).toHaveCount(0)
  await assertNoA11yViolations(operator)

  const search = operator.getByRole('searchbox', { name: 'Search organisations' })
  await search.fill('zz-no-such-organisation')
  await expect(operator.getByText('No organisations match.')).toBeVisible()
  await operator.getByRole('button', { name: 'Clear filters' }).click()
  await expect(operator).not.toHaveURL(/tab=/)
  await expect(search).toHaveValue('')
  await expect(operator.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
  await expect(table.getByRole('link').first()).toBeVisible()

  await operator.setViewportSize({ width: 390, height: 844 })
  const cards = operator.getByRole('list', { name: 'Organisations, by address' })
  await expect(cards).toBeVisible()
  await expect(cards.getByText(/^Administrator: /).first()).toBeVisible()
  await expect(operator.getByRole('link', { name: 'New organisation' })).toHaveText('New')
  const first = cards.getByRole('link').first()
  const name = (await first.innerText()).trim()
  await first.click()
  await expect(operator.getByRole('heading', { level: 1, name })).toBeVisible()
  await expect(operator.getByRole('button', { name: 'Rename' })).toHaveCount(0)
  await operator.getByRole('button', { name: `Actions for ${name}` }).click()
  const sheet = operator.getByRole('dialog', { name: `Actions for ${name}` })
  await expect(sheet).toBeVisible()
  const rename = sheet.getByRole('button', { name: 'Rename' })
  const status = sheet.getByRole('button', { name: /^(Suspend|Resume)$/ })
  for (const action of [rename, status]) {
    expect(Math.round((await action.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44)
  }
  await assertNoA11yViolations(operator)
  await rename.click()
  const dialog = operator.getByRole('dialog', { name: 'Rename' })
  await expect(dialog.getByText('The address stays the same.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await operator.context().close()
})
