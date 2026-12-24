import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  AttendanceResponse,
  CopyDetailResponse,
  ItemProgressResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
  MyBookResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { followOnItem, followPaused, followResumed, pagesOf } from '@/components/doc-viewer/follow-meeting'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

/**
 * The book follows the meeting (Phase 5 E08 T5, design §7): the follow's rules, then the reader's viewer during a
 * meeting in progress: it opens at the item in progress, goes to each new item and says so without moving focus,
 * pauses on the reader's own moves (a bookmark, a page beyond the item), goes back with "Now Item n", and names an
 * item the reader's book does not carry by its number only. PDF.js is mocked at `getDocument` as in my-book.test.
 */
const API = `${API_ORIGIN}/api/v1`

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: () => ({
    promise: Promise.resolve({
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
          { title: 'Contents', dest: [1, { name: 'Fit' }], items: [] },
          { title: '5. Credit line renewal for Meghna Agro', dest: [11, { name: 'Fit' }], items: [] },
          { title: '6. Restructuring: Jamuna Steel Mills', dest: [33, { name: 'Fit' }], items: [] },
        ]),
      getDestination: () => Promise.resolve(null),
      getPageIndex: () => Promise.resolve(0),
    }),
    destroy: () => Promise.resolve(),
  }),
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
  vi.useRealTimers()
})

const lines = [
  { number: '5', itemId: 'i5', firstPage: 12, pages: 22, kind: 'ITEM' as const },
  { number: '6', itemId: 'i6', firstPage: 34, pages: 10, kind: 'ITEM' as const },
  { number: '7', firstPage: 44, pages: 1, kind: 'PLACEHOLDER' as const },
]

describe('the follow’s rules (E08 T5)', () => {
  it('moves on a new item while following and in the book; a reader’s move pauses; Now resumes', () => {
    const start = { following: true }
    const first = followOnItem(start, { itemId: 'i5', seq: 1 }, true)
    expect(first).toMatchObject({ move: true, changed: true })
    // The same answer again is no move.
    expect(followOnItem(first.state, { itemId: 'i5', seq: 1 }, true)).toMatchObject({ move: false, changed: false })
    // Back to an earlier item is a move (a new seq).
    expect(followOnItem(first.state, { itemId: 'i5', seq: 3 }, true)).toMatchObject({ move: true, changed: true })
    // Not in the book: said, the pages stay.
    expect(followOnItem(first.state, { itemId: 'i7', seq: 2 }, false)).toMatchObject({ move: false, changed: true })
    const paused = followPaused(first.state)
    expect(paused.following).toBe(false)
    expect(followOnItem(paused, { itemId: 'i6', seq: 2 }, true)).toMatchObject({ move: false, changed: true })
    expect(followResumed(paused).following).toBe(true)
  })

  it('reads an item’s pages from the items map, up to the next line', () => {
    expect(pagesOf(lines, 'i5', 50)).toEqual({ first: 12, last: 33 })
    expect(pagesOf(lines, 'i6', 50)).toEqual({ first: 34, last: 43 })
    expect(pagesOf(lines, 'i7', 50)).toBeUndefined()
    expect(pagesOf([{ itemId: 'i9', firstPage: null }], 'i9', 50)).toBeUndefined()
  })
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
  endsAt: '2026-11-18T06:30:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2026-11-18T09:00:00',
  localEndsAt: '2026-11-18T12:30:00',
  mode: 'IN_PERSON',
  location: 'Board room',
  classificationId: 'l1',
  number: 12,
  label: 'MCC 12/2026',
  status: 'IN_PROGRESS',
  relation: 'MEMBER',
  canManage: false,
  guests: [],
  version: 3,
}

const item = (id: string, number: string, extra: Partial<MemberItemResponse> = {}): MemberItemResponse => ({
  id,
  number,
  title: `Item ${number}`,
  kind: 'ITEM',
  access: 'FULL',
  late: 'NONE',
  purpose: 'DECISION',
  changes: [],
  papers: [],
  presenters: [],
  subItems: [],
  ...extra,
})

const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'IN_PROGRESS',
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: 2,
  latestRevision: 2,
  publishedAt: '2026-11-17T10:00:00Z',
  preview: false,
  lastSeenRevision: 2,
  sections: [
    {
      id: 's1',
      title: 'For decision',
      kind: 'STANDARD',
      membersOnly: false,
      items: [item('i5', '5'), item('i6', '6'), item('i7', '7', { access: 'HIDDEN', title: null })],
    },
  ],
}

const copy: CopyDetailResponse = {
  copyId: 'c2',
  revision: 2,
  pages: 50,
  issuedAt: '2026-11-17T10:20:00Z',
  code: '7Q4KM2XR',
  current: true,
  items: lines,
  changes: null,
}

const progress = (itemId: string, seq: number): ItemProgressResponse => ({
  itemId,
  seq,
  startedAt: '2026-11-18T03:57:00Z',
  by: { name: 'Abdul Kader', role: 'CHAIR' },
})

function backend(state: { current: ItemProgressResponse | null }) {
  server.use(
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
    http.get(`${API}/meetings/m1/book/mine`, () =>
      HttpResponse.json<MyBookResponse>({ state: 'READY', copy, versions: [], policy: { members: 'READ_ONLY' } }),
    ),
    http.get(`${API}/meetings/m1/attendance`, () =>
      HttpResponse.json<AttendanceResponse>({
        meetingId: 'm1',
        status: 'IN_PROGRESS',
        canRecord: false,
        canPresent: false,
        presidingRecused: false,
        correcting: false,
        counts: { inPerson: 3, remote: 0, apologies: 0, expected: 2, left: 0, absent: 0, total: 5 },
        itemInProgress: state.current,
      }),
    ),
  )
}

/** What the live hint `meeting.progress` does: the register read again. */
async function chairMoves(router: ReturnType<typeof renderRoute>['router']) {
  await act(async () => {
    await router.options.context.queryClient.refetchQueries({
      predicate: (query) => (query.queryKey[0] as { _id?: string } | undefined)?._id === 'getMeetingAttendance',
    })
  })
}

const viewerOf = () => screen.findByRole('dialog', { name: 'Board book · MCC 12/2026' }, { timeout: 10_000 })

describe('the book follows the meeting (E08 T5)', () => {
  it('opens at the item in progress, follows each move without moving focus, and says it', async () => {
    const state = { current: progress('i5', 1) as ItemProgressResponse | null }
    backend(state)
    const { router, container } = renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf()
    const chip = await within(viewer).findByRole('button', { name: /^Now/ })
    expect(chip).toHaveTextContent('Now Item 5')
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    // Opened while the copy still loads, the focus goes to the pages once they are there (E10 C26); the follow's moves
    // below must leave it there.
    const pages = within(viewer).getByRole('region', { name: 'Pages' })
    await waitFor(() => {
      expect(pages).toHaveFocus()
    })
    await expectNoA11yViolations(container.ownerDocument.body)

    state.current = progress('i6', 2)
    await chairMoves(router)
    expect(await within(viewer).findByText('34 / 50')).toBeInTheDocument()
    expect(chip).toHaveTextContent('Now Item 6')
    expect(screen.getByText('Now: item 6', { selector: '[aria-live="polite"]' })).toBeInTheDocument()
    expect(pages).toHaveFocus()
  }, 20_000)

  it('pauses on a bookmark, and Now goes to the item and follows again', async () => {
    const state = { current: progress('i5', 1) as ItemProgressResponse | null }
    backend(state)
    const user = userEvent.setup()
    const { router } = renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf()
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()

    // The reader's own move: a bookmark.
    const contents = await within(viewer).findByRole('navigation', { name: 'Bookmarks' })
    await user.click(await within(contents).findByRole('button', { name: /Restructuring: Jamuna Steel Mills/ }))
    expect(await within(viewer).findByText('34 / 50')).toBeInTheDocument()
    const chip = within(viewer).getByRole('button', { name: /^Now/ })
    expect(chip).toHaveTextContent('Now Item 5')

    // The chair moves on while paused: said, the pages stay.
    state.current = progress('i6', 2)
    await chairMoves(router)
    await waitFor(() => {
      expect(chip).toHaveTextContent('Now Item 6')
    })
    state.current = progress('i5', 3)
    await chairMoves(router)
    await waitFor(() => {
      expect(chip).toHaveTextContent('Now Item 5')
    })
    expect(within(viewer).getByText('34 / 50')).toBeInTheDocument()

    await user.click(chip)
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    state.current = progress('i6', 4)
    await chairMoves(router)
    expect(await within(viewer).findByText('34 / 50')).toBeInTheDocument()
  }, 20_000)

  it('on a phone, the item being discussed under the title, with its name; it goes there and follows again', async () => {
    media.phone = true
    const state = { current: progress('i5', 1) as ItemProgressResponse | null }
    backend(state)
    const user = userEvent.setup()
    const { container } = renderRoute('/meetings/m1?copy=mine&page=2')
    const viewer = await viewerOf()
    const now = await within(viewer).findByRole('button', { name: 'Now Item 5: Credit line renewal for Meghna Agro' })
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(now)
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
  }, 20_000)

  it('names an item not in the reader’s book by its number only, and the pages stay', async () => {
    const state = { current: progress('i5', 1) as ItemProgressResponse | null }
    backend(state)
    const { router, container } = renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf()
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    state.current = progress('i7', 2)
    await chairMoves(router)
    const chip = await within(viewer).findByRole('group', { name: 'The meeting now' })
    await waitFor(() => {
      expect(chip).toHaveTextContent('Now Item 7 not in your book')
    })
    expect(within(viewer).getByText('12 / 50')).toBeInTheDocument()
    await expectNoA11yViolations(container.ownerDocument.body)
  }, 20_000)

  it('opened at a place of the reader’s own, starts paused; no Now button outside a meeting in progress', async () => {
    const state = { current: progress('i6', 1) as ItemProgressResponse | null }
    backend(state)
    renderRoute('/meetings/m1?copy=mine&item=i5')
    const viewer = await viewerOf()
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    const chip = await within(viewer).findByRole('button', { name: /^Now/ })
    expect(chip).toHaveTextContent('Now Item 6')
  }, 20_000)

  it('opened before the meeting started, starts paused: the start does not move the pages (review N4)', async () => {
    const state = { current: null as ItemProgressResponse | null }
    let status: MeetingResponse['status'] = 'SCHEDULED'
    backend(state)
    server.use(http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>({ ...meeting, status })))
    const { router } = renderRoute('/meetings/m1?copy=mine')
    const viewer = await viewerOf()
    expect(await within(viewer).findByText('1 / 50')).toBeInTheDocument()
    expect(within(viewer).queryByRole('button', { name: /^Now/ })).toBeNull()

    status = 'IN_PROGRESS'
    state.current = progress('i6', 1)
    await act(async () => {
      await router.options.context.queryClient.refetchQueries({
        predicate: (query) => (query.queryKey[0] as { _id?: string } | undefined)?._id === 'getMeeting',
      })
    })
    const chip = await within(viewer).findByRole('button', { name: /^Now/ }, { timeout: 10_000 })
    expect(chip).toHaveTextContent('Now Item 6')
    expect(within(viewer).getByText('1 / 50')).toBeInTheDocument()
  }, 20_000)
})
