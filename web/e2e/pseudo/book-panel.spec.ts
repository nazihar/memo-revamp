import { readFileSync } from 'node:fs'
import { expect, test } from '../fixtures'

/**
 * Pseudo-localisation (TESTING_STRATEGY §4, nightly) of the officers' "Board book" panel (Phase 5 E01 T5; taken in T6):
 * in en-XA every translated string is accented and wrapped in [ ], so any visible text of the panel without the accents
 * is hard-coded. The meeting's answers are the committee pages' capture (`visual/committees.json`, the secretary's); the
 * book's status is fixed here, compiling, ready and partly failed; with E02 T4's words, waiting for two papers, the papers
 * that could not be included named, the copies being made or partly failed, the page cap, and revision 2 with "What
 * changed" open. Only the panel is checked: the rest of the page holds data (names, titles), which is not translated.
 */
const MEETING = '01a22831-50a9-7353-b486-0bdbed836b0e'

const data = JSON.parse(readFileSync(new URL('../visual/committees.json', import.meta.url), 'utf8')) as {
  at: string
  answers: Record<string, Record<string, unknown>>
}

/** The panel's title in en-XA, as the catalogue has it (a plain message: its literal parts joined). */
const pseudo = JSON.parse(
  readFileSync(new URL('../../src/i18n/messages/en-XA.json', import.meta.url), 'utf8'),
) as Record<string, { type: number; value: string }[]>
const TITLE = pseudo['meetingPage.book.title']!.map((part) => part.value).join('')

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
  mine: true,
  ...extra,
})

const base = { meetingId: MEETING, revision: 1, myBookId: 'b1', mayCompile: true, mayPreview: true }

const states = {
  compiling: {
    ...base,
    state: 'COMPILING',
    pagesDone: 140,
    pagesTotal: 412,
    books: [version({ state: 'COMPILING', pagesDone: 140, mayOpen: false })],
  },
  ready: {
    ...base,
    state: 'READY',
    pagesDone: 792,
    pagesTotal: 792,
    books: [version({ unavailablePapers: 2 }), version({ bookId: 'b2', pages: 380, readers: 2, mine: false })],
  },
  'partly failed': {
    ...base,
    state: 'PARTLY_FAILED',
    planError: 'TOO_MANY_VIEWS',
    books: [version({}), version({ bookId: 'b2', state: 'FAILED', error: 'GAVE_UP', mayOpen: false, mine: false })],
  },
}

const copies = (ready: number, wanted: number, failed = 0) => ({
  wanted,
  ready,
  making: 0,
  pending: wanted - ready - failed,
  failed,
})

/** E02 T4: the readers' copies, what changed and E01's missing words. */
const e02 = {
  waiting: {
    ...base,
    state: 'WAITING',
    waitingPapers: 2,
    books: [version({ state: 'WAITING', mayOpen: false })],
  },
  'copies making, papers named': {
    ...base,
    state: 'READY',
    books: [version({})],
    copiesState: 'MAKING',
    copies: copies(3, 7),
    unavailablePapers: 3,
    unavailable: [{ paperId: 'p1', title: 'Credit memo' }],
  },
  'copies partly failed, page cap': {
    ...base,
    state: 'PARTLY_FAILED',
    pageCap: 3000,
    books: [
      version({}),
      version({ bookId: 'b2', state: 'FAILED', error: 'TOO_MANY_PAGES', mayOpen: false, mine: false }),
    ],
    copiesState: 'PARTLY_FAILED',
    copies: copies(3, 4, 1),
    myCopyId: 'c1',
  },
  'what changed': {
    ...base,
    revision: 2,
    state: 'READY',
    books: [version({})],
    copiesState: 'READY',
    copies: copies(4, 4),
    myCopyId: 'c1',
  },
}

const changes = {
  meetingId: MEETING,
  revision: 2,
  newVersionFor: 3,
  unchanged: 1,
  countsOnly: false,
  groups: [
    {
      toBookId: 'b4',
      fromBookId: 'b2',
      readers: 2,
      itemsChanged: 4,
      items: [
        { number: '5', title: 'Term loan', flags: ['PAPER_REPLACED', 'RETITLED'], papersRemoved: 0 },
        { number: '9', title: null, flags: ['ADDED'], papersRemoved: 0 },
        { number: '7', oldNumber: '6', title: null, flags: ['MOVED', 'PAPER_REMOVED'], papersRemoved: 2 },
        { number: '8', title: null, flags: ['NOW_IN_BOOK', 'NOW_PLACEHOLDER', 'PAPER_ADDED'], papersRemoved: 0 },
      ],
      removed: 1,
      details: true,
    },
    { toBookId: 'b4', fromBookId: null, readers: 1, itemsChanged: 0, items: [], removed: 0, details: false },
  ],
}

test.use({ locale: 'en-US' })

for (const [state, book] of [...Object.entries(states), ...Object.entries(e02)]) {
  test(`every visible string of the board book panel is externalised — ${state}`, async ({ app, page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('memo.locale', 'en-XA')
    })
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
    await app.visit(`/meetings/${MEETING}?tab=agenda`)
    const panel = page.getByRole('region', { name: TITLE, exact: true })
    await expect(panel).toBeVisible()
    if (state === 'what changed') {
      await panel.locator('summary').click()
      await expect(panel.getByRole('listitem').first()).toBeVisible()
    }

    const unlocalised = await panel.evaluate((root) => {
      const allowed = /^[\s\d.,:/\-–—()\][·%]*$/ // punctuation, digits (counts, pages)
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      const offenders: string[] = []
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim() ?? ''
        if (!text || !node.parentElement?.offsetParent) continue
        if (!allowed.test(text) && !/[À-ɏḀ-ỿ]/.test(text)) offenders.push(text)
      }
      return offenders
    })
    expect(unlocalised, 'hard-coded (non-pseudo-localised) visible text in the board book panel').toEqual([])
  })
}
