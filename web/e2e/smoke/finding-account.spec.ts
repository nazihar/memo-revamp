import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { as, at, isPhone, WIDTHS } from '../finding-account'
import { expect, test } from '../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task appends a block for its pages. Append, don't reorder.
 */

// E06 T1: the gallery's Copy and download (design §3.2).
for (const width of WIDTHS) {
  test.describe(`copy and download in the gallery at ${String(width)} px`, () => {
    test.use(at(width))

    test('Copy all says Copied and keeps the focus; Download as text saves the codes', async ({
      app,
      page,
      context,
      browserName,
    }) => {
      // Only Chromium lets a test read the clipboard.
      if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await app.visit('/patterns')
      const section = page.getByRole('region', { name: 'Copy and download' })
      await section.scrollIntoViewIfNeeded()
      await expect(section.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')).toHaveCount(10)

      const copyAll = section.getByRole('button', { name: 'Copy all' })
      await copyAll.click()
      await expect(section.getByRole('status').first()).toHaveText('Copied.')
      await expect(copyAll).toBeFocused()
      await expect(copyAll).toHaveAccessibleName('Copy all')
      if (browserName === 'chromium') {
        const copied = await page.evaluate(() => navigator.clipboard.readText())
        expect(copied.split('\n')).toHaveLength(10)
      }
      // At least 44 px to touch on a phone.
      if (isPhone(width)) expect((await copyAll.boundingBox())?.height).toBeGreaterThanOrEqual(44)

      const download = page.waitForEvent('download')
      await section.getByRole('button', { name: 'Download as text' }).click()
      const file = await download
      expect(file.suggestedFilename()).toBe('memo-recovery-codes.txt')
      expect((await readFile(await file.path(), 'utf8')).trim().split('\n')).toHaveLength(10)

      await section.getByRole('button', { name: 'Copy the key' }).click()
      await expect(section.getByRole('status').last()).toHaveText('Copied.')
      await app.checkA11y()
    })
  })
}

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

// E06 T8: Organisation and Position (design §4.7), as the organisation administrator and a branch administrator.
for (const width of WIDTHS) {
  test.describe(`organisation and position at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.orgAdmin })

    test('opens the first top unit, the unit’s ⋯, a sub-unit and a position with its facts', async ({ app, page }) => {
      await app.visit('/org')
      // No unit in the address: the first top unit, and the address names it (decision 12).
      await expect(page).toHaveURL(/\/org\?unit=/)
      await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible()
      if (isPhone(width)) await expect(page.getByRole('tree')).toHaveCount(0)
      else await expect(page.getByRole('tree', { name: 'Units' })).toBeVisible()

      await page.getByRole('searchbox', { name: 'Find a unit' }).fill('Credit Division')
      await page.getByRole('button', { name: 'Credit Division (CRD)' }).click()
      const unit = page.getByRole('article')
      await expect(unit.getByRole('heading', { level: 2, name: 'Credit Division' })).toBeVisible()
      await expect(unit.getByText(/^Positions: \d+$/)).toBeVisible()

      await unit.getByRole('button', { name: 'More for this unit' }).click()
      const actions = isPhone(width) ? page.getByRole('dialog', { name: 'More for this unit' }) : page.getByRole('menu')
      await expect(actions.getByText('Move')).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(actions).toBeHidden()

      // Sub-units to drill into.
      const subUnits = unit.getByRole('heading', { level: 3, name: 'Sub-units' }).locator('..')
      await subUnits.getByRole('button', { name: /Retail Credit/ }).click()
      await expect(page).toHaveURL(/unit=/)
      await expect(page.getByRole('heading', { level: 2, name: 'Retail Credit' })).toBeVisible()
      await expect(
        page.getByRole('navigation', { name: 'Unit path' }).getByRole('link', { name: 'Credit Division' }),
      ).toBeVisible()

      await page.getByRole('link', { name: 'Head of Retail Credit' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Head of Retail Credit' })).toBeVisible({
        timeout: 15_000,
      })
      await expect(page.getByRole('link', { name: 'Back to Retail Credit' })).toBeVisible()
      const facts = page.locator('dl').first()
      await expect(facts.getByText('Held by')).toBeVisible()
      await expect(facts.getByText('Reports to', { exact: true })).toBeVisible()
      await expect(facts.getByText(/Credit Division › Retail Credit/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Change history' })).toBeVisible()
      await app.checkA11y()
      if (isPhone(width)) {
        await page.getByRole('button', { name: 'More for this position' }).click()
        await expect(page.getByRole('dialog', { name: 'More for this position' })).toBeVisible()
        await app.checkA11y()
        await page.keyboard.press('Escape')
      }
    })
  })
}

test.describe('organisation as a branch administrator', () => {
  test.use({ role: as.branchAdmin })

  test('has the unit actions on their branch only', async ({ app, page }) => {
    await app.visit('/org')
    const find = page.getByRole('searchbox', { name: 'Find a unit' })
    await find.fill('Gulshan')
    await page.getByRole('button', { name: 'Gulshan Branch (BR-GUL)' }).click()
    await expect(page.getByRole('button', { name: 'More for this unit' })).toBeVisible()
    await find.fill('Treasury')
    await page.getByRole('button', { name: 'Treasury (FIN-TRS)' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Treasury' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'More for this unit' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add position' })).toHaveCount(0)
  })
})
