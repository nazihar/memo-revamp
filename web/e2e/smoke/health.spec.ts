import { expect, test } from '../fixtures'

/** Critical journey for Phase 0: the walking skeleton end to end (browser → SPA → API → DB and services). */
test('health page shows the live platform status', async ({ app, page }) => {
  await app.visit('/status')

  await expect(page.getByRole('heading', { level: 1, name: 'Platform status' })).toBeVisible()
  await expect(page.getByRole('status', { name: 'Overall' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Services' })).toBeVisible()
  const services = page.locator('dl dt')
  await expect(services).toHaveText(['Database', 'Object storage', 'Document server', 'Malware scanner', 'Mail'])
  // The database is the one service that must be up for the page to make sense.
  const database = page.locator('dl > div').first()
  await expect(database).toHaveAttribute('data-status', 'UP')
  await expect(database).toContainText('Working')
})

/**
 * Platform status in words (redesign E06 T9, design §4.6): a service down is named in the banner and its row says what
 * stops; Check again asks the server again and the time moves on. Signed out, the page is in the signed-out frame.
 */
test.describe('platform status in words (E06 T9)', () => {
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
    test(`a service down, then Check again, signed out at ${String(width)} px`, async ({ app, page }) => {
      await page.setViewportSize({ width, height: 900 })
      let answer = degraded
      await page.route('**/api/v1/health', (route) => route.fulfill({ json: answer }))
      await app.visit('/status')

      // The signed-out frame: Sign in, and the language and theme menus in the top bar.
      await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
      await expect(page.getByRole('button', { name: /Change language/ })).toBeVisible()

      const banner = page.getByRole('status', { name: 'Overall' })
      await expect(banner).toContainText('Some services are not working')
      await expect(banner).toContainText('Not working: Malware scanner.')
      const rowOf = (name: string) =>
        page.locator('dl > div', { has: page.getByRole('term').getByText(name, { exact: true }) })
      await expect(rowOf('Malware scanner')).toContainText('Not working')
      await expect(rowOf('Malware scanner')).toContainText('Files cannot be uploaded until it is back.')
      await expect(rowOf('Mail')).toContainText('Not set up on this server')

      const checked = page.locator('time')
      await expect(checked).toHaveAttribute('datetime', degraded.checkedAt)
      answer = recovered
      await page.getByRole('button', { name: 'Check again' }).click()
      await expect(checked).toHaveAttribute('datetime', recovered.checkedAt)
      await expect(banner).toContainText('Everything is working')
      await expect(rowOf('Malware scanner')).toContainText('Working')
      await app.checkA11y()
    })
  }

  test.describe('signed in', () => {
    test.use({ role: 'user' })

    test('the status page opens inside the signed-in frame', async ({ app, page }) => {
      await app.visit('/status')
      await expect(page.getByRole('heading', { level: 1, name: 'Platform status' })).toBeVisible()
      await expect(page.getByRole('status', { name: 'Overall' })).toBeVisible()
      // Language and theme are in the account menu, not beside it.
      await expect(page.getByRole('button', { name: /Change language/ })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0)
    })
  })
})

test('shell is keyboard operable: skip link, then theme and language menus', async ({ app, page }) => {
  await app.visit('/status')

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
  await expect(page.getByRole('heading', { level: 1, name: 'حالة المنصة' })).toBeVisible()
  await app.checkA11y() // RTL

  // Preferences survive a reload and are applied before the app renders (theme-init.js).
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveClass(/dark/)
})
