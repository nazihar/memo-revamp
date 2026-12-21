import type { Page } from '@playwright/test'
import { as, at, isPhone } from '../../finding-account'
import { expectVisibleFocus, focused, LOOKS, lookOf, settled, sideways, type Stop, stopsInMain } from '../../focus'
import { expect, test } from '../../fixtures'
import { networkSettled } from '../../settled'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

const SIGNED_IN_PAGES = [
  '/search',
  '/search/saved',
  '/notifications',
  '/me/notifications',
  '/dashboards/approvals',
  '/me/security',
  '/org',
] as const
// The invitation without a link token asks the server nothing (its lookups are limited to 10 an hour per address).
// The status page left the app for the operator console (ADR-0016 amendment 2026-12-12; smoke/health.spec.ts).
const SIGNED_OUT_PAGES = ['/login', '/reset-password', '/invitation'] as const

interface Look {
  name: string
  theme: string
  locale: string
}
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

/** From Organisation to the first position of Credit Division (the demo's names are the same in every language). */
async function openPosition(page: Page) {
  await page.getByRole('searchbox').first().fill('Credit Division')
  await page
    .getByRole('button', { name: /Credit Division/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { level: 2, name: 'Credit Division' })).toBeVisible()
  // A table on desktop, cards on a phone: the first position's link either way.
  await page.getByRole('article').locator('a[href^="/org/positions/"]').first().click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  await networkSettled(page)
}

/** Each combination runs as two tests (signed in, signed out) so the CI shards can balance them. */
function everyPage(width: number, look: Look) {
  test.describe(`${String(width)} px, ${look.name}`, () => {
    test.use({ viewport: { width, height: isPhone(width) ? 844 : 900 } })

    test.describe('signed in', () => {
      test.use({ role: as.headOfUnit })

      test('every page', async ({ app, page }) => {
        test.setTimeout(240_000)
        await lookOf(page, look.theme, look.locale)
        // Each visit runs axe and the CSP fixture once the page's reads have settled.
        for (const address of SIGNED_IN_PAGES) {
          await app.visit(address)
          await expectLook(page, look, address)
        }
        await openPosition(page)
        await app.checkA11y()
        await expectLook(page, look, 'a position')
      })
    })

    test('signed out, every page', async ({ app, page }) => {
      test.setTimeout(120_000)
      await lookOf(page, look.theme, look.locale)
      for (const address of SIGNED_OUT_PAGES) {
        await app.visit(address)
        await expectLook(page, look, address)
      }
    })
  })
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in dark
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1 (each combination takes about two
// minutes, too long for the PR shards).
const [LIGHT, DARK] = LOOKS
test.describe('every E06 page, three combinations (T10)', () => {
  everyPage(390, LIGHT)
  everyPage(800, DARK_ARABIC)
  everyPage(1440, DARK)
})

test.describe('every E06 page at every width in every look (T10, E2E_FULL_MATRIX=1)', () => {
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [...LOOKS, DARK_ARABIC]) everyPage(width, look)
  }
})

/** Tabs from the top of a signed-out page through its card (the frame has no skip link: its menus come first). */
async function stopsInCard(page: Page, max = 30): Promise<Stop[]> {
  await page.locator('body').focus()
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    // WebKit scrolls the focused field into view after the key press has returned (as in `stopsInMain`; E10 T1).
    await settled(page)
    const stop = await focused(page)
    if (!stop) break
    if (stop.where === 'main') stops.push(stop)
    else if (stops.length > 0) break
  }
  return stops
}

test.describe('the E06 pages by keyboard (T10)', () => {
  test.use(at(1280))

  for (const locale of ['en', 'ar'] as const) {
    test.describe(`signed in (${locale})`, () => {
      test.use({ role: as.headOfUnit })

      test('each stop named, outlined and uncovered; a tab list one stop', async ({ app, page }) => {
        test.setTimeout(240_000)
        await lookOf(page, 'light', locale)
        for (const address of SIGNED_IN_PAGES) {
          await app.visit(address)
          const stops = await stopsInMain(page, 80)
          // Each page has at least one stop of its own.
          expectVisibleFocus(stops, 1)
          const lists = await page.getByRole('main').getByRole('tablist').count()
          expect(stops.filter((s) => s.role === 'tab').length, `${address}: one stop per tab list`).toBeLessThanOrEqual(
            lists,
          )
        }
        await openPosition(page)
        expectVisibleFocus(await stopsInMain(page, 80), 2)
      })
    })

    test(`signed out, each stop in the card named, outlined and uncovered (${locale})`, async ({ app, page }) => {
      await lookOf(page, 'light', locale)
      for (const address of SIGNED_OUT_PAGES) {
        await app.visit(address)
        expectVisibleFocus(await stopsInCard(page), 1)
      }
    })
  }
})

test.describe('the E06 pages at 400 % zoom (T10)', () => {
  test.use({ viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test.describe(`signed in (${locale})`, () => {
      test.use({ role: as.headOfUnit })

      test('they reflow to 320 px, each control focusable in view', async ({ app, page }) => {
        test.setTimeout(300_000)
        await lookOf(page, 'light', locale)
        for (const address of SIGNED_IN_PAGES) {
          await app.visit(address)
          expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
          expectVisibleFocus(await stopsInMain(page, 80), 1)
          expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
        }
      })
    })

    test(`signed out, they reflow to 320 px (${locale})`, async ({ app, page }) => {
      await lookOf(page, 'light', locale)
      for (const address of SIGNED_OUT_PAGES) {
        await app.visit(address)
        expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
        expectVisibleFocus(await stopsInCard(page), 1)
        expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
      }
    })
  }
})
