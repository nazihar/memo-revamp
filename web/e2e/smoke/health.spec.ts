import { assertNoA11yViolations, expect, test } from '../fixtures'
import { operatorPage } from '../platform'
import { nav } from '../shell'

/**
 * The platform's status per service is on the operator console only (ADR-0016 amendment 2026-12-12): Status is the
 * console's third section, with the page of redesign E06 T9 (design §4.6) worded for operators. On an organisation's
 * host `/status` is an address like any unknown one, and the menu has no Status entry. The helpers for the console's
 * host are in `../platform`.
 */

test('the operator opens Status from the bar and sees the live status of every service', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.setViewportSize({ width: 1280, height: 900 })
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()

  const links = operator.getByRole('banner').getByRole('navigation', { name: 'Platform administration' })
  await expect(links.getByRole('link')).toHaveText(['Organisations', 'Platform audit', 'Status'])
  await links.getByRole('link', { name: 'Status' }).click()
  await expect(operator).toHaveURL(/\/platform\/status$/)
  await expect(operator.getByRole('heading', { level: 1, name: 'Platform status' })).toBeVisible()
  await expect(links.getByRole('link', { name: 'Status' })).toHaveAttribute('aria-current', 'page')
  await expect(operator.getByRole('status', { name: 'Overall' })).toBeVisible()
  await expect(operator.getByRole('heading', { level: 2, name: 'Services' })).toBeVisible()
  await expect(operator.locator('dl dt')).toHaveText([
    'Database',
    'Object storage',
    'Document server',
    'Malware scanner',
    'Mail',
  ])
  // The database is the one service that must be up for the page to make sense.
  const database = operator.locator('dl > div').first()
  await expect(database).toHaveAttribute('data-status', 'UP')
  await expect(database).toContainText('Working')
  await assertNoA11yViolations(operator)
  await operator.context().close()
})

/**
 * In words, for operators: a service down is named in the banner, which says what users cannot do, and its row says
 * what stops; Check again asks the server again and the time moves on. At 1280 px from the bar, at 390 px from the ⋯
 * sheet.
 */
test.describe('the status in words (E06 T9, on the console)', () => {
  interface Answer {
    status: string
    checkedAt: string
    components: { name: string; status: string }[]
  }
  const degraded: Answer = {
    status: 'DEGRADED',
    checkedAt: '2026-10-14T10:00:00Z',
    components: [
      { name: 'database', status: 'UP' },
      { name: 'objectStorage', status: 'UP' },
      { name: 'documentServer', status: 'UP' },
      { name: 'malwareScanner', status: 'DOWN' },
      { name: 'mail', status: 'DISABLED' },
    ],
  }
  const recovered: Answer = {
    status: 'UP',
    checkedAt: '2026-10-14T10:05:30Z',
    components: degraded.components.map((c) => (c.status === 'DOWN' ? { ...c, status: 'UP' } : c)),
  }

  for (const width of [1280, 390]) {
    test(`a service down, then Check again, at ${String(width)} px`, async ({ browser, browserName, baseURL }) => {
      test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
      const operator = await operatorPage(browser, baseURL)
      await operator.setViewportSize({ width, height: 900 })
      let answer = degraded
      await operator.route('**/api/v1/platform/health', (route) => route.fulfill({ json: answer }))
      await operator.goto('/platform')
      await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
      const bar = operator.getByRole('banner')
      if (width < 640) {
        await bar.getByRole('button', { name: 'Pages, language and theme' }).click()
        await operator
          .getByRole('dialog', { name: 'Pages, language and theme' })
          .getByRole('button', { name: 'Status' })
          .click()
      } else {
        await bar.getByRole('link', { name: 'Status' }).click()
      }
      await expect(operator.getByRole('heading', { level: 1, name: 'Platform status' })).toBeVisible()

      const banner = operator.getByRole('status', { name: 'Overall' })
      await expect(banner).toContainText('Some services are not working')
      await expect(banner).toContainText(
        'Not working: Malware scanner. Users cannot do everything; see below what stops.',
      )
      await expect(banner).not.toContainText('You can keep working')
      const rowOf = (name: string) =>
        operator.locator('dl > div', { has: operator.getByRole('term').getByText(name, { exact: true }) })
      await expect(rowOf('Malware scanner')).toContainText('Not working')
      await expect(rowOf('Malware scanner')).toContainText('Files cannot be uploaded until it is back.')
      await expect(rowOf('Mail')).toContainText('Not set up on this server')
      await assertNoA11yViolations(operator)

      const checked = operator.locator('time')
      await expect(checked).toHaveAttribute('datetime', degraded.checkedAt)
      answer = recovered
      await operator.getByRole('button', { name: 'Check again' }).click()
      await expect(checked).toHaveAttribute('datetime', recovered.checkedAt)
      await expect(banner).toContainText('Everything is working')
      await expect(rowOf('Malware scanner')).toContainText('Working')
      await assertNoA11yViolations(operator)
      await operator.context().close()
    })
  }
})

test.describe('no status page on an organisation’s host', () => {
  test('signed out, /status is not found', async ({ app, page }) => {
    await app.visit('/status')
    await expect(page.getByRole('heading', { level: 1, name: 'This page does not exist.' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Platform status' })).toHaveCount(0)
  })

  test.describe('signed in', () => {
    test.use({ role: 'user' })

    test('/status is not found, and the menu has no Status entry', async ({ app, page }) => {
      await app.visit('/status')
      await expect(page.getByRole('heading', { level: 1, name: 'This page does not exist.' })).toBeVisible()
      await expect(page).toHaveURL(/\/status$/)
      await expect(nav(page).getByRole('link', { name: 'Home' })).toBeVisible()
      await expect(nav(page).getByRole('link', { name: 'Status' })).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Platform status' })).toHaveCount(0)
    })
  })
})

/** The frame by keyboard for a signed-out visitor (from Phase 0), on the gallery since the status page left the app. */
test('shell is keyboard operable: skip link, then theme and language menus @local-stack', async ({ app, page }) => {
  test.setTimeout(90_000) // The whole gallery through axe four times: over 30 s in WebKit.
  await app.visit('/patterns')

  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()

  await page.getByRole('button', { name: /Change theme/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeVisible()
  await app.checkA11y()
  await page.getByRole('menuitemradio', { name: 'Dark' }).press('Enter')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await app.checkA11y() // dark theme contrast

  await page.getByRole('button', { name: /Change language/ }).click()
  await page.getByRole('menuitemradio', { name: 'العربية' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { level: 1, name: 'الأنماط' })).toBeVisible()
  await app.checkA11y() // RTL

  // Preferences survive a reload and are applied before the app renders (theme-init.js).
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveClass(/dark/)
})
