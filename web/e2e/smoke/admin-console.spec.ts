import { expect, test } from '../fixtures'

/**
 * The tenant admin console (E07 test plan T8): every new screen opens for an organisation administrator and passes axe.
 * Saving is covered by the backend tests and the platform journey; this checks the wiring and accessibility.
 */
test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('the overview leads to each administration area', async ({ app, page }) => {
    await app.visit('/admin')
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible()
    // Redesign E07 T3: what waits for the admin (or a line saying nothing does), then the sections with their entries.
    await expect(page.getByRole('region', { name: 'Waiting for you' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'People and access' })).toBeVisible()

    for (const [path, heading] of [
      ['/admin/security', 'Security'],
      ['/admin/branding', 'Branding'],
      ['/admin/language', 'Language and terms'],
      ['/admin/audit', 'Audit'],
    ] as const) {
      await app.visit(path)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    }
    await expect(page.getByRole('table', { name: 'Audit entries, newest first' })).toBeVisible()
    // The kit's date range field (owner feedback 2026-12-19): a typed period is read on Enter and shown day first; it
    // sits in the Dates filter button, which then says the days.
    await page.getByRole('button', { name: /^Dates: / }).click()
    const period = page.getByRole('textbox', { name: 'Dates' })
    // Up to today: a fresh stack’s entries are all from today, in the organisation’s zone (Asia/Dhaka, UTC+06:00), which
    // the page reads the period in; neither the UTC day nor the runner’s (yesterday there between 18:00 and 24:00 UTC).
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date())
    await period.fill(`2026-01-01 – ${today}`)
    await period.press('Enter')
    await expect(period).toHaveValue(/^1 Jan 2026 – \d{1,2} \w+ \d{4}$/)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /^Dates: 1 Jan 2026 – / })).toBeVisible()
    await expect(page.getByRole('table', { name: 'Audit entries, newest first' })).toBeVisible()
    await app.checkA11y()

    await app.visit('/admin/security')
    await expect(page.getByRole('radiogroup', { name: 'Who must use two-step sign-in' })).toBeVisible()
  })

  test('a colour with too little contrast is flagged before saving', async ({ app, page }) => {
    await app.visit('/admin/branding')
    await page.getByLabel('Colour, light theme').fill('#ffff00')
    await expect(page.getByText('Too little contrast').first()).toBeVisible()
    await app.checkA11y()
  })
})

test.describe('as a user', () => {
  test.use({ role: 'user' })

  test('the administration overview is not in the menu', async ({ app, page }) => {
    await app.visit('/')
    await expect(page.getByRole('link', { name: 'Overview' })).toHaveCount(0)
  })
})
