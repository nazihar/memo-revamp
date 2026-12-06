import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { operatorPage } from '../../platform'

/** The operator console (redesign E08) on its own host, as the demo operator; the helpers are in `../../platform`. */

/**
 * The platform audit (redesign E08 T4, design §4.5): the operator's own sign-in is an entry by name, organisations'
 * entries link to their pages, the period is checked before the server is asked, and Clear filters goes back to the
 * last seven days.
 */
test('the platform audit names who acted, links organisations and checks the period', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()

  await operator.goto('/platform/audit')
  await expect(operator.getByRole('heading', { level: 1, name: 'Platform audit' })).toBeVisible()
  const table = operator.getByRole('table', { name: 'Platform audit entries, newest first' })
  await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Who', 'Action', 'Object'])
  // The sign-in just made is an operator's entry, named (not an id) and not in muted italics.
  const who = table.locator('[data-actor="PLATFORM_OPERATOR"]').first()
  await expect(who).toBeVisible()
  await expect(who).not.toHaveText(/^[0-9a-f-]{36}$/)
  await expect(operator.getByText(/^Times are in .+\. Organisations also see the actions/)).toBeVisible()
  await assertNoA11yViolations(operator)

  // Organisations' entries link to their pages (the demo organisation's, or one made by another journey).
  await operator.getByRole('textbox', { name: 'Action starts with' }).fill('tenant.')
  const from = operator.getByRole('textbox', { name: 'From' })
  await from.fill('2020-01-01')
  await from.press('Tab')
  await expect(operator.getByText('At most one year at a time.')).toBeVisible()
  await operator.getByRole('button', { name: 'Clear filters' }).first().click()
  await expect(operator.getByText('At most one year at a time.')).toBeHidden()
  await expect(operator.getByRole('textbox', { name: 'Action starts with' })).toHaveValue('')

  const to = operator.getByRole('textbox', { name: 'To' })
  const today = await to.inputValue()
  await from.fill('2999-01-01')
  await from.press('Tab')
  await expect(operator.getByText('Choose a day on or before the To day.')).toBeVisible()
  await expect(to).toHaveValue(today)
  await operator.getByRole('button', { name: 'Clear filters' }).first().click()

  await operator.getByRole('textbox', { name: 'Action starts with' }).fill('tenant.')
  const organisation = table.getByRole('link').first()
  if (await organisation.isVisible()) {
    const name = (await organisation.textContent()) ?? ''
    await organisation.click()
    await expect(operator.getByRole('heading', { level: 1, name })).toBeVisible()
  }
  await operator.context().close()
})
