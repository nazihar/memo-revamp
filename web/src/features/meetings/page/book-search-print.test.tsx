import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  BookPrintRequest,
  BookSearchResponse,
  CopyDetailResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MyBookResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { itemAt, MAX_PRINT_PAGES, rangeOf, rangeOk } from '@/components/doc-viewer/book-tools'
import { fold, rangesIn, SEARCH_HIGHLIGHT } from '@/components/doc-viewer/search-marks'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

/**
 * Search, print and download in the reader's book viewer (Phase 5 E03 T6, boards B3 and B4, test plan): the search's
 * states and its marks, a result moving the pages, F and Ctrl+F; the print's range rules, the print recorded first, its
 * progress, the pages drawn into the print-only container and gone afterwards, the stylesheet's class, Ctrl+P; READ_ONLY
 * without Print and "cannot be printed"; Download for PRINT_AND_DOWNLOAD. PDF.js is mocked at `getDocument` (it does
 * not run in jsdom); every page's text layer holds the boards' credit memo line.
 */
const API = `${API_ORIGIN}/api/v1`

/** How PDF.js loads: [fail] loads fail first (a 5xx), then each waits for [hold] when set; [loads] counts them. */
const pdf = vi.hoisted(() => ({ fail: 0, hold: undefined as Promise<void> | undefined, loads: 0 }))
afterEach(() => {
  Object.assign(pdf, { fail: 0, hold: undefined, loads: 0 })
})

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: () => ({
    promise: (async () => {
      pdf.loads += 1
      if (pdf.fail > 0) {
        pdf.fail -= 1
        throw Object.assign(new Error('Unexpected server response (502)'), { status: 502 })
      }
      await pdf.hold
      return pdfDocument()
    })(),
    destroy: () => Promise.resolve(),
  }),
  TextLayer: class {
    constructor({ container }: { container: HTMLElement }) {
      const line = (text: string) => Object.assign(document.createElement('span'), { textContent: text })
      container.append(
        line('Credit line renewal for Meghna'),
        Object.assign(document.createElement('br'), { role: 'presentation' }),
        line('Agro Industries Ltd.'),
      )
    }
    render() {
      return Promise.resolve()
    }
    cancel() {
      return undefined
    }
  },
}))

/** The mocked PDF.js document: 50 pages with the boards' outline. */
function pdfDocument() {
  return {
    numPages: 50,
    getPage: () =>
      Promise.resolve({
        getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
        render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
        streamTextContent: () => ({}),
        cleanup: () => undefined,
      }),
    getOutline: () =>
      Promise.resolve([
        { title: 'Cover', dest: [0, { name: 'Fit' }], items: [] },
        {
          title: 'Credit proposals',
          dest: [11, { name: 'Fit' }],
          items: [{ title: '5. Credit line renewal for Meghna Agro', dest: [11, { name: 'Fit' }], items: [] }],
        },
      ]),
    getDestination: () => Promise.resolve(null),
    getPageIndex: () => Promise.resolve(0),
  }
}

/** The CSS Custom Highlight API, which jsdom lacks: what the viewer marked. */
const marked = new Map<string, Range[]>()
/** The spies a test made, restored after it (not every mock: the setup's matchMedia stays). */
const spies: { mockRestore: () => void }[] = []
/** Globals a test put in place (jsdom has none of them), taken away after it; `unstubAllGlobals` would take the setup's too. */
const globals = globalThis as unknown as Record<string, unknown>
const PUT = ['Highlight', 'CSS', 'print'] as const
const had = Object.fromEntries(PUT.map((name) => [name, globals[name]]))
/** [print] as the browser's `window.print`. */
function stubPrint(print: () => void) {
  globals.print = print
}
beforeEach(() => {
  globals.Highlight = class {
    ranges: Range[]
    constructor(...ranges: Range[]) {
      this.ranges = ranges
    }
  }
  globals.CSS = {
    highlights: {
      set: (name: string, highlight: { ranges: Range[] }) => marked.set(name, highlight.ranges),
      delete: (name: string) => marked.delete(name),
    },
  }
  spies.push(vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA'))
})

afterEach(() => {
  marked.clear()
  for (const name of PUT) globals[name] = had[name]
  for (const spy of spies.splice(0)) spy.mockRestore()
})

const meeting: MeetingResponse = {
  id: 'm1',
  forumId: 'f1',
  forumName: 'Management Credit Committee',
  forumCode: 'MCC',
  typeVersion: 2,
  kind: 'ORDINARY',
  title: null,
  startsAt: '2026-11-18T03:00:00Z',
  endsAt: '2026-11-18T04:30:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2026-11-18T09:00:00',
  localEndsAt: '2026-11-18T10:30:00',
  mode: 'IN_PERSON',
  location: 'Board room',
  joinUrl: null,
  joinDetails: null,
  classificationId: 'l1',
  number: 12,
  label: 'MCC 12/2026',
  status: 'SCHEDULED',
  statusReason: null,
  relation: 'MEMBER',
  canManage: false,
  guests: [],
  version: 3,
}

const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'SCHEDULED',
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: 2,
  latestRevision: 2,
  publishedAt: '2026-11-17T10:00:00Z',
  note: null,
  preview: false,
  lastSeenRevision: 2,
  sections: [],
  whatChanged: null,
}

/** Farhana Rahman's copy of revision 2 (the boards' sample): item 5 on pages 12–30. */
const copy2: CopyDetailResponse = {
  copyId: 'c2',
  revision: 2,
  pages: 50,
  issuedAt: '2026-11-17T10:20:00Z',
  code: '7Q4KM2XR',
  current: true,
  items: [
    { number: '5', itemId: 'i5', firstPage: 12, pages: 19, kind: 'ITEM' },
    { number: '6', itemId: 'i6', firstPage: 34, pages: 1, kind: 'PLACEHOLDER' },
  ],
  changes: null,
}

const copy1: CopyDetailResponse = { ...copy2, copyId: 'c1', revision: 1, pages: 28, current: false, items: [] }

const mineWith = (members: 'READ_ONLY' | 'PRINT' | 'PRINT_AND_DOWNLOAD'): MyBookResponse => ({
  state: 'READY',
  copy: copy2,
  versions: [{ copyId: 'c1', revision: 1, issuedAt: '2026-11-11T09:05:00Z' }],
  policy: { members, idleMinutes: 15 },
})

const HITS: BookSearchResponse = {
  hits: [
    { page: 12, before: 'Credit line renewal for ', match: 'Meghna Agro', after: ' Industries Ltd.' },
    { page: 14, before: 'Security over ', match: 'Meghna Agro', after: '’s plant at Narsingdi' },
  ],
  total: 2,
  truncated: false,
}

interface Calls {
  searches: string[]
  prints: { body: BookPrintRequest; key: string | null }[]
}

function handlers(
  mine: MyBookResponse,
  calls: Calls = { searches: [], prints: [] },
  answers: { search?: (q: string) => Response | Promise<Response>; print?: () => Response } = {},
) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([{ id: 'l1', name: 'Confidential', rank: 1 }]),
    ),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>(meeting)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agenda)),
    http.get(`${API}/meetings/m1/declarations/mine`, () =>
      HttpResponse.json<MyDeclarationsResponse>({
        meetingId: 'm1',
        latestRevision: 2,
        reviewedRevision: 2,
        declarations: [],
        toReview: [],
      }),
    ),
    http.get(`${API}/meetings/m1/book/mine`, () => HttpResponse.json<MyBookResponse>(mine)),
    http.get(`${API}/meetings/m1/book/copies/c1`, () => HttpResponse.json<CopyDetailResponse>(copy1)),
    http.post(`${API}/meetings/m1/book/copies/:copyId/search`, async ({ request }) => {
      const { q = '' } = (await request.json()) as { q?: string }
      calls.searches.push(q)
      return answers.search ? await answers.search(q) : HttpResponse.json<BookSearchResponse>(HITS)
    }),
    http.post(`${API}/meetings/m1/book/copies/c2/prints`, async ({ request }) => {
      calls.prints.push({
        body: (await request.json()) as BookPrintRequest,
        key: request.headers.get('Idempotency-Key'),
      })
      return answers.print ? answers.print() : HttpResponse.json({ pages: 19 }, { status: 201 })
    }),
  ]
}

/** The viewer once it shows the copy of [revision]: its versions menu names it (on a phone the versions are in More). */
const viewerOf = async (revision?: number) => {
  const viewer = await screen.findByRole('dialog', { name: 'Board book · MCC 12/2026' }, { timeout: 10_000 })
  if (revision)
    await within(viewer).findByRole('button', { name: (name) => name.startsWith(`Revision ${String(revision)},`) })
  return viewer
}

/** The viewer on copy 2 at [where], its pages drawn. */
async function openAt(where = '') {
  const user = userEvent.setup()
  const rendered = renderRoute(`/meetings/m1?copy=mine${where}`)
  const viewer = await viewerOf(media.phone ? undefined : 2)
  expect(await within(viewer).findByText(/^\d+ \/ 50$/)).toBeInTheDocument()
  return { user, viewer, ...rendered }
}

describe('the rules behind search and print (E03 T6)', () => {
  it('folds words as the server does, and finds them across the text layer’s spans and lines', () => {
    expect(fold('  Délta­   TEXTILES ')).toBe('delta textiles')
    expect(fold('Straße')).toBe('strasse')
    expect(fold('مُحَمَّد')).toBe('محمد')
    const layer = document.createElement('div')
    layer.append(
      Object.assign(document.createElement('span'), { textContent: 'Credit line renewal for Meghna' }),
      document.createElement('br'),
      Object.assign(document.createElement('span'), { textContent: 'Agro Industries. MEGHNA agro again' }),
    )
    const ranges = rangesIn(layer, fold('meghna  AGRO'))
    expect(ranges.map((r) => r.toString())).toEqual(['MeghnaAgro', 'MEGHNA agro'])
    expect(rangesIn(layer, fold('Padma'))).toEqual([])
  })

  it('prints this item, pages within the book (at most 300) or the whole book', () => {
    const item = itemAt(copy2.items ?? [], 14, [
      { key: '0', title: '5. Credit line renewal for Meghna Agro', dest: null, items: [] },
    ])
    expect(item).toEqual({ number: '5', title: 'Credit line renewal for Meghna Agro', from: 12, to: 30 })
    expect(itemAt(copy2.items ?? [], 3)).toBeUndefined()
    expect(rangeOf('item', { item, from: 1, to: 1, pages: 50 })).toEqual({ from: 12, to: 30 })
    expect(rangeOf('whole', { from: 1, to: 1, pages: 50 })).toEqual({ from: 1, to: 50 })
    expect(rangeOf('whole', { from: 1, to: 1, pages: 301 })).toBeUndefined()
    expect(rangeOf('pages', { from: 3, to: 9, pages: 50 })).toEqual({ from: 3, to: 9 })
    expect(rangeOk(0, 3, 50)).toBe(false)
    expect(rangeOk(9, 3, 50)).toBe(false)
    expect(rangeOk(40, 51, 50)).toBe(false)
    expect(rangeOk(1, MAX_PRINT_PAGES, 400)).toBe(true)
    expect(rangeOk(1, MAX_PRINT_PAGES + 1, 400)).toBe(false)
    expect(rangeOk(2.5, 3, 50)).toBe(false)
  })
})

describe('Search in the book viewer (board B3)', () => {
  it('searches, says how many results, moves to one chosen and marks the words; Escape closes it', async () => {
    const calls: Calls = { searches: [], prints: [] }
    server.use(...handlers(mineWith('PRINT'), calls))
    const { user, viewer, container } = await openAt()
    await user.click(within(viewer).getByRole('button', { name: 'Search' }))
    const panel = await within(viewer).findByRole('region', { name: 'Search' })
    const field = within(panel).getByRole('searchbox', { name: 'Search this book' })
    expect(field).toHaveFocus()
    expect(panel).toHaveTextContent('F or Ctrl+F opens Search; Escape closes it.')

    // Too short: said under the field, nothing asked.
    await user.type(field, 'M{Enter}')
    expect(panel).toHaveTextContent('Type 2 to 100 characters.')
    expect(calls.searches).toEqual([])

    await user.clear(field)
    await user.type(field, '  Meghna Agro {Enter}')
    expect(await within(panel).findByRole('status')).toHaveTextContent('2 results')
    expect(calls.searches).toEqual(['Meghna Agro'])
    const results = within(panel).getByRole('list', { name: 'Results' })
    expect(within(results).getAllByRole('button')[0]).toHaveTextContent(
      'Page 12…Credit line renewal for Meghna Agro Industries Ltd.…',
    )
    // The words are marked on the pages drawn: across the line break, once a page.
    await waitFor(() => {
      expect(marked.get(SEARCH_HIGHLIGHT)?.length ?? 0).toBeGreaterThan(0)
    })
    expect(marked.get(SEARCH_HIGHLIGHT)?.[0]?.toString()).toBe('MeghnaAgro')
    await expectNoA11yViolations(container.ownerDocument.body)

    const second = within(results).getByRole('button', { name: /^Page 14/ })
    await user.click(second)
    expect(await within(viewer).findByText('14 / 50')).toBeInTheDocument()
    expect(second).toHaveAttribute('aria-current', 'true')
    expect(within(viewer).getByText('Page 14 of 50', { selector: '[aria-live] , p' })).toBeInTheDocument()

    // Escape closes the panel (and the marks with it), not the viewer.
    second.focus()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(within(viewer).queryByRole('region', { name: 'Search' })).toBeNull()
    })
    expect(marked.has(SEARCH_HIGHLIGHT)).toBe(false)
    expect(screen.getByRole('dialog', { name: /Board book/ })).toBeInTheDocument()

    // F opens it again with the last results; Ctrl+F too, with the words selected.
    await user.keyboard('f')
    const again = await within(viewer).findByRole('region', { name: 'Search' })
    expect(within(again).getByRole('searchbox')).toHaveValue('  Meghna Agro ')
    expect(within(again).getByRole('status')).toHaveTextContent('2 results')
    await user.click(within(viewer).getByRole('region', { name: 'Pages' }))
    await user.keyboard('{Control>}f{/Control}')
    expect(within(again).getByRole('searchbox')).toHaveFocus()
  }, 30_000)

  it('says when it shows only the first 100, when nothing is found, and when it was asked too often', async () => {
    const many: BookSearchResponse = {
      hits: Array.from({ length: 100 }, (_, i) => ({ page: (i % 50) + 1, before: 'of ', match: 'BDT', after: ' 1' })),
      total: 100,
      truncated: true,
    }
    server.use(
      ...handlers(mineWith('PRINT'), undefined, {
        search: (q) =>
          q === 'BDT'
            ? HttpResponse.json(many)
            : q === 'often'
              ? HttpResponse.json({ status: 429, title: 'Too many' }, { status: 429 })
              : HttpResponse.json<BookSearchResponse>({ hits: [], total: 0, truncated: false }),
      }),
    )
    const { user, viewer } = await openAt('&panel=search')
    const panel = await within(viewer).findByRole('region', { name: 'Search' })
    const field = within(panel).getByRole('searchbox', { name: 'Search this book' })
    await user.type(field, 'BDT{Enter}')
    expect(await within(panel).findByText('Showing the first 100 results')).toBeInTheDocument()
    expect(panel).toHaveTextContent('Add words to narrow the search.')
    expect(within(within(panel).getByRole('list', { name: 'Results' })).getAllByRole('button')).toHaveLength(100)

    await user.clear(field)
    await user.type(field, 'Padma Textiles{Enter}')
    expect(await within(panel).findByText('No results for “Padma Textiles”.')).toBeInTheDocument()
    expect(panel).toHaveTextContent('Words inside pictures, such as scanned pages, may not be found.')
    expect(marked.has(SEARCH_HIGHLIGHT)).toBe(false)

    await user.clear(field)
    await user.type(field, 'often{Enter}')
    expect(
      await within(panel).findByText(
        'You have searched this book many times in the last minute. Try again in a minute.',
      ),
    ).toBeInTheDocument()
  }, 30_000)

  it('drops an answer that comes after another version was opened: nothing of it is shown there', async () => {
    const calls: Calls = { searches: [], prints: [] }
    let answer: (() => void) | undefined
    const answered = new Promise<void>((resolve) => {
      answer = resolve
    })
    server.use(
      ...handlers(mineWith('PRINT'), calls, {
        search: async () => {
          await answered
          return HttpResponse.json<BookSearchResponse>(HITS)
        },
      }),
    )
    const { user, viewer } = await openAt()
    await user.click(within(viewer).getByRole('button', { name: 'Search' }))
    const panel = await within(viewer).findByRole('region', { name: 'Search' })
    await user.type(within(panel).getByRole('searchbox', { name: 'Search this book' }), 'Meghna Agro{Enter}')
    expect(await within(panel).findByRole('status')).toHaveTextContent('Searching')
    await waitFor(() => {
      expect(calls.searches).toEqual(['Meghna Agro'])
    })

    // Revision 1 opens before the answer comes.
    await user.click(within(viewer).getByRole('button', { name: /^Revision 2, current/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /^Revision 1/ }))
    const earlier = await viewerOf(1)
    const there = await within(earlier).findByRole('region', { name: 'Search' })
    act(() => {
      answer?.()
    })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(within(there).getByRole('searchbox', { name: 'Search this book' })).toHaveValue('')
    expect(within(there).getByRole('status')).toHaveTextContent('')
    expect(within(there).queryByRole('list', { name: 'Results' })).toBeNull()
    expect(within(there).getByRole('button', { name: 'Search' })).toBeEnabled()
  }, 30_000)

  it('on phones: Search in the bar opens a sheet; a result closes it and moves the pages', async () => {
    media.phone = true
    server.use(...handlers(mineWith('PRINT')))
    const { user, viewer } = await openAt()
    await user.click(within(viewer).getByRole('button', { name: 'Search' }))
    const sheet = await within(viewer).findByRole('region', { name: 'Search' })
    const field = within(sheet).getByRole('searchbox', { name: 'Search this book' })
    expect(field).toHaveFocus()
    await user.type(field, 'Meghna Agro{Enter}')
    await user.click(await within(sheet).findByRole('button', { name: /^Page 14/ }))
    await waitFor(() => {
      expect(within(viewer).queryByRole('region', { name: 'Search' })).toBeNull()
    })
    expect(await within(viewer).findByText('14 / 50')).toBeInTheDocument()
    expect(marked.get(SEARCH_HIGHLIGHT)?.length ?? 0).toBeGreaterThan(0)
  }, 30_000)
})

describe('Print and download (board B4)', () => {
  it('prints this item: recorded first, the pages prepared, the print dialog, then nothing left', async () => {
    const calls: Calls = { searches: [], prints: [] }
    server.use(...handlers(mineWith('PRINT'), calls))
    let atPrint: { pages: number; printing: boolean } | undefined
    const print = vi.fn(() => {
      const out = document.querySelector('.book-print-pages')
      atPrint = {
        pages: out?.querySelectorAll('img[src^="data:image/jpeg"]').length ?? 0,
        printing: document.documentElement.classList.contains('book-printing'),
      }
      window.dispatchEvent(new Event('afterprint'))
    })
    stubPrint(print)
    const { user, viewer, container } = await openAt('&item=i5')
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    // While the viewer is open, the browser's own print gets a sentence, never the pages.
    expect(document.documentElement).toHaveClass('book-open')
    expect(document.querySelector('.book-print-blocked')).toHaveTextContent(
      'To print from your book, use Print in the book viewer. Each print is recorded.',
    )
    expect(within(viewer).queryByRole('button', { name: 'Download' })).toBeNull()

    await user.click(within(viewer).getByRole('button', { name: 'Print' }))
    const dialog = await screen.findByRole('dialog', { name: 'Print from your book' })
    expect(within(dialog).getByRole('radio', { name: /This item/ })).toBeChecked()
    expect(dialog).toHaveTextContent('Item 5 · Credit line renewal for Meghna Agro: pages 12–30 (19 pages)')
    expect(dialog).toHaveTextContent('The whole book50 pages')
    expect(dialog).toHaveTextContent(/Your name is printed on every page\. Printing is recorded/)
    await expectNoA11yViolations(container.ownerDocument.body)

    // Pages out of the book: said under them, nothing recorded.
    await user.click(within(dialog).getByRole('radio', { name: 'Pages' }))
    const from = within(dialog).getByRole('spinbutton', { name: 'From page' })
    await user.clear(from)
    await user.type(from, '40')
    const to = within(dialog).getByRole('spinbutton', { name: 'To page' })
    await user.clear(to)
    await user.type(to, '60')
    await user.click(within(dialog).getByRole('button', { name: 'Print' }))
    expect(await within(dialog).findByText('Give pages from 1 to 50, at most 300 at a time.')).toBeInTheDocument()
    expect(from).toHaveFocus()
    expect(calls.prints).toEqual([])

    await user.click(within(dialog).getByRole('radio', { name: /This item/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Print' }))
    await waitFor(() => {
      expect(print).toHaveBeenCalledTimes(1)
    })
    expect(calls.prints).toHaveLength(1)
    expect(calls.prints[0]?.body).toEqual({ from: 12, to: 30 })
    expect(calls.prints[0]?.key).toMatch(/^[0-9a-f-]{36}$/)
    // The browser printed the 19 pages, and nothing of them is left.
    expect(atPrint).toEqual({ pages: 19, printing: true })
    expect(document.querySelector('.book-print-pages')?.childElementCount).toBe(0)
    expect(document.documentElement).not.toHaveClass('book-printing')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Preparing to print' })).toBeNull()
    })

    // Ctrl+P opens Print, as the button does.
    await user.keyboard('{Control>}p{/Control}')
    expect(await screen.findByRole('dialog', { name: 'Print from your book' })).toBeInTheDocument()
  }, 30_000)

  it('shows the progress with Cancel, and says when too many prints were made in the hour', async () => {
    let drawn = 0
    let release: (() => void) | undefined
    spies.push(
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => {
        drawn += 1
        return 'data:image/jpeg;base64,AAAA'
      }),
    )
    const print = vi.fn()
    stubPrint(print)
    let refuse = false
    server.use(
      ...handlers(mineWith('PRINT'), undefined, {
        print: () =>
          refuse
            ? HttpResponse.json({ status: 429, title: 'Too many' }, { status: 429 })
            : HttpResponse.json({ pages: 50 }, { status: 201 }),
      }),
    )
    const { user, viewer } = await openAt()
    // Each page waits until the test lets it go, so the progress can be seen.
    const images = HTMLImageElement.prototype as { decode?: () => Promise<void> }
    images.decode = () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
    await user.click(within(viewer).getByRole('button', { name: 'Print' }))
    let dialog = await screen.findByRole('dialog', { name: 'Print from your book' })
    expect(within(dialog).queryByRole('radio', { name: /This item/ })).toBeNull()
    await user.click(within(dialog).getByRole('radio', { name: /The whole book/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Print' }))
    const progress = await screen.findByRole('dialog', { name: 'Preparing to print' })
    await act(async () => {
      release?.()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(within(progress).getByRole('progressbar', { name: 'Pages prepared' })).toHaveAttribute(
        'aria-valuenow',
        '1',
      )
    })
    expect(progress).toHaveTextContent('Preparing 1 of 50 pages')
    expect(progress).toHaveTextContent('The whole book')
    await user.click(within(progress).getByRole('button', { name: 'Cancel' }))
    await act(async () => {
      release?.()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Preparing to print' })).toBeNull()
    })
    expect(print).not.toHaveBeenCalled()
    expect(document.querySelector('.book-print-pages')?.childElementCount).toBe(0)
    expect(drawn).toBeLessThan(50)
    delete images.decode

    refuse = true
    await user.click(within(viewer).getByRole('button', { name: 'Print' }))
    dialog = await screen.findByRole('dialog', { name: 'Print from your book' })
    await user.click(within(dialog).getByRole('button', { name: 'Print' }))
    expect(
      await within(dialog).findByText('You have printed from this book 20 times in the last hour. Try again later.'),
    ).toBeInTheDocument()
  }, 30_000)

  it('READ_ONLY: no Print or Download; Ctrl+P says the book cannot be printed; the print sheet says so too', async () => {
    server.use(...handlers(mineWith('READ_ONLY')))
    const { user, viewer, container } = await openAt()
    expect(within(viewer).queryByRole('button', { name: 'Print' })).toBeNull()
    expect(within(viewer).queryByRole('button', { name: 'Download' })).toBeNull()
    expect(document.querySelector('.book-print-blocked')).toHaveTextContent(
      'This book cannot be printedPrinting is turned off for the Management Credit Committee.',
    )
    await user.keyboard('{Control>}p{/Control}')
    const refused = await screen.findByRole('alertdialog', { name: 'This book cannot be printed' })
    expect(refused).toHaveTextContent(
      'Printing is turned off for the Management Credit Committee. Your name is on every page of your copy, and opening it is recorded.',
    )
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(refused).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })
    expect(screen.getByRole('dialog', { name: /Board book/ })).toBeInTheDocument()
  }, 30_000)

  it('PRINT_AND_DOWNLOAD: Download fetches the copy’s attachment; an earlier version has neither', async () => {
    server.use(...handlers(mineWith('PRINT_AND_DOWNLOAD')))
    const clicked: { href: string; download: string }[] = []
    spies.push(
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ href: this.getAttribute('href') ?? '', download: this.download })
      }),
    )
    const { user, viewer } = await openAt()
    // With the reader's marks read, Download is a menu (E04 T6): the copy as issued, or with my notes.
    await within(viewer).findByRole('group', { name: 'Mark the page' }, { timeout: 10_000 })
    await user.click(within(viewer).getByRole('button', { name: 'Download' }))
    await user.click(await screen.findByRole('menuitem', { name: /Your copy as issued/ }))
    expect(clicked).toEqual([
      { href: '/api/v1/meetings/m1/book/copies/c2/download', download: 'board-book-revision-2.pdf' },
    ])
    expect(await screen.findByText('Downloading board-book-revision-2.pdf. The download is recorded.')).toBeVisible()

    // The earlier version: read and searched, never printed or downloaded.
    await user.click(within(viewer).getByRole('button', { name: /^Revision 2, current/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /^Revision 1/ }))
    const earlier = await viewerOf(1)
    expect(await within(earlier).findByText(/^\d+ \/ 50$/)).toBeInTheDocument()
    expect(within(earlier).queryByRole('button', { name: 'Print' })).toBeNull()
    expect(within(earlier).queryByRole('button', { name: 'Download' })).toBeNull()
    expect(within(earlier).getByRole('button', { name: 'Search' })).toBeInTheDocument()
    expect(document.querySelector('.book-print-blocked')).toHaveTextContent(
      'Earlier versions cannot be printed or downloaded.',
    )
    await user.keyboard('{Control>}p{/Control}')
    expect(await screen.findByRole('alertdialog', { name: 'This version cannot be printed' })).toBeInTheDocument()
  }, 30_000)

  it('offers Print only once the pages have loaded: Ctrl+P before then neither opens nor records it', async () => {
    const calls: Calls = { searches: [], prints: [] }
    server.use(...handlers(mineWith('PRINT'), calls))
    let loaded: (() => void) | undefined
    pdf.hold = new Promise<void>((resolve) => {
      loaded = resolve
    })
    const user = userEvent.setup()
    renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf(2)
    await waitFor(() => {
      expect(pdf.loads).toBe(1)
    })
    expect(within(viewer).queryByRole('button', { name: 'Print' })).toBeNull()
    await user.keyboard('{Control>}p{/Control}')
    expect(screen.queryByRole('dialog', { name: 'Print from your book' })).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(calls.prints).toEqual([])

    act(() => {
      loaded?.()
    })
    expect(await within(viewer).findByText(/^\d+ \/ 50$/)).toBeInTheDocument()
    await user.click(await within(viewer).findByRole('button', { name: 'Print' }))
    expect(await screen.findByRole('dialog', { name: 'Print from your book' })).toBeInTheDocument()
  }, 30_000)

  it('Try again loads the pages again after they could not be read', async () => {
    server.use(...handlers(mineWith('PRINT')))
    pdf.fail = 1
    const user = userEvent.setup()
    renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf(2)
    expect(await within(viewer).findByText('Your book could not be read. Try again.')).toBeInTheDocument()
    expect(within(viewer).queryByRole('button', { name: 'Print' })).toBeNull()
    await user.click(within(viewer).getByRole('button', { name: 'Try again' }))
    expect(await within(viewer).findByText(/^\d+ \/ 50$/)).toBeInTheDocument()
    expect(pdf.loads).toBe(2)
    expect(within(viewer).getByRole('button', { name: 'Print' })).toBeInTheDocument()
  }, 30_000)

  it('leaves neither the stylesheet’s class nor the container behind when the viewer closes', async () => {
    server.use(...handlers(mineWith('PRINT')))
    const { user, viewer } = await openAt()
    expect(document.documentElement).toHaveClass('book-open')
    await user.click(within(viewer).getByRole('button', { name: 'Back to the meeting' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Board book/ })).toBeNull()
    })
    expect(document.documentElement).not.toHaveClass('book-open')
    expect(document.querySelector('.book-print')).toBeNull()
  }, 30_000)
})
