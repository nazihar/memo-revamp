import type { Page } from '@playwright/test'
import { expectVisibleFocus, lookOf, LOOKS, sideways, stopsInMain } from '../../focus'
import { expect, test } from '../../fixtures'
import { networkSettled } from '../../settled'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task has a spec file of its
 * own in this folder.
 */

/**
 * The close of E07 (T12): every administration page at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe
 * and the CSP fixture on each visit and no sideways scroll (WCAG 1.4.10); the keyboard order through the pages with the
 * kit's parts (an admin list, the versioned editor, a Save bar, the calendar's week) in English and Arabic; and 400 %
 * zoom (1280 px at 400 % is 320 × 256 CSS px) on the same pages. Each focused control must show its outline and not sit
 * under the top bar, the version bar or the Save bar (WCAG 2.4.7, 2.4.11). Committee types are E09's.
 */
const ADMIN_PAGES = [
  '/admin',
  '/admin/users',
  '/admin/roles',
  '/admin/classifications',
  '/admin/memo-types',
  '/admin/memo-numbering',
  '/admin/distribution-lists',
  '/admin/workflows',
  '/admin/workflow/doa',
  '/admin/workflow/queues',
  '/admin/workflow/substitutions',
  '/admin/workflow/calendar',
  '/admin/workflow/tasks',
  '/admin/security',
  '/admin/email',
  '/admin/branding',
  '/admin/language',
  '/admin/audit',
  '/admin/imports',
] as const

/** The detail pages, opened from their lists by the demo's names (each list's first link otherwise varies). */
const DETAIL_PAGES = [
  { list: '/admin/users', link: 'Demo User' },
  { list: '/admin/memo-types', link: 'Credit proposal' },
  { list: '/admin/workflows', link: 'Credit facility' },
] as const

interface Look {
  name: string
  theme: string
  locale: string
}
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

/** Each combination runs as two tests, the pages from A to M and from N to Z, so the CI shards can balance them. */
const HALVES = [
  { name: 'pages A–M', has: (address: string) => (address.split('/')[2] ?? 'a') < 'n' },
  { name: 'pages N–Z', has: (address: string) => (address.split('/')[2] ?? 'a') >= 'n' },
] as const

function everyPage(width: number, look: Look) {
  for (const half of HALVES) {
    test(`${String(width)} px, ${look.name}, ${half.name}`, async ({ app, page }) => {
      test.setTimeout(240_000)
      await page.setViewportSize({ width, height: 900 })
      await lookOf(page, look.theme, look.locale)
      // Each visit runs axe and the CSP fixture once the page's reads have settled.
      for (const address of ADMIN_PAGES.filter(half.has)) {
        await app.visit(address)
        await expectLook(page, look, address)
      }
      for (const detail of DETAIL_PAGES.filter((d) => half.has(d.list))) {
        await app.visit(detail.list)
        // The names are the demo's own, in every language.
        await page.getByRole('main').getByRole('link', { name: detail.link, exact: true }).first().click()
        await expect(page.getByRole('heading', { level: 1, name: detail.link })).toBeVisible()
        await networkSettled(page)
        await app.checkA11y()
        await expectLook(page, look, `${detail.list} › ${detail.link}`)
      }
    })
  }
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in light
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1 (each combination takes about three
// minutes, too long for the PR shards).
const [LIGHT] = LOOKS
test.describe('every administration page, three combinations (T12)', () => {
  test.use({ role: 'tenantAdmin' })
  everyPage(390, LIGHT)
  everyPage(800, DARK_ARABIC)
  everyPage(1440, LIGHT)
})

test.describe('every administration page at every width in every look (T12, E2E_FULL_MATRIX=1)', () => {
  test.use({ role: 'tenantAdmin' })
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [...LOOKS, DARK_ARABIC]) everyPage(width, look)
  }
})

/** The pages whose parts the keyboard pass covers: a list, the versioned editor, a Save bar, the calendar's week. */
const KEYBOARD_PAGES = [
  '/admin',
  '/admin/users',
  '/admin/memo-types',
  '/admin/workflow/doa',
  '/admin/workflow/calendar',
  '/admin/security',
  '/admin/language',
  '/admin/audit',
] as const

const words = {
  en: { version: 'Version', lock: 'Lock lasts (minutes)' },
  ar: { version: 'الإصدار', lock: 'مدة القفل (بالدقائق)' },
}

test.describe('the administration pages by keyboard (T12)', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 800 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`each stop named, outlined and uncovered; the tabs one stop (${locale})`, async ({ app, page }) => {
      test.setTimeout(240_000)
      await lookOf(page, 'light', locale)
      for (const address of KEYBOARD_PAGES) {
        await app.visit(address)
        const stops = await stopsInMain(page, 80)
        expectVisibleFocus(stops, 2)
        // A tab list is one stop: the chosen tab (the arrows move along it).
        const lists = await page.getByRole('main').getByRole('tablist').count()
        expect(stops.filter((s) => s.role === 'tab').length, `${address}: one stop per tab list`).toBeLessThanOrEqual(
          lists,
        )
      }
      // The memo type editor: the version bar sticks to the bottom and never covers the focused field.
      await app.visit('/admin/memo-types')
      await page.getByRole('main').getByRole('link', { name: 'Credit proposal', exact: true }).click()
      await expect(page.getByRole('combobox', { name: words[locale].version, exact: true })).toBeVisible()
      await networkSettled(page)
      expectVisibleFocus(await stopsInMain(page, 80))
      // Security with unsaved changes: the Save bar shows and never covers the focused field.
      await app.visit('/admin/security')
      const lock = page.getByLabel(words[locale].lock)
      const before = await lock.inputValue()
      await lock.fill(before === '45' ? '46' : '45')
      await expect(page.locator('[data-slot="save-bar"]')).toBeVisible()
      expectVisibleFocus(await stopsInMain(page, 80))
    })
  }
})

test.describe('the administration pages at 400 % zoom (T12)', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`they reflow to 320 px, each control focusable in view (${locale})`, async ({ app, page }) => {
      test.setTimeout(300_000)
      await lookOf(page, 'light', locale)
      for (const address of KEYBOARD_PAGES) {
        await app.visit(address)
        expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
        expectVisibleFocus(await stopsInMain(page, 80), 2)
        expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
      }
    })
  }
})
