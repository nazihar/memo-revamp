import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AnnotatedCopyResponse,
  AnnotationListResponse,
  BookPrintRequest,
  CopyDetailResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MyBookResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/**
 * Print and download with my notes (Phase 5 E04 T6, board A6): "Include my notes" in Print (off each time), recorded
 * with the print as `withNotes`, the pages printed with "My notes" last and nothing left afterwards; Download with my
 * notes as a menu beside Download, its dialog, the hourly limit, the band while the file is prepared, Download once it is
 * ready, and the states a file prepared earlier is in when the book opens. PDF.js is mocked as in the other viewer tests.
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
          {
            title: 'Credit proposals',
            dest: [11, { name: 'Fit' }],
            items: [{ title: '5. Credit line renewal for Meghna Agro', dest: [11, { name: 'Fit' }], items: [] }],
          },
        ]),
      getDestination: () => Promise.resolve(null),
      getPageIndex: () => Promise.resolve(0),
    }),
    destroy: () => Promise.resolve(),
  }),
  TextLayer: class {
    constructor({ container }: { container: HTMLElement }) {
      container.append(
        Object.assign(document.createElement('span'), { textContent: 'Credit line renewal for Meghna Agro' }),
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

/** The CSS Custom Highlight API (Search marks its words with it), which jsdom lacks. */
const globals = globalThis as unknown as Record<string, unknown>
const had = { Highlight: globals.Highlight, CSS: globals.CSS }
const spies: { mockRestore: () => void }[] = []
beforeEach(() => {
  globals.Highlight = class {
    ranges: Range[]
    constructor(...ranges: Range[]) {
      this.ranges = ranges
    }
  }
  globals.CSS = { highlights: { set: () => undefined, delete: () => undefined }, escape: (s: string) => s }
  // jsdom lays nothing out: a page is 595 × 842 at the top left, and a range of words one line within it.
  spies.push(
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-page') ? new DOMRect(0, 0, 595, 842) : new DOMRect(0, 0, 0, 0)
    }),
  )
  // Nor does it capture pointers.
  Element.prototype.setPointerCapture = () => undefined
  Element.prototype.releasePointerCapture = () => undefined
  Range.prototype.getClientRects = function () {
    return [new DOMRect(59.5, 84.2, 238, 16.84)] as unknown as DOMRectList
  }
})
afterEach(() => {
  globals.Highlight = had.Highlight
  globals.CSS = had.CSS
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

const copy2: CopyDetailResponse = {
  copyId: 'c2',
  revision: 2,
  pages: 50,
  issuedAt: '2026-11-17T10:20:00Z',
  code: '7Q4KM2XR',
  current: true,
  items: [{ number: '5', itemId: 'i5', firstPage: 12, pages: 19, kind: 'ITEM' }],
  changes: null,
}
const copy1: CopyDetailResponse = { ...copy2, copyId: 'c1', revision: 1, pages: 28, current: false, items: [] }

const mineWith = (members: 'PRINT' | 'PRINT_AND_DOWNLOAD'): MyBookResponse => ({
  state: 'READY',
  copy: copy2,
  versions: [{ copyId: 'c1', revision: 1, issuedAt: '2026-11-11T09:05:00Z' }],
  policy: { members, idleMinutes: 15 },
})

/** A highlight with a note and a note on page 12 (item 5's first page), and one far outside the item. */
const MARKS: AnnotationListResponse = {
  mine: [
    {
      id: '0190a000-0000-7000-8000-000000000001',
      type: 'HIGHLIGHT',
      page: 12,
      colour: 'YELLOW',
      body: { rects: [[1000, 1000, 4000, 200]], quote: 'Credit line renewal', text: 'Check the cover.' },
    },
    {
      id: '0190a000-0000-7000-8000-000000000002',
      type: 'NOTE',
      page: 12,
      colour: 'GREEN',
      body: { point: [5000, 3000], text: 'Ask about the collateral.' },
    },
    {
      id: '0190a000-0000-7000-8000-000000000003',
      type: 'NOTE',
      page: 40,
      colour: 'GREEN',
      body: { point: [5000, 3000], text: 'Not in this item.' },
    },
  ],
  shared: [],
  elsewhere: [],
}

interface Calls {
  prints: BookPrintRequest[]
  prepares: number
  /** The prepared file's state, as the status read answers it. */
  status: AnnotatedCopyResponse
  /** The next start's answer: 202, or a refusal. */
  start?: () => Response
}

function handlers(book: MyBookResponse, calls: Calls) {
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
    http.get(`${API}/meetings/m1/book/mine`, () => HttpResponse.json<MyBookResponse>(book)),
    http.get(`${API}/meetings/m1/book/copies/c1`, () => HttpResponse.json<CopyDetailResponse>(copy1)),
    http.get(`${API}/meetings/m1/book/annotations`, () => HttpResponse.json<AnnotationListResponse>(MARKS)),
    http.post(`${API}/meetings/m1/book/copies/c2/prints`, async ({ request }) => {
      calls.prints.push((await request.json()) as BookPrintRequest)
      return HttpResponse.json({ printId: 'p1', from: 12, to: 30 }, { status: 201 })
    }),
    http.get(`${API}/meetings/m1/book/copies/c2/annotated/status`, () =>
      HttpResponse.json<AnnotatedCopyResponse>(calls.status),
    ),
    http.post(`${API}/meetings/m1/book/copies/c2/annotated`, () => {
      calls.prepares += 1
      const refusal = calls.start?.()
      if (refusal) return refusal
      calls.status = { state: 'PREPARING' }
      return HttpResponse.json<AnnotatedCopyResponse>(calls.status, { status: 202 })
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

async function openAt(where: string) {
  const user = userEvent.setup()
  const rendered = renderRoute(`/meetings/m1?copy=mine${where}`)
  const viewer = await viewerOf(2)
  await within(viewer).findByRole('group', { name: 'Mark the page' }, { timeout: 10_000 })
  return { user, viewer, ...rendered }
}

const spies2: { mockRestore: () => void }[] = []
const realPrint = window.print.bind(window)
beforeEach(() => {
  spies2.push(vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA'))
  // No canvas in jsdom to draw the marks on: the pages print as drawn (the composition has its own test).
  spies2.push(vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null))
})
afterEach(() => {
  window.print = realPrint
  for (const spy of spies2.splice(0)) spy.mockRestore()
})

describe('print with my notes (board A6)', () => {
  it('is off each time; with it, the print is recorded withNotes and “My notes” is the last page', async () => {
    const calls: Calls = { prints: [], prepares: 0, status: { state: 'NONE' } }
    server.use(...handlers(mineWith('PRINT'), calls))
    let atPrint: { pages: number; notes: string[] } | undefined
    const print = vi.fn(() => {
      const out = document.querySelector('.book-print-pages')
      atPrint = {
        pages: out?.querySelectorAll('img[src^="data:image/jpeg"]').length ?? 0,
        notes: [
          ...(out?.querySelectorAll('.book-print-notes h1, .book-print-notes p, .book-print-notes li') ?? []),
        ].map((e) => e.textContent),
      }
      window.dispatchEvent(new Event('afterprint'))
    })
    window.print = print
    const { user, viewer, container } = await openAt('&item=i5')
    expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
    await user.click(within(viewer).getByRole('button', { name: 'Print' }))
    const dialog = await screen.findByRole('dialog', { name: 'Print from your book' })
    const include = within(dialog).getByRole('checkbox', { name: /^Include my notes/ })
    expect(include).not.toBeChecked()
    expect(dialog).toHaveTextContent('Notes shared with you are not printed.')
    expect(dialog).toHaveTextContent(
      'Your name is printed on every page. Printing is recorded, and so is whether your notes were included.',
    )
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(include)
    await user.click(within(dialog).getByRole('button', { name: 'Print' }))
    await waitFor(() => {
      expect(print).toHaveBeenCalledTimes(1)
    })
    expect(calls.prints).toEqual([{ from: 12, to: 30, withNotes: true }])
    expect(atPrint).toEqual({
      pages: 19,
      notes: [
        'Board book · MCC 12/2026 · revision 2',
        'My notes',
        '1 · page 12 · “Credit line renewal”: Check the cover.',
        '2 · page 12 · Ask about the collateral.',
      ],
    })
    expect(document.querySelector('.book-print-pages')?.childElementCount).toBe(0)

    // The next print starts without them again.
    await user.click(within(viewer).getByRole('button', { name: 'Print' }))
    const next = await screen.findByRole('dialog', { name: 'Print from your book' })
    expect(within(next).getByRole('checkbox', { name: /^Include my notes/ })).not.toBeChecked()
    await user.click(within(next).getByRole('button', { name: 'Print' }))
    await waitFor(() => {
      expect(print).toHaveBeenCalledTimes(2)
    })
    expect(calls.prints[1]).toEqual({ from: 12, to: 30 })
  }, 30_000)
})

describe('download with my notes (board A6)', () => {
  it('prepares the file in the background, says when it is ready, and downloads it once', async () => {
    let refuse = true
    const calls: Calls = {
      prints: [],
      prepares: 0,
      status: { state: 'NONE' },
      start: () =>
        refuse
          ? HttpResponse.json(
              { status: 429, title: 'Too Many Requests' },
              { status: 429, headers: { 'Retry-After': '60' } },
            )
          : (undefined as unknown as Response),
    }
    server.use(...handlers(mineWith('PRINT_AND_DOWNLOAD'), calls))
    const clicked: { href: string; download: string }[] = []
    spies2.push(
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ href: this.getAttribute('href') ?? '', download: this.download })
      }),
    )
    const { user, viewer, container } = await openAt('&page=12')
    await user.click(within(viewer).getByRole('button', { name: 'Download' }))
    const menu = await screen.findByRole('menu', { name: 'Download' })
    expect(
      within(menu).getByRole('menuitem', { name: /Your copy as issued, with your name on every page\./ }),
    ).toBeVisible()
    await user.click(within(menu).getByRole('menuitem', { name: /^Download with my notes/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Download with my notes' })
    expect(dialog).toHaveTextContent(
      'We prepare your copy of revision 2 with your 3 notes in it, as comments that PDF readers show.',
    )
    expect(dialog).toHaveTextContent('The prepared file is deleted once you download it, or after an hour.')
    expect(dialog).toHaveTextContent('Only your own notes are included, not notes shared with you.')
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(dialog).getByRole('button', { name: 'Prepare the file' }))
    expect(
      await within(dialog).findByText('You have prepared 10 files in the last hour. Try again later.'),
    ).toBeInTheDocument()

    refuse = false
    await user.click(within(dialog).getByRole('button', { name: 'Prepare the file' }))
    expect(await screen.findByText('Preparing your copy with notes. You can keep reading.')).toBeInTheDocument()
    expect(calls.prepares).toBe(2)
    const preparing = await within(viewer).findByText('Preparing your copy with notes…')
    expect(preparing.closest('[role="status"]')).toHaveTextContent('You can keep reading.')

    // The job finishes; the next read says so.
    calls.status = {
      state: 'READY',
      notes: 3,
      name: 'board-book-revision-2-notes.pdf',
      expiresAt: '2026-11-18T10:20:00Z',
    }
    const ready = await within(viewer).findByText('Your copy with notes is ready.', {}, { timeout: 8_000 })
    const band = ready.closest<HTMLElement>('[role="status"]')!
    expect(band).toHaveTextContent(
      /board-book-revision-2-notes\.pdf is deleted once you download it, or at \d{1,2}:\d\d( [AP]M)?\./,
    )
    await expectNoA11yViolations(container.ownerDocument.body)
    // The status still says READY until the download's claim lands: the band must not come back from it.
    await user.click(within(band).getByRole('button', { name: 'Download' }))
    expect(clicked).toEqual([
      { href: '/api/v1/meetings/m1/book/copies/c2/annotated', download: 'board-book-revision-2-notes.pdf' },
    ])
    expect(
      await screen.findByText(
        'Downloading board-book-revision-2-notes.pdf. The download is recorded. The prepared file is now deleted.',
      ),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(within(viewer).queryByText('Your copy with notes is ready.')).toBeNull()
    })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(within(viewer).queryByText('Your copy with notes is ready.')).toBeNull()
  }, 30_000)

  it('a file failed while followed offers Try again; one failed before the book opened is not brought up', async () => {
    const calls: Calls = { prints: [], prepares: 0, status: { state: 'FAILED' } }
    server.use(...handlers(mineWith('PRINT_AND_DOWNLOAD'), calls))
    const { user, viewer } = await openAt('&page=12')
    await within(viewer).findByRole('button', { name: 'Download' })
    expect(within(viewer).queryByText('Your copy with notes could not be prepared.')).toBeNull()

    await user.click(within(viewer).getByRole('button', { name: 'Download' }))
    await user.click(await screen.findByRole('menuitem', { name: /^Download with my notes/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Download with my notes' })
    await user.click(within(dialog).getByRole('button', { name: 'Prepare the file' }))
    await within(viewer).findByText('Preparing your copy with notes…')
    calls.status = { state: 'FAILED' }
    const failed = await within(viewer).findByText(
      'Your copy with notes could not be prepared.',
      {},
      { timeout: 8_000 },
    )
    const band = failed.closest<HTMLElement>('[role="status"]')!
    expect(band).toHaveTextContent('Nothing was downloaded.')
    await user.click(within(band).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('dialog', { name: 'Download with my notes' })).toBeInTheDocument()
    await user.click(
      within(screen.getByRole('dialog', { name: 'Download with my notes' })).getByRole('button', { name: 'Cancel' }),
    )
    await user.click(within(band).getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => {
      expect(within(viewer).queryByText('Your copy with notes could not be prepared.')).toBeNull()
    })
  }, 30_000)

  it('PRINT: Download is not offered, nor its notes', async () => {
    const calls: Calls = { prints: [], prepares: 0, status: { state: 'NONE' } }
    server.use(...handlers(mineWith('PRINT'), calls))
    const { viewer } = await openAt('&page=12')
    expect(within(viewer).queryByRole('button', { name: 'Download' })).toBeNull()
  }, 30_000)
})
