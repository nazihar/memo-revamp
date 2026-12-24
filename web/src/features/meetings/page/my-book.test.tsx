import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  AnnotationListResponse,
  CopyDetailResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MyBookResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { clearSessionEnded, signalSessionEnded } from '@/components/shell/signed-out'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { placeOf, policyOf, served } from './my-book'
import { meetingSearch } from './search'

/**
 * The reader's board book (Phase 5 E03 T5, boards B1, B2 and B5, test plan): the "Your board book" card in each state,
 * the address, and the book viewer on the reader's own copy: opening at an item, the panels, the versions, the newer
 * version's bar, the idle close (nothing of the book left in the page), no longer available, and the end of the
 * session. PDF.js is mocked at `getDocument` (it does not run in jsdom); its outline is the book's.
 */
const API = `${API_ORIGIN}/api/v1`

const pdf = vi.hoisted(() => ({
  urls: [] as string[],
  destroyed: 0,
  destroying: 0,
  failPage: undefined as number | undefined,
}))
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: ({ url }: { url: string }) => {
    // As PDF.js does on a shared worker port while an earlier document is still being destroyed.
    if (pdf.destroying > 0) throw new Error('PDFWorker.create - the worker is being destroyed.')
    pdf.urls.push(url)
    return {
      promise: Promise.resolve({
        numPages: 50,
        getPage: (n: number) =>
          pdf.failPage === n
            ? Promise.reject(Object.assign(new Error('Unexpected server response (404)'), { status: 404 }))
            : Promise.resolve({
                getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
                render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
                streamTextContent: () => ({}),
                cleanup: () => undefined,
              }),
        getOutline: () =>
          Promise.resolve([
            { title: 'Cover', dest: [0, { name: 'Fit' }], items: [] },
            { title: 'Contents', dest: [1, { name: 'Fit' }], items: [] },
            {
              title: 'Credit proposals',
              dest: [11, { name: 'Fit' }],
              items: [
                { title: '5. Credit line renewal for Meghna Agro', dest: [11, { name: 'Fit' }], items: [] },
                { title: '6. Any other business', dest: [1, { name: 'Fit' }], items: [] },
              ],
            },
          ]),
        getDestination: () => Promise.resolve(null),
        getPageIndex: () => Promise.resolve(0),
      }),
      destroy: async () => {
        pdf.destroying += 1
        await Promise.resolve()
        await Promise.resolve()
        pdf.destroying -= 1
        pdf.destroyed += 1
      },
    }
  },
  TextLayer: class {
    constructor({ container }: { container: HTMLElement }) {
      container.append(Object.assign(document.createElement('span'), { textContent: 'CREDIT MEMO' }))
    }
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
  pdf.destroyed = 0
  pdf.destroying = 0
  pdf.failPage = undefined
  clearSessionEnded()
  vi.useRealTimers()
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

/** Farhana Rahman's copy of revision 2 (the boards' sample): item 5 new, item 6 moved, item 9 without papers. */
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
    { number: '9', itemId: 'i9', firstPage: null, pages: 0, kind: 'ITEM' },
  ],
  changes: {
    fromRevision: 1,
    items: [
      { number: '5', itemId: 'i5', title: 'Credit line renewal for Meghna Agro', flags: ['ADDED'], firstPage: 12 },
      {
        number: '6',
        itemId: 'i6',
        title: 'Restructuring: Jamuna Steel Mills',
        flags: ['MOVED'],
        oldNumber: '5',
        firstPage: 34,
      },
    ],
    removed: 0,
    details: false,
  },
}

const copy1: CopyDetailResponse = {
  copyId: 'c1',
  revision: 1,
  pages: 28,
  issuedAt: '2026-11-11T09:05:00Z',
  code: 'K8R3WP2N',
  current: false,
  items: [],
  changes: null,
}

const ready: MyBookResponse = {
  state: 'READY',
  copy: copy2,
  versions: [{ copyId: 'c1', revision: 1, issuedAt: '2026-11-11T09:05:00Z' }],
  policy: { members: 'PRINT', idleMinutes: 15 },
}

function handlers(answers: (MyBookResponse | number)[], calls = { mine: 0 }) {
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
    http.get(`${API}/meetings/m1/book/mine`, () => {
      calls.mine += 1
      const answer = answers[Math.min(calls.mine - 1, answers.length - 1)] ?? ready
      return typeof answer === 'number'
        ? HttpResponse.json(
            { status: answer, title: 'Refused', type: answer === 401 ? 'urn:memo:problem:session-ended' : undefined },
            { status: answer },
          )
        : HttpResponse.json<MyBookResponse>(answer)
    }),
    http.get(`${API}/meetings/m1/book/annotations`, () =>
      HttpResponse.json<AnnotationListResponse>({ mine: [], shared: [], elsewhere: [] }),
    ),
    http.get(`${API}/meetings/m1/book/copies/c1`, () => HttpResponse.json<CopyDetailResponse>(copy1)),
    http.get(`${API}/meetings/m1/book/copies/:copyId`, () =>
      HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 }),
    ),
  ]
}

const card = () => screen.findByRole('region', { name: 'Your board book' }, { timeout: 10_000 })
/** The viewer once it shows the copy of [revision]: its versions menu names it (on a phone the versions are in More). */
const viewerOf = async (revision?: number) => {
  const viewer = await screen.findByRole('dialog', { name: 'Board book · MCC 12/2026' }, { timeout: 10_000 })
  if (revision)
    await within(viewer).findByRole('button', { name: (name) => name.startsWith(`Revision ${String(revision)},`) })
  return viewer
}
/** Asks `mine` again now, as the viewer's 60 s ask does. */
async function askAgain(router: ReturnType<typeof renderRoute>['router']) {
  await act(async () => {
    await router.options.context.queryClient.refetchQueries({
      predicate: (query) => (query.queryKey[0] as { _id?: string } | undefined)?._id === 'getMyBook',
    })
  })
}

describe('the reader’s board book: the address and the rules (Phase 5 E03 T5)', () => {
  it('reads ?copy=mine or a copy’s id with the item, or else the page, and the panel', () => {
    expect(meetingSearch({ copy: 'mine', item: 'i5', page: '3', panel: 'changes' })).toEqual({
      copy: 'mine',
      item: 'i5',
      panel: 'changes',
    })
    expect(meetingSearch({ copy: 'c1', page: '14' })).toEqual({ copy: 'c1', page: 14 })
    expect(meetingSearch({ copy: 'mine', page: '0', item: '../x', panel: 'shared' })).toEqual({ copy: 'mine' })
    expect(meetingSearch({ copy: 'mine', panel: 'notes' })).toEqual({ copy: 'mine', panel: 'notes' })
    // The place and the panel belong to the book only.
    expect(meetingSearch({ item: 'i5', page: '2', panel: 'info' })).toEqual({})
  })

  it('opens an item at its first page, an item without papers at the contents, a page within the book', () => {
    expect(placeOf(copy2, { item: 'i5' })).toEqual({ page: 12 })
    expect(placeOf(copy2, { item: 'i9' })).toEqual({ page: 2, noPapers: '9' })
    expect(placeOf(copy2, { item: 'other' })).toEqual({ page: 1 })
    expect(placeOf(copy2, { page: 400 })).toEqual({ page: 50 })
    expect(placeOf(copy2, {})).toEqual({ page: 1 })
  })

  it('keeps the idle limit within 5 to 60 minutes, 15 and PRINT by default; serves the current and listed copies', () => {
    expect(policyOf(undefined)).toEqual({ members: 'PRINT', idleMinutes: 15 })
    expect(policyOf({ policy: { members: 'READ_ONLY', idleMinutes: 2 } })).toEqual({
      members: 'READ_ONLY',
      idleMinutes: 5,
    })
    expect(policyOf({ policy: { idleMinutes: 90 } }).idleMinutes).toBe(60)
    expect(served(ready, 'c2')).toBe(true)
    expect(served(ready, 'c1')).toBe(true)
    expect(served({ state: 'PREPARING', versions: [] }, 'c2')).toBe(false)
  })
})

describe('the "Your board book" card (board B1)', () => {
  it('shows nothing for NONE, "being prepared" for PREPARING', async () => {
    const calls = { mine: 0 }
    server.use(...handlers([{ state: 'NONE', versions: [], policy: { members: 'PRINT', idleMinutes: 15 } }], calls))
    const first = renderRoute('/meetings/m1')
    expect(await screen.findByRole('region', { name: 'Agenda' }, { timeout: 10_000 })).toBeInTheDocument()
    await waitFor(() => {
      expect(calls.mine).toBeGreaterThan(0)
    })
    expect(screen.queryByRole('region', { name: 'Your board book' })).toBeNull()
    first.unmount()

    server.use(...handlers([{ state: 'PREPARING', versions: [], policy: { members: 'PRINT', idleMinutes: 15 } }]))
    renderRoute('/meetings/m1')
    expect(await card()).toHaveTextContent('Your book is being prepared. We will tell you when it is ready.')
    expect(within(await card()).queryByRole('button', { name: 'Open the book' })).toBeNull()
  }, 20_000)

  it('shows the copy, what changed, the policy and the earlier versions, and opens the book', async () => {
    const user = userEvent.setup()
    server.use(...handlers([ready]))
    const { container, router } = renderRoute('/meetings/m1')
    const region = await card()
    expect(region).toHaveTextContent(/^Your board bookRevision 2 · 50 pages · issued 17 Nov 2026/)
    expect(region).toHaveTextContent('Changed since your previous version: items 5 and 6.')
    expect(region).toHaveTextContent('Your name is on every page. Printing is recorded.')
    await user.click(within(region).getByText('Earlier versions (1)'))
    expect(region).toHaveTextContent(/Revision 1 · issued 11 Nov 2026/)
    expect(region).toHaveTextContent('Earlier versions can be read and searched, not printed or downloaded.')
    await expectNoA11yViolations(container.ownerDocument.body)

    const open = within(region).getByRole('button', { name: 'Open the book' })
    await user.click(open)
    const viewer = await viewerOf(2)
    expect(router.state.location.search).toMatchObject({ copy: 'mine' })
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    expect(pdf.urls).toEqual(['/api/v1/meetings/m1/book/copies/c2/content'])
    await user.click(within(viewer).getByRole('button', { name: 'Back to the meeting' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Board book/ })).toBeNull()
    })
    expect(router.state.location.search).not.toHaveProperty('copy')
  }, 20_000)

  it('"See what changed" opens the book with What changed; an earlier version opens with its notice', async () => {
    const user = userEvent.setup()
    server.use(...handlers([ready]))
    const { router } = renderRoute('/meetings/m1')
    await user.click(within(await card()).getByRole('button', { name: 'See what changed' }))
    let viewer = await viewerOf(2)
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    const changes = await within(viewer).findByRole('region', { name: 'What changed in revision 2' })
    expect(changes).toHaveTextContent('Since your previous version, revision 1.')
    const moved = within(changes).getByRole('button', {
      name: /Item 6 · Restructuring: Jamuna Steel Mills: moved from item 5/,
    })
    expect(moved).toHaveTextContent('Page 34')
    await user.click(moved)
    expect(await within(viewer).findByText('34 / 50')).toBeInTheDocument()
    expect(within(viewer).getByRole('region', { name: 'Pages' })).toHaveFocus()

    // The versions menu: revision 1, an earlier version, read only.
    await user.click(within(viewer).getByRole('button', { name: /Revision 2, current/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /Revision 1/ }))
    viewer = await viewerOf(1)
    expect(router.state.location.search).toMatchObject({ copy: 'c1' })
    expect(
      await within(viewer).findByText('This is revision 1. Your current version is revision 2.'),
    ).toBeInTheDocument()
    expect(viewer).toHaveTextContent('Earlier versions cannot be printed or downloaded.')
    await waitFor(() => {
      expect(pdf.urls).toContain('/api/v1/meetings/m1/book/copies/c1/content')
    })
    await user.click(within(viewer).getByRole('button', { name: 'Open it' }))
    await viewerOf(2)
    expect(router.state.location.search).toMatchObject({ copy: 'mine' })
  }, 20_000)
})

describe('the book viewer on the reader’s copy (boards B2 and B5)', () => {
  it('opens at an item from the address, with the bookmarks’ pages and About this copy', async () => {
    const user = userEvent.setup()
    server.use(...handlers([ready]))
    const { container } = renderRoute('/meetings/m1?copy=mine&item=i5')
    const viewer = await viewerOf(2)
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    // Bookmarks beside the pages on desktop: an item's first page, or "No papers".
    const bookmarks = await within(viewer).findByRole('navigation', { name: 'Bookmarks' })
    await waitFor(() => {
      expect(within(bookmarks).getByRole('button', { name: /5\. Credit line renewal/ })).toHaveTextContent(/12$/)
    })
    await user.click(within(viewer).getByRole('button', { name: 'About this copy' }))
    const about = within(viewer).getByRole('region', { name: 'About this copy' })
    expect(about).toHaveTextContent('Revision 2 (current)')
    expect(about).toHaveTextContent('7Q4KM2XR')
    expect(about).toHaveTextContent('No setting can stop screenshots or photos.')
    expect(about).toHaveTextContent('The book closes after 15 minutes without use.')
    await expectNoA11yViolations(container.ownerDocument.body)

    // Escape closes the panel first, then the viewer.
    await user.keyboard('{Escape}')
    expect(within(viewer).queryByRole('region', { name: 'About this copy' })).toBeNull()
    expect(screen.getByRole('dialog', { name: /Board book/ })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Board book/ })).toBeNull()
    })
  }, 20_000)

  it('says when an item has no papers in the book, and opens at the contents', async () => {
    server.use(...handlers([ready]))
    renderRoute('/meetings/m1?copy=mine&item=i9')
    const viewer = await viewerOf(2)
    expect(await within(viewer).findByText('2 / 50')).toBeInTheDocument()
    expect(within(viewer).getByText('Item 9 has no papers in your book.')).toBeInTheDocument()
  }, 20_000)

  it('offers a newer copy in a bar and keeps the pages until the reader opens it', async () => {
    const user = userEvent.setup()
    const copy3: CopyDetailResponse = { ...copy2, copyId: 'c3', revision: 3, pages: 52 }
    server.use(
      ...handlers([
        ready,
        { ...ready, copy: copy3, versions: [{ copyId: 'c2', revision: 2 }, ...(ready.versions ?? [])] },
      ]),
    )
    const { router } = renderRoute('/meetings/m1?copy=mine')
    let viewer = await viewerOf(2)
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    await askAgain(router)
    expect(await within(viewer).findByText('A new version of your book is ready (revision 3).')).toBeInTheDocument()
    // Not swapped in.
    expect(within(viewer).getByText('1 / 50')).toBeInTheDocument()
    expect(pdf.urls).toEqual(['/api/v1/meetings/m1/book/copies/c2/content'])
    await user.click(within(viewer).getByRole('button', { name: 'Open it' }))
    viewer = await viewerOf(3)
    await waitFor(() => {
      expect(pdf.urls).toEqual([
        '/api/v1/meetings/m1/book/copies/c2/content',
        '/api/v1/meetings/m1/book/copies/c3/content',
      ])
    })
    expect(within(viewer).queryByText(/A new version/)).toBeNull()
  }, 20_000)

  it('closes the book after 15 minutes without input, leaving no canvas or text, and opens it again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
    const calls = { mine: 0 }
    server.use(...handlers([ready], calls))
    renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf(2)
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    await waitFor(() => {
      expect(viewer.querySelectorAll('canvas').length).toBeGreaterThan(0)
    })
    expect(viewer.querySelector('.doc-viewer-text')?.textContent).toContain('CREDIT MEMO')

    // Input keeps it open.
    act(() => {
      vi.advanceTimersByTime(14 * 60_000)
    })
    await user.keyboard('{PageDown}')
    act(() => {
      vi.advanceTimersByTime(14 * 60_000)
    })
    expect(viewer.querySelectorAll('canvas').length).toBeGreaterThan(0)

    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(await within(viewer).findByText('The book was closed after 15 minutes without use.')).toBeInTheDocument()
    expect(viewer.querySelector('canvas')).toBeNull()
    expect(viewer.querySelector('.doc-viewer-text')).toBeNull()
    expect(viewer).not.toHaveTextContent('CREDIT MEMO')
    expect(pdf.destroyed).toBeGreaterThan(0)
    // Closed, it stops asking (an unattended screen must not keep the session alive).
    const asked = calls.mine
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(calls.mine).toBe(asked)

    await user.click(within(viewer).getByRole('button', { name: 'Open it again' }))
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    expect(pdf.urls).toHaveLength(2)
  }, 30_000)

  it('says the book is no longer available when a page is refused and `mine` no longer serves the copy', async () => {
    pdf.failPage = 3
    server.use(...handlers([ready, { state: 'PREPARING', versions: [], policy: ready.policy }]))
    renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf(2)
    expect(
      await within(viewer).findByText('This book is no longer available to you. An item in it may have changed.'),
    ).toBeInTheDocument()
    expect(viewer.querySelector('canvas')).toBeNull()
    // The way out is in the bar and under the words.
    expect(within(viewer).getAllByRole('button', { name: 'Back to the meeting' })).toHaveLength(2)
  }, 20_000)

  it('stops asking once the book is no longer available (an unattended screen does not keep the session alive)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const calls = { mine: 0 }
    server.use(...handlers([{ state: 'NONE', versions: [], policy: ready.policy }], calls))
    renderRoute('/meetings/m1?copy=mine')
    const viewer = await screen.findByRole('dialog', { name: /^Board book/ }, { timeout: 10_000 })
    expect(
      await within(viewer).findByText('This book is no longer available to you. An item in it may have changed.'),
    ).toBeInTheDocument()
    // The page's own first reads settle (the card asks once as it mounts); then nothing more is asked.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })
    const asked = calls.mine
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000)
      })
    }
    expect(calls.mine).toBe(asked)
  }, 30_000)

  it('clears the book when the session ends', async () => {
    server.use(...handlers([ready]))
    renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf(2)
    await waitFor(() => {
      expect(viewer.querySelectorAll('canvas').length).toBeGreaterThan(0)
    })
    act(() => {
      signalSessionEnded('/meetings/m1')
    })
    expect(await within(viewer).findByText('The book was closed because you were signed out.')).toBeInTheDocument()
    expect(viewer.querySelector('canvas')).toBeNull()
    expect(await screen.findByRole('alertdialog', { name: 'You were signed out' })).toBeInTheDocument()
  }, 20_000)

  it('on a phone: the bar at the bottom, its sheets, and the versions under More', async () => {
    media.phone = true
    const user = userEvent.setup()
    server.use(...handlers([ready]))
    const { container } = renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf()
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    expect(within(viewer).queryByRole('navigation', { name: 'Bookmarks' })).toBeNull()
    const bar = within(viewer).getByRole('toolbar', { name: 'Reading and marking' })
    await within(bar).findByRole('button', { name: 'Mark up' }, { timeout: 10_000 })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Bookmarks', 'Search', 'Mark up', 'Notes', 'More'])
    await expectNoA11yViolations(container.ownerDocument.body)

    // More: what changed, whose items move the pages and close the sheet.
    await user.click(within(bar).getByRole('button', { name: 'More' }))
    const more = await within(viewer).findByRole('region', { name: 'More' })
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(more).getByRole('button', { name: 'What changed' }))
    const sheet = await within(viewer).findByRole('region', { name: 'What changed in revision 2' })
    await user.click(within(sheet).getByRole('button', { name: /Item 5 · Credit line renewal/ }))
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    expect(within(viewer).queryByRole('region', { name: 'What changed in revision 2' })).toBeNull()

    // Mark up: a tool chosen puts its instruction and Done in the place of the bar; Done brings the bar back.
    await user.click(within(bar).getByRole('button', { name: 'Mark up' }))
    const markUp = await within(viewer).findByRole('region', { name: 'Mark up' })
    expect(markUp).toHaveTextContent('Only you see your marks unless you share one.')
    await user.click(within(markUp).getByRole('button', { name: /^Highlight/ }))
    expect(await within(viewer).findByText('Press and hold, then select words.')).toBeInTheDocument()
    expect(within(viewer).queryByRole('toolbar', { name: 'Reading and marking' })).toBeNull()
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(viewer).getByRole('button', { name: 'Done' }))
    const again = await within(viewer).findByRole('toolbar', { name: 'Reading and marking' })

    // The versions, from More: the earlier one opens with its notice, and offers no marking.
    await user.click(within(again).getByRole('button', { name: 'More' }))
    await user.click(await within(viewer).findByRole('button', { name: /^Versions/ }))
    await user.click(await within(viewer).findByRole('button', { name: /^Revision 1/ }))
    expect(
      await within(viewer).findByText('This is revision 1. Your current version is revision 2.'),
    ).toBeInTheDocument()
    expect(within(viewer).queryByRole('button', { name: 'Mark up' })).toBeNull()
  }, 30_000)

  it('on a tablet held upright: the same buttons as icons, and a panel closes once something is chosen', async () => {
    media.tablet = true
    const user = userEvent.setup()
    server.use(...handlers([ready]))
    const { container } = renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf()
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    // Nothing covers the pages at first; every button keeps its name without its words.
    expect(within(viewer).queryByRole('navigation', { name: 'Bookmarks' })).toBeNull()
    const button = within(viewer).getByRole('button', { name: 'Bookmarks' })
    expect(button).toHaveTextContent('')
    await user.click(button)
    const bookmarks = await within(viewer).findByRole('navigation', { name: 'Bookmarks' })
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(await within(bookmarks).findByRole('button', { name: /Credit line renewal/ }))
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    expect(within(viewer).queryByRole('navigation', { name: 'Bookmarks' })).toBeNull()
  }, 30_000)
})
