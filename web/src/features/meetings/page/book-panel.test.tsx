import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  BookChangesResponse,
  BookStatusResponse,
  BookVersionResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { pollEvery, POLL_BUSY_MS, POLL_WAITING_MS } from './book'
import { meetingSearch } from './search'

/**
 * The "Board book" panel and its viewer (Phase 5 E01 T5, design §6, test plan): every state of the panel, the polling,
 * Open the book with the outline, See someone's book, Compile again and its refusals, and who sees none of it. PDF.js
 * is mocked at `getDocument` (it does not run in jsdom); its outline is the book's.
 */
const API = `${API_ORIGIN}/api/v1`

const pdf = vi.hoisted(() => ({ urls: [] as string[], pageIndexOf: [] as unknown[] }))
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: ({ url }: { url: string }) => {
    pdf.urls.push(url)
    return {
      promise: Promise.resolve({
        numPages: 40,
        getPage: () => new Promise(() => undefined),
        getOutline: () =>
          Promise.resolve([
            { title: 'Cover', dest: [{ num: 1, gen: 0 }, { name: 'Fit' }], items: [] },
            { title: 'Contents', dest: [{ num: 4, gen: 0 }, { name: 'Fit' }], items: [] },
            {
              title: 'For decision',
              dest: [{ num: 9, gen: 0 }, { name: 'Fit' }],
              items: [
                {
                  title: '5 Term loan, Delta Textiles',
                  dest: [{ num: 12, gen: 0 }, { name: 'Fit' }],
                  items: [{ title: 'Credit memo CR/2026/0142', dest: 'named-paper', items: [] }],
                },
              ],
            },
          ]),
        getDestination: (name: string) =>
          Promise.resolve(name === 'named-paper' ? [{ num: 30, gen: 0 }, { name: 'Fit' }] : null),
        getPageIndex: (ref: { num: number }) => {
          pdf.pageIndexOf.push(ref)
          return Promise.resolve(ref.num === 30 ? 7 : 2)
        },
      }),
      destroy: () => Promise.resolve(),
    }
  },
  TextLayer: class {
    render() {
      return Promise.resolve()
    }
    cancel() {
      return undefined
    }
  },
}))

afterEach(() => {
  pdf.urls.length = 0
  pdf.pageIndexOf.length = 0
})

const meeting: MeetingResponse = {
  id: 'm1',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  forumCode: 'BRC',
  typeVersion: 2,
  kind: 'ORDINARY',
  title: null,
  startsAt: '2026-12-12T04:00:00Z',
  endsAt: '2026-12-12T07:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2026-12-12T10:00:00',
  localEndsAt: '2026-12-12T13:00:00',
  mode: 'IN_PERSON',
  location: 'Board Room',
  joinUrl: null,
  joinDetails: null,
  classificationId: 'l1',
  number: 3,
  label: 'BRC 3/2026',
  status: 'SCHEDULED',
  statusReason: null,
  relation: 'OFFICER',
  canManage: true,
  guests: [{ userId: 'u5', name: 'N. Hossain', note: null, addedAt: '2026-11-18T09:00:00Z' }],
  version: 3,
}

const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'SCHEDULED',
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: 1,
  latestRevision: 1,
  publishedAt: '2026-12-10T06:00:00Z',
  note: null,
  preview: false,
  lastSeenRevision: 1,
  sections: [],
  whatChanged: null,
}

const version = (extra: Partial<BookVersionResponse>): BookVersionResponse => ({
  bookId: 'b1',
  state: 'READY',
  pages: 412,
  pagesDone: 412,
  builtForRevision: 1,
  readers: 9,
  readerIds: [],
  unavailablePapers: 0,
  mayOpen: true,
  mine: false,
  ...extra,
})

const ready: BookStatusResponse = {
  meetingId: 'm1',
  revision: 1,
  state: 'READY',
  pagesDone: 1100,
  pagesTotal: 1100,
  books: [
    version({ bookId: 'b1', mine: true, readers: 9 }),
    version({ bookId: 'b2', pages: 380, readers: 4 }),
    version({ bookId: 'b3', pages: 308, readers: 2 }),
  ],
  myBookId: 'b1',
  mayCompile: true,
  mayPreview: true,
  planError: null,
  checkedAt: '2026-12-10T06:01:00Z',
}

const compiling: BookStatusResponse = {
  ...ready,
  state: 'COMPILING',
  pagesDone: 140,
  pagesTotal: 412,
  books: [version({ bookId: 'b1', mine: true, state: 'COMPILING', pagesDone: 140, mayOpen: false })],
}

const failed: BookStatusResponse = {
  ...ready,
  state: 'FAILED',
  books: [version({ bookId: 'b1', mine: true, state: 'FAILED', error: 'TOO_MANY_PAGES', mayOpen: false })],
}

const copiesOf = (ready: number, wanted: number, failed = 0) => ({
  wanted,
  ready,
  making: wanted - ready - failed > 0 ? 1 : 0,
  pending: Math.max(wanted - ready - failed - 1, 0),
  failed,
})

interface Calls {
  book: number
  compiled: { key: string | null }[]
  as: string[]
  changes?: string[]
  /** The one-byte reads of a book without a name made before the viewer opens it (M4): its address and Range. */
  probes?: string[]
}

const STEP_UP = { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 }

function handlers(
  answers: BookStatusResponse[] | null,
  options: {
    meeting?: MeetingResponse
    calls?: Calls
    compile?: () => Response
    changes?: BookChangesResponse
    /** The officer's step-up: none yet asks for it on the book's read (M4). */
    stepUp?: { done: boolean }
  } = {},
) {
  const calls = options.calls ?? { book: 0, compiled: [], as: [] }
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([{ id: 'l1', name: 'Confidential', rank: 1 }]),
    ),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>(options.meeting ?? meeting)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agenda)),
    http.get(`${API}/meetings/m1/declarations/mine`, () =>
      HttpResponse.json<MyDeclarationsResponse>({
        meetingId: 'm1',
        latestRevision: 1,
        reviewedRevision: 1,
        declarations: [],
        toReview: [],
      }),
    ),
    http.get(`${API}/forums/f1/members`, () =>
      HttpResponse.json([
        { id: 'fm1', person: { id: 'u2', name: 'A. Director' }, state: 'IN_OFFICE' },
        { id: 'fm2', person: { id: 'u3', name: 'B. Director' }, state: 'IN_OFFICE' },
      ]),
    ),
    http.get(`${API}/meetings/m1/agenda/draft`, () => HttpResponse.json({ sections: [] })),
    http.get(`${API}/meetings/m1/book`, () => {
      calls.book += 1
      if (!answers) return HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 })
      return HttpResponse.json<BookStatusResponse>(answers[Math.min(calls.book - 1, answers.length - 1)] ?? ready)
    }),
    // The officer's own copy opens in the readers' book viewer (E03 T5), which asks for it.
    http.get(`${API}/meetings/m1/book/mine`, () =>
      HttpResponse.json({
        state: 'READY',
        copy: {
          copyId: 'c1',
          revision: 1,
          pages: 40,
          issuedAt: '2026-12-10T06:05:00Z',
          code: '7F3KQ2QD',
          current: true,
          items: [],
        },
        versions: [],
        policy: { members: 'PRINT', idleMinutes: 15 },
      }),
    ),
    http.get(`${API}/meetings/m1/book/changes`, ({ request }) => {
      calls.changes?.push(new URL(request.url).searchParams.get('revision') ?? '')
      return options.changes
        ? HttpResponse.json<BookChangesResponse>(options.changes)
        : HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 })
    }),
    http.get(`${API}/meetings/m1/book/as/:userId`, ({ params }) => {
      const userId = String(params.userId)
      calls.as.push(userId)
      if (userId === 'u3') {
        return HttpResponse.json({ status: 403, title: 'Forbidden', reason: 'RECUSED' }, { status: 403 })
      }
      // N. Hossain's copy is made (E02); A. Director's is not yet.
      const copy = userId === 'u5' ? { copyId: 'c5', state: 'READY', code: '7F3KQ2QD' } : null
      return HttpResponse.json({ userId, bookId: 'b2', state: 'READY', copy, versions: [] })
    }),
    http.get(`${API}/meetings/m1/book/books/:bookId/content`, ({ request }) => {
      const url = new URL(request.url)
      calls.probes?.push(`${url.pathname}${url.search} ${request.headers.get('Range') ?? ''}`)
      if (options.stepUp && !options.stepUp.done) return HttpResponse.json(STEP_UP, { status: 401 })
      return new HttpResponse(new Uint8Array([37]), { status: 206, headers: { 'Content-Range': 'bytes 0-0/1000' } })
    }),
    http.post(`${API}/auth/step-up`, () => {
      if (options.stepUp) options.stepUp.done = true
      return new HttpResponse(null, { status: 204 })
    }),
    http.post(`${API}/meetings/m1/book/compile`, ({ request }) => {
      calls.compiled.push({ key: request.headers.get('Idempotency-Key') })
      return options.compile
        ? options.compile()
        : HttpResponse.json<BookStatusResponse>({ ...compiling, pagesDone: 0 }, { status: 202 })
    }),
  ]
}

const panel = () => screen.findByRole('region', { name: 'Board book' }, { timeout: 10_000 })

describe('the Board book panel (Phase 5 E01 T5)', () => {
  it('asks again every 2 s while planning or compiling, every 15 s while waiting, and not otherwise', () => {
    expect(pollEvery('PLANNING')).toBe(POLL_BUSY_MS)
    expect(pollEvery('COMPILING')).toBe(2_000)
    expect(pollEvery('WAITING')).toBe(POLL_WAITING_MS)
    expect(POLL_WAITING_MS).toBe(15_000)
    for (const state of ['NONE', 'READY', 'PARTLY_FAILED', 'FAILED', undefined] as const) {
      expect(pollEvery(state)).toBe(false)
    }
  })

  it('reads the open book from the address: a version by its id, or someone by theirs, never both', () => {
    expect(meetingSearch({ book: 'b-1', tab: 'agenda' })).toEqual({ book: 'b-1', tab: 'agenda' })
    expect(meetingSearch({ as: 'u-5' })).toEqual({ as: 'u-5' })
    expect(meetingSearch({ book: 'b-1', as: 'u-5' })).toEqual({ book: 'b-1' })
    expect(meetingSearch({ book: '../x', as: ['u'] })).toEqual({})
  })

  it('shows the compile’s progress, announced, and turns to the ready book without a reload', async () => {
    const calls: Calls = { book: 0, compiled: [], as: [] }
    server.use(...handlers([compiling, ready], { calls }))
    const { container } = renderRoute('/meetings/m1')

    const card = await panel()
    expect(card).toHaveTextContent('Compiling… 140 of 412 pages')
    const bar = within(card).getByRole('progressbar', { name: 'Board book' })
    expect(bar).toHaveAttribute('aria-valuenow', '140')
    expect(bar).toHaveAttribute('aria-valuemax', '412')
    expect(within(card).getByRole('status')).toHaveTextContent('Compiling the board book: 25% done')
    // Above the agenda, in the agenda's column.
    const agendaRegion = screen.getByRole('region', { name: 'Agenda' })
    expect(card.compareDocumentPosition(agendaRegion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await expectNoA11yViolations(container)

    // Asked again 2 s later: ready, with no reload.
    await waitFor(
      () => {
        expect(within(card).getByRole('status')).toHaveTextContent('Revision 1 · 412 pages')
      },
      { timeout: 8000 },
    )
    expect(within(card).queryByRole('progressbar')).toBeNull()
    expect(card).toHaveTextContent('3 versions for 15 people')
    expect(within(card).getByText('Yours')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Open the book' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'See someone’s book' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Compile again' })).toBeNull()
    await expectNoA11yViolations(container)
    // Ready: no more asking.
    const asked = calls.book
    await act(() => new Promise((resolve) => setTimeout(resolve, 2500)))
    expect(calls.book).toBe(asked)
  }, 20_000)

  it('says each other state in words', async () => {
    const cases: [BookStatusResponse, string][] = [
      [{ ...ready, state: 'NONE', books: [] }, 'The book is made when the agenda is published.'],
      [{ ...ready, state: 'PLANNING', books: [] }, 'Planning the book for each reader…'],
      [
        { ...ready, state: 'WAITING', books: [version({ state: 'WAITING', mayOpen: false })] },
        'Waiting for papers to finish converting.',
      ],
      [
        {
          ...ready,
          revision: 2,
          books: [version({ mine: true, builtForRevision: 1, unavailablePapers: 1, readers: 1 })],
        },
        'Unchanged since revision 1One version for 1 person1 paper could not be included',
      ],
    ]
    for (const [status, words] of cases) {
      server.use(...handlers([status]))
      const view = renderRoute('/meetings/m1')
      expect((await panel()).textContent.replace(/\s+/g, ' ')).toContain(words.replace(/\s+/g, ' '))
      view.unmount()
    }
  }, 30_000)

  it('says why the book failed, and lets a secretary compile again once per press, with the refusals in words', async () => {
    const user = userEvent.setup()
    const calls: Calls = { book: 0, compiled: [], as: [] }
    let answer: () => Response = () =>
      HttpResponse.json({ status: 409, title: 'Conflict', reason: 'NOTHING_TO_COMPILE' }, { status: 409 })
    server.use(...handlers([failed], { calls, compile: () => answer() }))
    const { container } = renderRoute('/meetings/m1')

    const card = await panel()
    expect(card).toHaveTextContent('The book could not be compiled.')
    expect(card).toHaveTextContent('The book is longer than the organisation’s page limit.')
    expect(within(card).queryByRole('button', { name: 'Open the book' })).toBeNull()
    await expectNoA11yViolations(container)

    await user.click(within(card).getByRole('button', { name: 'Compile again' }))
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'There is nothing to compile again: every version is ready or on its way.',
    )
    answer = () => HttpResponse.json({ status: 429, title: 'Too Many Requests' }, { status: 429 })
    await user.click(within(card).getByRole('button', { name: 'Compile again' }))
    expect(await within(card).findByText(/asked for too often in the last hour/)).toBeInTheDocument()

    answer = () => HttpResponse.json<BookStatusResponse>({ ...compiling, pagesDone: 0 }, { status: 202 })
    await user.click(within(card).getByRole('button', { name: 'Compile again' }))
    expect(await within(card).findByText('Compiling… 0 of 412 pages')).toBeInTheDocument()
    expect(await screen.findByText('The book will be compiled again.')).toBeInTheDocument()
    // Each press its own key.
    expect(calls.compiled).toHaveLength(3)
    expect(new Set(calls.compiled.map((c) => c.key)).size).toBe(3)
  }, 20_000)

  it('gives the chair the reason but not Compile again, and a recused officer no See someone’s book', async () => {
    server.use(...handlers([{ ...failed, mayCompile: false }]))
    const chair = renderRoute('/meetings/m1')
    const card = await panel()
    expect(card).toHaveTextContent('The book is longer than the organisation’s page limit.')
    expect(within(card).queryByRole('button', { name: 'Compile again' })).toBeNull()
    chair.unmount()

    server.use(...handlers([{ ...ready, mayPreview: false }]))
    renderRoute('/meetings/m1')
    const recused = await panel()
    expect(within(recused).getByRole('button', { name: 'Open the book' })).toBeInTheDocument()
    expect(within(recused).queryByRole('button', { name: 'See someone’s book' })).toBeNull()
  }, 20_000)

  it('shows nothing to a member, and nothing when the server says the book is not theirs to see', async () => {
    const calls: Calls = { book: 0, compiled: [], as: [] }
    server.use(...handlers([ready], { calls, meeting: { ...meeting, relation: 'MEMBER', canManage: false } }))
    const member = renderRoute('/meetings/m1')
    expect(await screen.findByRole('region', { name: 'Agenda' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Board book' })).toBeNull()
    expect(calls.book).toBe(0)
    member.unmount()

    const officer: Calls = { book: 0, compiled: [], as: [] }
    server.use(...handlers(null, { calls: officer }))
    renderRoute('/meetings/m1')
    expect(await screen.findByRole('region', { name: 'Agenda' }, { timeout: 5000 })).toBeInTheDocument()
    await waitFor(() => {
      expect(officer.book).toBeGreaterThan(0)
    })
    expect(screen.queryByRole('region', { name: 'Board book' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  }, 20_000)

  it('opens the book in the viewer with its outline, moves to an entry, and Back returns to the meeting', async () => {
    const user = userEvent.setup()
    server.use(...handlers([{ ...ready, copiesState: 'READY', copies: copiesOf(15, 15), myCopyId: 'c1' }]))
    const { container } = renderRoute('/meetings/m1')

    // The officer's own copy, their name on every page (E02 T4), in the readers' book viewer (E03 T5: ?copy=mine).
    const open = within(await panel()).getByRole('button', { name: 'Open the book' })
    await user.click(open)
    const viewer = await screen.findByRole('dialog', { name: 'Board book · BRC 3/2026 · revision 1' })
    expect(await within(viewer).findByText('1 / 40')).toBeInTheDocument()
    expect(pdf.urls).toEqual(['/api/v1/meetings/m1/book/copies/c1/content'])
    // The outline beside the pages, open on desktop.
    const contents = await within(viewer).findByRole('navigation', { name: 'Bookmarks' })
    expect(within(viewer).getByRole('button', { name: 'Bookmarks' })).toHaveAttribute('aria-expanded', 'true')
    expect(
      within(contents)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Cover', 'Contents', 'For decision', '5 Term loan, Delta Textiles', 'Credit memo CR/2026/0142'])
    await expectNoA11yViolations(container.ownerDocument.body)
    // A paper's own bookmark (a named destination): its page, said, and the focus on the pages.
    await user.click(within(contents).getByRole('button', { name: 'Credit memo CR/2026/0142' }))
    expect(await within(viewer).findByText('8 / 40')).toBeInTheDocument()
    expect(pdf.pageIndexOf).toEqual([{ num: 30, gen: 0 }])
    expect(within(viewer).getByRole('region', { name: 'Pages' })).toHaveFocus()
    // Hiding the outline.
    await user.click(within(viewer).getByRole('button', { name: 'Bookmarks' }))
    expect(within(viewer).queryByRole('navigation', { name: 'Bookmarks' })).toBeNull()

    await user.click(within(viewer).getByRole('button', { name: 'Back to the meeting' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Board book/ })).toBeNull()
    })
    await waitFor(() => {
      expect(open).toHaveFocus()
    })
  }, 20_000)

  it('lays the outline over the pages on a phone, only when asked for, and closes it once an entry is chosen', async () => {
    media.phone = true
    const user = userEvent.setup()
    server.use(...handlers([ready]))
    renderRoute('/meetings/m1')

    await user.click(within(await panel()).getByRole('button', { name: 'Open the book' }))
    // No copy of their own yet: the book without a name, said so (E02 T4).
    const viewer = await screen.findByRole('dialog', { name: 'Board book · BRC 3/2026 · not marked with a name' })
    await waitFor(() => {
      expect(pdf.urls).toEqual(['/api/v1/meetings/m1/book/books/b1/content'])
    })
    const toggle = await within(viewer).findByRole('button', { name: 'Bookmarks' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(viewer).queryByRole('navigation', { name: 'Bookmarks' })).toBeNull()
    await user.click(toggle)
    const contents = within(viewer).getByRole('navigation', { name: 'Bookmarks' })
    await user.click(within(contents).getByRole('button', { name: 'For decision' }))
    expect(await within(viewer).findByText('3 / 40')).toBeInTheDocument()
    expect(within(viewer).queryByRole('navigation', { name: 'Bookmarks' })).toBeNull()
  }, 20_000)

  it('asks for the step-up before the book without a name opens; cancelled, the panel stays as it was', async () => {
    media.phone = false
    const user = userEvent.setup()
    const calls: Calls = { book: 0, compiled: [], as: [], probes: [] }
    const stepUp = { done: false }
    server.use(...handlers([ready], { calls, stepUp }))
    renderRoute('/meetings/m1')
    const open = within(await panel()).getByRole('button', { name: 'Open the book' })

    // Cancelled: no viewer, nothing said, the book's bytes never asked for.
    await user.click(open)
    let confirm = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).toBeNull()
    })
    expect(screen.queryByRole('dialog', { name: /Board book/ })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls.probes).toEqual(['/api/v1/meetings/m1/book/books/b1/content bytes=0-0'])
    expect(pdf.urls).toEqual([])

    // Confirmed: the one-byte read again, then the viewer opens the book (not asked a second time as it opens).
    await user.click(open)
    confirm = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(confirm).findByLabelText('Code'), '123456')
    await user.click(within(confirm).getByRole('button', { name: 'Confirm' }))
    const viewer = await screen.findByRole('dialog', { name: 'Board book · BRC 3/2026 · not marked with a name' })
    expect(await within(viewer).findByText('1 / 40')).toBeInTheDocument()
    expect(pdf.urls).toEqual(['/api/v1/meetings/m1/book/books/b1/content'])
    expect(calls.probes).toHaveLength(3)
  }, 30_000)

  it('asks for the step-up before someone’s book without a name opens as them', async () => {
    const user = userEvent.setup()
    const calls: Calls = { book: 0, compiled: [], as: [], probes: [] }
    const stepUp = { done: false }
    server.use(...handlers([ready], { calls, stepUp }))
    renderRoute('/meetings/m1')
    await user.click(within(await panel()).getByRole('button', { name: 'See someone’s book' }))
    const dialog = await screen.findByRole('dialog', { name: 'See someone’s book' })
    await user.click(within(dialog).getByRole('combobox', { name: /Person/ }))
    await user.click(await screen.findByRole('option', { name: 'A. Director' }))
    await user.click(within(dialog).getByRole('button', { name: 'Open their book' }))
    const confirm = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).toBeNull()
    })
    // The person picker stays, nothing opened.
    expect(screen.getByRole('dialog', { name: 'See someone’s book' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: /^Board book/ })).toBeNull()
    expect(calls.probes).toEqual(['/api/v1/meetings/m1/book/books/b2/content?as=u2 bytes=0-0'])
    expect(pdf.urls).toEqual([])
  }, 30_000)

  it('opens someone’s book as them, and says why it may not', async () => {
    const user = userEvent.setup()
    const calls: Calls = { book: 0, compiled: [], as: [] }
    server.use(...handlers([ready], { calls }))
    const { container } = renderRoute('/meetings/m1')

    const see = within(await panel()).getByRole('button', { name: 'See someone’s book' })
    await user.click(see)
    let dialog = await screen.findByRole('dialog', { name: 'See someone’s book' })
    await expectNoA11yViolations(container.ownerDocument.body)
    // A recused officer is refused by the server: said in the dialog.
    await user.click(within(dialog).getByRole('combobox', { name: /Person/ }))
    await user.click(await screen.findByRole('option', { name: 'B. Director' }))
    await user.click(within(dialog).getByRole('button', { name: 'Open their book' }))
    expect(await within(dialog).findByText(/cannot see others’ books/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await user.click(see)
    dialog = await screen.findByRole('dialog', { name: 'See someone’s book' })
    await user.click(within(dialog).getByRole('combobox', { name: /Person/ }))
    await user.click(await screen.findByRole('option', { name: 'N. Hossain' }))
    await user.click(within(dialog).getByRole('button', { name: 'Open their book' }))
    // Their copy is made: it opens, "Copy for" them (E02 T4).
    const viewer = await screen.findByRole('dialog', { name: 'Copy for N. Hossain · BRC 3/2026' })
    expect(await within(viewer).findByText('1 / 40')).toBeInTheDocument()
    expect(pdf.urls).toEqual(['/api/v1/meetings/m1/book/copies/c5/content'])
    expect(calls.as).toEqual(['u3', 'u5', 'u5'])
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(see).toHaveFocus()
    })

    // Their copy is not made yet: their book as them, said so.
    await user.click(see)
    dialog = await screen.findByRole('dialog', { name: 'See someone’s book' })
    await user.click(within(dialog).getByRole('combobox', { name: /Person/ }))
    await user.click(await screen.findByRole('option', { name: 'A. Director' }))
    await user.click(within(dialog).getByRole('button', { name: 'Open their book' }))
    const plain = await screen.findByRole('dialog', {
      name: 'Board book · BRC 3/2026 · as A. Director · their copy is not made yet',
    })
    expect(await within(plain).findByText('1 / 40')).toBeInTheDocument()
    expect(pdf.urls.at(-1)).toBe('/api/v1/meetings/m1/book/books/b2/content?as=u2')
    await expectNoA11yViolations(container.ownerDocument.body)
  }, 20_000)
})

/**
 * E02 T4 (design §6): the readers' copies on the panel, what changed in a revision, and E01's missing words (the
 * waiting papers' count, the titles of papers that could not be included, the page cap's number).
 */
describe('the Board book panel’s copies and what changed (Phase 5 E02 T4)', () => {
  const making: BookStatusResponse = { ...ready, copiesState: 'MAKING', copies: copiesOf(9, 15), myCopyId: null }
  const made: BookStatusResponse = { ...ready, copiesState: 'READY', copies: copiesOf(15, 15), myCopyId: 'c1' }

  it('asks again every 2 s while copies are made, and not once they are', () => {
    expect(pollEvery('READY', 'MAKING')).toBe(POLL_BUSY_MS)
    expect(pollEvery('PARTLY_FAILED', 'MAKING')).toBe(POLL_BUSY_MS)
    for (const copies of ['NONE', 'READY', 'PARTLY_FAILED', undefined] as const) {
      expect(pollEvery('READY', copies)).toBe(false)
    }
  })

  it('shows the copies being made, announced, and turns to every copy made without a reload', async () => {
    const calls: Calls = { book: 0, compiled: [], as: [] }
    server.use(...handlers([making, made], { calls }))
    const { container } = renderRoute('/meetings/m1')

    const card = await panel()
    expect(card).toHaveTextContent('Making copies… 9 of 15')
    const bar = within(card).getByRole('progressbar', { name: 'Copies made' })
    expect(bar).toHaveAttribute('aria-valuenow', '9')
    expect(bar).toHaveAttribute('aria-valuemax', '15')
    expect(within(card).getByText('Making the readers’ copies: 50% done')).toHaveAttribute('role', 'status')
    // Until their own copy is made, Open the book opens the book without their name.
    expect(card).toHaveTextContent(
      'Your copy is being made. Until it is, Open the book opens the book without your name.',
    )
    await expectNoA11yViolations(container)

    await waitFor(
      () => {
        expect(card).toHaveTextContent('15 copies made, each marked with its reader’s name')
      },
      { timeout: 8000 },
    )
    expect(within(card).queryByRole('progressbar')).toBeNull()
    expect(card).not.toHaveTextContent('Your copy is being made')
    await expectNoA11yViolations(container)
    const asked = calls.book
    await act(() => new Promise((resolve) => setTimeout(resolve, 2500)))
    expect(calls.book).toBe(asked)
  }, 20_000)

  it('says the copies that could not be made, with Compile again for a secretary', async () => {
    const user = userEvent.setup()
    const calls: Calls = { book: 0, compiled: [], as: [] }
    server.use(
      ...handlers([{ ...made, copiesState: 'PARTLY_FAILED', copies: copiesOf(14, 15, 1) }], {
        calls,
        compile: () => HttpResponse.json<BookStatusResponse>(making, { status: 202 }),
      }),
    )
    const { container } = renderRoute('/meetings/m1')

    const card = await panel()
    expect(card).toHaveTextContent('14 copies made, each marked with its reader’s name')
    expect(card).toHaveTextContent('1 copy could not be made.')
    expect(card).not.toHaveTextContent('could not be compiled')
    await expectNoA11yViolations(container)
    await user.click(within(card).getByRole('button', { name: 'Compile again' }))
    expect(await within(card).findByText('Making copies… 9 of 15')).toBeInTheDocument()
    expect(calls.compiled).toHaveLength(1)
  }, 20_000)

  it('says how many papers it waits for, names the papers that could not be included, and gives the page cap', async () => {
    const cases: [BookStatusResponse, string][] = [
      [
        { ...ready, state: 'WAITING', waitingPapers: 2, books: [version({ state: 'WAITING', mayOpen: false })] },
        'Waiting for 2 papers to finish converting. The book is compiled as soon as they are ready.',
      ],
      [
        {
          ...ready,
          unavailablePapers: 1,
          unavailable: [{ paperId: 'p1', title: 'Credit memo CR/2026/0142' }],
        },
        '1 paper could not be included: Credit memo CR/2026/0142. The book shows a page in its place.',
      ],
      [
        {
          ...ready,
          unavailablePapers: 3,
          unavailable: [
            { paperId: 'p1', title: 'Credit memo' },
            { paperId: 'p2', title: 'Site visit' },
          ],
        },
        '3 papers could not be included, among them Credit memo and Site visit. The book shows a page in their place.',
      ],
      // A paper the officer may not read is counted, not named.
      [{ ...ready, unavailablePapers: 2, unavailable: [] }, '2 papers could not be included: the book shows a page'],
      [{ ...failed, pageCap: 3000 }, 'The book is longer than the organisation’s limit of 3,000 pages.'],
    ]
    for (const [status, words] of cases) {
      server.use(...handlers([status]))
      const view = renderRoute('/meetings/m1')
      expect((await panel()).textContent.replace(/\s+/g, ' ')).toContain(words)
      await expectNoA11yViolations(view.container)
      view.unmount()
    }
  }, 40_000)

  it('shows what changed in revision 2 once opened, with titles, and the numbers only to a recused officer', async () => {
    const user = userEvent.setup()
    const calls: Calls = { book: 0, compiled: [], as: [], changes: [] }
    const changes: BookChangesResponse = {
      meetingId: 'm1',
      revision: 2,
      newVersionFor: 4,
      unchanged: 11,
      countsOnly: false,
      groups: [
        {
          toBookId: 'b4',
          fromBookId: 'b2',
          readers: 2,
          itemsChanged: 3,
          items: [
            { number: '5', title: 'Term loan, Delta Textiles', flags: ['PAPER_REPLACED'], papersRemoved: 0 },
            { number: '9', title: null, flags: ['ADDED'], papersRemoved: 0 },
            { number: '7', oldNumber: '6', title: null, flags: ['MOVED', 'PAPER_REMOVED'], papersRemoved: 2 },
          ],
          removed: 1,
          details: true,
        },
        { toBookId: 'b5', fromBookId: null, readers: 2, itemsChanged: 0, items: [], removed: 0, details: false },
      ],
    }
    const revision2: BookStatusResponse = { ...made, revision: 2 }
    server.use(...handlers([revision2], { calls, changes }))
    const { container } = renderRoute('/meetings/m1')

    const card = await panel()
    const summary = within(card).getByText('What changed in revision 2')
    // Read only once opened.
    expect(calls.changes).toEqual([])
    await user.click(summary)
    expect(await within(card).findByText('New version for 4 people · 11 unchanged')).toBeInTheDocument()
    expect(calls.changes).toEqual(['2'])
    const groups = within(card)
      .getAllByRole('listitem')
      .map((li) => li.textContent)
    expect(groups).toEqual(
      expect.arrayContaining([
        'Item 5 · Term loan, Delta Textiles: paper replaced',
        'Item 9: new',
        'Item 7: moved from item 6 and 2 papers removed',
        '1 item no longer in the book',
        'The meeting’s date, time, place or mode changed.',
        '2 people: their first copy',
      ]),
    )
    expect(card).toHaveTextContent('2 people: 3 items changed')
    await expectNoA11yViolations(container)
  }, 20_000)

  it('gives a recused officer what changed as numbers only', async () => {
    const user = userEvent.setup()
    const changes: BookChangesResponse = {
      meetingId: 'm1',
      revision: 2,
      newVersionFor: 2,
      unchanged: 13,
      countsOnly: true,
      groups: [
        { toBookId: 'b4', fromBookId: 'b2', readers: 2, itemsChanged: 1, items: null, removed: 0, details: false },
      ],
    }
    server.use(...handlers([{ ...made, revision: 2, mayPreview: false }], { changes }))
    renderRoute('/meetings/m1')
    const card = await panel()
    await user.click(within(card).getByText('What changed in revision 2'))
    expect(await within(card).findByText('New version for 2 people · 13 unchanged')).toBeInTheDocument()
    expect(card).toHaveTextContent(
      'You declared an interest in an item of this meeting, so only the numbers are shown.',
    )
    expect(card).toHaveTextContent('2 people: 1 item changed')
    expect(card).not.toHaveTextContent('Item ')
  }, 20_000)

  it('has no What changed for the first revision', async () => {
    server.use(...handlers([made]))
    renderRoute('/meetings/m1')
    const card = await panel()
    expect(card).toHaveTextContent('15 copies made')
    expect(within(card).queryByText(/What changed/)).toBeNull()
  }, 20_000)
})
