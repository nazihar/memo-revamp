import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { networkSettled } from '../settled'

/**
 * Visual regression (nightly) of the committee pages (redesign E09 T13, design §10): the Management Credit Committee's
 * page for its secretary, its held "Monthly credit review" for the secretary and for a member (Demo Head of Finance),
 * the decisions register and committee analytics for the secretary, and the Board committee type's editor for the
 * administrator, with Used by (E11 T8); E11 T9 adds the committee types' list with its Committees column, and the
 * Management committee type's version in review (a quorum no committee can meet) on its Changes tab with Who this
 * affects, for the second administrator who reviews it; light/dark × LTR/RTL and on a phone. The API's answers are the
 * demo seed's, captured from the local stack for each role (`committees.json`, keyed by path and query, the journeys' own
 * "E2E" rows left out); any other call answers 404. Baselines are rendered on Linux in the Playwright container
 * (web/e2e/README.md).
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const

interface Captured {
  /** When the answers were captured: the page's clock is fixed there, so terms, dates and periods read the same. */
  at: string
  pages: { name: string; role: string; path: string }[]
  /** Per role: the answers by path and query (the decisions register's search is a POST, keyed by its path). */
  answers: Record<string, Record<string, unknown>>
}

const data = JSON.parse(readFileSync(new URL('./committees.json', import.meta.url), 'utf8')) as Captured

async function setUp(page: Page, role: string, theme: string, locale: string) {
  await page.addInitScript(
    ({ t, l }) => {
      localStorage.setItem('memo.theme', t)
      localStorage.setItem('memo.locale', l)
    },
    { t: theme, l: locale },
  )
  await page.clock.setFixedTime(new Date(data.at))
  const answers = data.answers[role] ?? {}
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url())
    const json = answers[url.pathname.replace(/^\/api\/v1/, '') + url.search]
    return json === undefined
      ? route.fulfill({ status: 404, json: { status: 404, title: 'Not Found' } })
      : route.fulfill({ json })
  })
}

async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await networkSettled(page)
}

for (const shown of data.pages) {
  for (const variant of variants) {
    test(`${shown.name} — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, shown.role, variant.theme, variant.locale)
      await app.visit(shown.path)
      await settle(page)
      await expect(page).toHaveScreenshot(`${shown.name}-${variant.name}.png`, { fullPage: true })
    })
  }
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const shown of data.pages) {
    test(`${shown.name} on a phone`, async ({ app, page }) => {
      await setUp(page, shown.role, 'light', 'en')
      await app.visit(shown.path)
      await settle(page)
      await expect(page).toHaveScreenshot(`phone-${shown.name}.png`, { fullPage: true })
    })
  }
})
