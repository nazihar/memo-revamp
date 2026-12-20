import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/**
 * Visual regression (nightly) of the officers' "Board book" panel (Phase 5 E01 T5, design §6; taken in T6): the
 * Management Credit Committee's held "Monthly credit review" on its Agenda tab, for its secretary, with the book
 * compiling, ready (three versions for seven people, a paper that could not be included) and partly
 * failed (the reasons in words and Compile again); light/dark × LTR/RTL, and ready on a phone. The meeting's answers are
 * the committee pages' capture (`committees.json`); the book's status is fixed here; any other call answers 404.
 * Baselines are rendered on Linux in the Playwright container (web/e2e/README.md).
 */
const MEETING = '01a22831-50a9-7353-b486-0bdbed836b0e'

const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en', title: 'Board book' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en', title: 'Board book' },
  { name: 'light-rtl', theme: 'light', locale: 'ar', title: 'كتاب المجلس' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar', title: 'كتاب المجلس' },
] as const

interface Captured {
  at: string
  answers: Record<string, Record<string, unknown>>
}

const data = JSON.parse(readFileSync(new URL('./committees.json', import.meta.url), 'utf8')) as Captured

const version = (extra: Record<string, unknown>) => ({
  bookId: 'b1',
  state: 'READY',
  pages: 412,
  pagesDone: 412,
  pagesTotal: 412,
  builtForRevision: 1,
  readers: 4,
  unavailablePapers: 0,
  mayOpen: true,
  mine: false,
  ...extra,
})

const base = {
  meetingId: MEETING,
  revision: 1,
  myBookId: 'b1',
  mayCompile: true,
  mayPreview: true,
  checkedAt: '2026-12-06T09:20:00Z',
}

/** The book's status in each state shown. */
const states = {
  compiling: {
    ...base,
    state: 'COMPILING',
    pagesDone: 140,
    pagesTotal: 412,
    books: [version({ mine: true, state: 'COMPILING', pagesDone: 140, mayOpen: false })],
  },
  ready: {
    ...base,
    state: 'READY',
    pagesDone: 1100,
    pagesTotal: 1100,
    books: [
      version({ mine: true, unavailablePapers: 1 }),
      version({ bookId: 'b2', pages: 380, pagesDone: 380, pagesTotal: 380, readers: 2 }),
      version({ bookId: 'b3', pages: 308, pagesDone: 308, pagesTotal: 308, readers: 1 }),
    ],
  },
  'partly-failed': {
    ...base,
    state: 'PARTLY_FAILED',
    pagesDone: 412,
    pagesTotal: 720,
    books: [
      version({ mine: true }),
      version({ bookId: 'b2', state: 'FAILED', error: 'TOO_MANY_PAGES', pages: 308, pagesDone: 0, mayOpen: false }),
    ],
  },
} as const

async function setUp(page: Page, theme: string, locale: string, book: unknown) {
  await page.addInitScript(
    ({ t, l }) => {
      localStorage.setItem('memo.theme', t)
      localStorage.setItem('memo.locale', l)
    },
    { t: theme, l: locale },
  )
  await page.clock.setFixedTime(new Date(data.at))
  const answers = data.answers.secretary ?? {}
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\/v1/, '')
    const json = path === `/meetings/${MEETING}/book` ? book : answers[path + url.search]
    return json === undefined
      ? route.fulfill({ status: 404, json: { status: 404, title: 'Not Found' } })
      : route.fulfill({ json })
  })
}

async function panelOf(page: Page, title: string) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const panel = page.getByRole('region', { name: title, exact: true })
  await expect(panel).toBeVisible()
  await page.waitForLoadState('networkidle')
  return panel
}

for (const [state, book] of Object.entries(states)) {
  for (const variant of variants) {
    test(`the board book ${state} — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale, book)
      await app.visit(`/meetings/${MEETING}?tab=agenda`)
      const panel = await panelOf(page, variant.title)
      await expect(panel).toHaveScreenshot(`book-${state}-${variant.name}.png`)
    })
  }
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the board book ready on a phone', async ({ app, page }) => {
    await setUp(page, 'light', 'en', states.ready)
    await app.visit(`/meetings/${MEETING}?tab=agenda`)
    const panel = await panelOf(page, 'Board book')
    await expect(panel).toHaveScreenshot('phone-book-ready.png')
  })
})
