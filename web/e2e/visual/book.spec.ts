import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { networkSettled } from '../settled'

/**
 * Visual regression (nightly) of the officers' "Board book" panel (Phase 5 E01 T5, design §6; taken in T6): the
 * Management Credit Committee's held "Monthly credit review" on its Agenda tab, for its secretary, with the book
 * compiling, ready (three versions for seven people, a paper that could not be included) and partly
 * failed (the reasons in words and Compile again); with the readers' copies being made, and in revision 2 with "What
 * changed" open (E02 T4); light/dark × LTR/RTL, and ready and what changed on a phone. The meeting's answers are the
 * committee pages' capture (`committees.json`); the book's status and changes are fixed here; any other call answers 404.
 * Baselines are rendered on Linux in the Playwright container (web/e2e/README.md).
 */
const MEETING = '01a22831-50a9-7353-b486-0bdbed836b0e'

const EN = { title: 'Board book', changes: 'What changed in revision 2' }
const AR = { title: 'كتاب المجلس', changes: 'ما الذي تغيّر في النسخة 2' }
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en', ...EN },
  { name: 'dark-ltr', theme: 'dark', locale: 'en', ...EN },
  { name: 'light-rtl', theme: 'light', locale: 'ar', ...AR },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar', ...AR },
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

const copies = (ready: number, wanted: number) => ({
  wanted,
  ready,
  making: ready < wanted ? 1 : 0,
  pending: Math.max(wanted - ready - 1, 0),
  failed: 0,
})

const readyBooks = [
  version({ mine: true }),
  version({ bookId: 'b2', pages: 380, pagesDone: 380, pagesTotal: 380, readers: 2 }),
  version({ bookId: 'b3', pages: 308, pagesDone: 308, pagesTotal: 308, readers: 1 }),
]

/** What changed in revision 2 (E02 T4): the paper of item 5 replaced for two readers, one new reader's first copy. */
const changes = {
  meetingId: MEETING,
  revision: 2,
  newVersionFor: 3,
  unchanged: 4,
  countsOnly: false,
  groups: [
    {
      toBookId: 'b4',
      fromBookId: 'b2',
      readers: 2,
      itemsChanged: 2,
      items: [
        { number: '5', title: 'Term loan, Delta Textiles', flags: ['PAPER_REPLACED'], papersRemoved: 0 },
        { number: '9', title: null, flags: ['ADDED'], papersRemoved: 0 },
      ],
      removed: 1,
      details: false,
    },
    { toBookId: 'b4', fromBookId: null, readers: 1, itemsChanged: 0, items: [], removed: 0, details: false },
  ],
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
  // E02 T4: the readers' copies being made, the secretary's own not yet.
  copies: {
    ...base,
    state: 'READY',
    pagesDone: 1100,
    pagesTotal: 1100,
    books: readyBooks,
    copiesState: 'MAKING',
    copies: copies(4, 7),
    myCopyId: null,
  },
  // E02 T4: revision 2, every copy made, "What changed" open.
  changes: {
    ...base,
    revision: 2,
    state: 'READY',
    pagesDone: 1100,
    pagesTotal: 1100,
    books: readyBooks,
    copiesState: 'READY',
    copies: copies(7, 7),
    myCopyId: 'c1',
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
    const json =
      path === `/meetings/${MEETING}/book`
        ? book
        : path === `/meetings/${MEETING}/book/changes`
          ? changes
          : answers[path + url.search]
    return json === undefined
      ? route.fulfill({ status: 404, json: { status: 404, title: 'Not Found' } })
      : route.fulfill({ json })
  })
}

async function panelOf(page: Page, title: string, changesTitle?: string) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const panel = page.getByRole('region', { name: title, exact: true })
  await expect(panel).toBeVisible()
  if (changesTitle) {
    // "What changed" open, its lines read.
    await panel.getByText(changesTitle).click()
    await expect(panel.getByRole('listitem').first()).toBeVisible()
  }
  await networkSettled(page)
  return panel
}

for (const [state, book] of Object.entries(states)) {
  for (const variant of variants) {
    test(`the board book ${state} — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale, book)
      await app.visit(`/meetings/${MEETING}?tab=agenda`)
      const panel = await panelOf(page, variant.title, state === 'changes' ? variant.changes : undefined)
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

  test('what changed in the board book on a phone', async ({ app, page }) => {
    await setUp(page, 'light', 'en', states.changes)
    await app.visit(`/meetings/${MEETING}?tab=agenda`)
    const panel = await panelOf(page, EN.title, EN.changes)
    await expect(panel).toHaveScreenshot('phone-book-changes.png')
  })
})
