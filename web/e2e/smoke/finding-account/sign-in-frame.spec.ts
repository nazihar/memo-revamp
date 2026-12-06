import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

// E06 T1: the sign-in frame waits for core and the signIn part in Arabic, and falls back to English if the part fails.
test.describe('the sign-in frame in Arabic', () => {
  test.use({ locale: 'ar' })

  /** Makes every request for the Arabic signIn messages fail, as a dropped connection would. */
  async function failSignInPart(page: Page): Promise<string[]> {
    const failed: string[] = []
    await page.route(
      (url) => /\/assets\/ar-[^/]*\.js$/.test(url.pathname) || url.search.includes('part=signIn'),
      async (route) => {
        const response = await route.fetch()
        const body = await response.text()
        if (body.includes('"login.title"')) {
          failed.push(route.request().url())
          await route.abort('connectionfailed')
        } else {
          await route.fulfill({ response, body })
        }
      },
    )
    return failed
  }

  test('shows the sign-in card in Arabic once core and signIn have loaded', async ({ app, page }) => {
    await app.visit('/login')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { level: 1, name: 'تسجيل الدخول' })).toBeVisible()
    await expect(page.getByLabel('البريد الإلكتروني')).toBeVisible()
  })

  test('shows the form in English when the signIn part fails twice, and nothing waits', async ({ app, page }) => {
    const failed = await failSignInPart(page)
    await app.visit('/login')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()
    // The frame's own words are core's, still in Arabic.
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    expect(failed.length).toBeGreaterThanOrEqual(1)
  })
})
