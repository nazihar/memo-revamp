import { readFileSync } from 'node:fs'
import { expect, test } from '../fixtures'

/**
 * Pseudo-localisation (TESTING_STRATEGY §4, nightly) of the officers' "Board book" panel (Phase 5 E01 T5; taken in T6):
 * in en-XA every translated string is accented and wrapped in [ ], so any visible text of the panel without the accents
 * is hard-coded. The meeting's answers are the committee pages' capture (`visual/committees.json`, the secretary's); the
 * book's status is fixed here, compiling, ready and partly failed. Only the panel is checked: the rest of the page holds
 * data (names, titles), which is not translated.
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

test.use({ locale: 'en-US' })

for (const [state, book] of Object.entries(states)) {
  test(`every visible string of the board book panel is externalised — ${state}`, async ({ app, page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('memo.locale', 'en-XA')
    })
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
    await app.visit(`/meetings/${MEETING}?tab=agenda`)
    const panel = page.getByRole('region', { name: TITLE, exact: true })
    await expect(panel).toBeVisible()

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
