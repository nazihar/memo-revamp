import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { expectVisibleFocus, focused, lookOf, sideways, type Stop } from '../../focus'
import { freshPage, operatorPage, originFor, watchCsp } from '../../platform'

/** The operator console (redesign E08) on its own host, as the demo operator; the helpers are in `../../platform`. */

/**
 * The close of E08 (T5): every console page and dialog at 390, 800, 1280 and 1440 px in light, dark and Arabic, with
 * axe, the CSP reports and no sideways scroll (WCAG 1.4.10) on each; the keyboard through every page in English and
 * Arabic; and 400 % zoom (1280 px at 400 % is 320 × 256 CSS px). Each focused control shows its outline, is on screen
 * and is not covered by the bar (WCAG 2.4.7, 2.4.11). Signed in, the blocks share the slot's operator session and
 * confirm nothing; the sign-in and the link page are seen signed out.
 */
interface Look {
  name: string
  theme: string
  locale: 'en' | 'ar'
}
const LIGHT: Look = { name: 'light', theme: 'light', locale: 'en' }
const DARK: Look = { name: 'dark', theme: 'dark', locale: 'en' }
const ARABIC: Look = { name: 'Arabic', theme: 'light', locale: 'ar' }
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

const catalogue = (locale: Look['locale']) =>
  JSON.parse(readFileSync(new URL(`../../../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8')) as Record<
    string,
    string
  >
const catalogues = { en: catalogue('en'), ar: catalogue('ar') }
/** The console's own words in [locale], for the buttons the pass presses. */
const say = (locale: Look['locale'], id: string, name = '') => (catalogues[locale][id] ?? id).replace('{name}', name)

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

async function visit(page: Page, look: Look, address: string) {
  await page.goto(address)
  await page.waitForLoadState('networkidle')
  await expectLook(page, look, address)
  await assertNoA11yViolations(page)
}

/** An active organisation's id, asked of the console's own API with the page's session. */
async function activeOrganisation(page: Page): Promise<{ id: string; name: string }> {
  const { items } = await page.evaluate(async () => {
    const response = await fetch('/api/v1/platform/tenants?status=ACTIVE&limit=1')
    return (await response.json()) as { items: { id: string; name: string }[] }
  })
  const first = items[0]
  if (!first) throw new Error('No active organisation on the stack')
  return first
}

/** Opens each of an organisation's dialogs (Rename, Suspend), checks it with axe, and cancels it. */
async function openDialogs(page: Page, look: Look, name: string, phone: boolean) {
  const cancel = say(look.locale, 'platform.cancel')
  for (const action of ['platform.tenant.rename', 'platform.tenant.suspend']) {
    const label = say(look.locale, action)
    if (phone) {
      const actions = say(look.locale, 'platform.tenant.actions', name)
      await page.getByRole('button', { name: actions }).click()
      const sheet = page.getByRole('dialog', { name: actions })
      await expect(sheet).toBeVisible()
      await assertNoA11yViolations(page)
      await sheet.getByRole('button', { name: label, exact: true }).click()
    } else {
      await page.getByRole('main').getByRole('button', { name: label, exact: true }).click()
    }
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('textbox')).toBeVisible()
    await assertNoA11yViolations(page)
    expect(await sideways(page), `${action} scrolls sideways`).toBe(0)
    await dialog.getByRole('button', { name: cancel, exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
}

function everyPage(width: number, look: Look) {
  test(`${String(width)} px, ${look.name}`, async ({ browser, browserName, baseURL }) => {
    test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
    test.setTimeout(180_000)
    const operator = await operatorPage(browser, baseURL)
    const csp = await watchCsp(operator)
    await operator.setViewportSize({ width, height: 900 })
    await lookOf(operator, look.theme, look.locale)
    for (const address of ['/platform', '/platform?tab=no-admin', '/platform/tenants/new', '/platform/audit']) {
      await visit(operator, look, address)
    }
    const organisation = await activeOrganisation(operator)
    await visit(operator, look, `/platform/tenants/${organisation.id}`)
    await openDialogs(operator, look, organisation.name, width < 640)
    expect(csp, 'CSP violations').toEqual([])
    await operator.context().close()

    // Signed out: the sign-in and the link page (no token: "This link no longer works").
    const visitor = await freshPage(browser, originFor(baseURL ?? 'http://localhost:4173', 'admin'))
    const visitorCsp = await watchCsp(visitor)
    await visitor.setViewportSize({ width, height: 900 })
    await lookOf(visitor, look.theme, look.locale)
    for (const address of ['/platform/login', '/platform/enrol']) await visit(visitor, look, address)
    expect(visitorCsp, 'CSP violations').toEqual([])
    await visitor.context().close()
  })
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in light
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1.
test.describe('every console page, three combinations (E08 T5)', () => {
  everyPage(390, LIGHT)
  everyPage(800, DARK_ARABIC)
  everyPage(1440, LIGHT)
})

test.describe('every console page at every width in every look (E08 T5, E2E_FULL_MATRIX=1)', () => {
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [LIGHT, DARK, ARABIC, DARK_ARABIC]) everyPage(width, look)
  }
})

/** Every stop of the page from its start, bar included, until the focus leaves the page or comes back round. */
async function everyStop(page: Page, max = 60): Promise<Stop[]> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo(0, 0)
  })
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    const round = await page.evaluate(() => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body) return true
      if (el.dataset.e2eSeen) return true
      el.dataset.e2eSeen = '1'
      return false
    })
    if (round) break
    const stop = await focused(page)
    if (!stop) break
    stops.push(stop)
  }
  return stops
}

/** The pages by keyboard at [viewport]: each with at least [min] stops, all named, outlined, on screen and uncovered. */
function byKeyboard(title: string, viewport: { width: number; height: number }) {
  for (const locale of ['en', 'ar'] as const) {
    test(`${title} (${locale})`, async ({ browser, browserName, baseURL }) => {
      test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
      test.setTimeout(180_000)
      const look = locale === 'ar' ? ARABIC : LIGHT
      const operator = await operatorPage(browser, baseURL)
      await operator.setViewportSize(viewport)
      await lookOf(operator, look.theme, look.locale)
      const organisation = await activeOrganisation(operator)
      for (const address of [
        '/platform',
        '/platform/tenants/new',
        `/platform/tenants/${organisation.id}`,
        '/platform/audit',
      ]) {
        await operator.goto(address)
        await operator.waitForLoadState('networkidle')
        expect(await sideways(operator), `${address} scrolls sideways`).toBe(0)
        expectVisibleFocus(await everyStop(operator), 3)
        expect(await sideways(operator), `${address} scrolls sideways once tabbed through`).toBe(0)
      }
      await operator.context().close()

      const visitor = await freshPage(browser, originFor(baseURL ?? 'http://localhost:4173', 'admin'))
      await visitor.setViewportSize(viewport)
      await lookOf(visitor, look.theme, look.locale)
      await visitor.goto('/platform/login')
      await visitor.waitForLoadState('networkidle')
      expectVisibleFocus(await everyStop(visitor), 3)
      expect(await sideways(visitor), 'the sign-in scrolls sideways').toBe(0)
      await visitor.context().close()
    })
  }
}

test.describe('the console by keyboard (E08 T5)', () => {
  byKeyboard('each stop named, outlined and uncovered at 1280 px', { width: 1280, height: 800 })
})

test.describe('the console at 400 % zoom (E08 T5)', () => {
  byKeyboard('it reflows to 320 px, each stop in view', { width: 320, height: 256 })
})
