import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AnnotationListResponse,
  AnnotationOpRequest,
  AnnotationOpsRequest,
  AnnotationOpsResponse,
  AnnotationRecipientsResponse,
  AnnotationResponse,
  CopyDetailResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MyBookResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { SHARED_POLL_MS } from '@/components/doc-viewer/annotate/use-annotations'
import { PREFERENCE_KEYS } from '@/lib/preferences'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/**
 * Sharing a note and the notes shared with the reader (Phase 5 E04 T6, boards A2, A3 and A4): the share dialog's
 * states (private, the readers and the secretary, nothing chosen, shared with Save and Stop sharing, a reader who cannot
 * see the item refused), a note on the contents that cannot be shared; another reader's notes on the page in a dashed
 * outline with the author's initials, read only, listed under Shared with me by author, hidden by the switch (kept as a
 * preference), gone within a minute once withdrawn; the notice's link opening the panel at Shared with me. PDF.js is
 * mocked at `getDocument` as in the other viewer tests.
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

const mine: MyBookResponse = {
  state: 'READY',
  copy: copy2,
  versions: [{ copyId: 'c1', revision: 1, issuedAt: '2026-11-11T09:05:00Z' }],
  policy: { members: 'PRINT', idleMinutes: 15 },
}

const NOTE: AnnotationResponse = {
  id: '0190a000-0000-7000-8000-000000000002',
  type: 'NOTE',
  page: 12,
  colour: 'GREEN',
  body: { point: [5000, 3000], text: 'Ask about the collateral cover.' },
  audience: { members: [], secretary: false },
}
/** A note on the contents (page 2, before any item): made for this reader only. */
const CONTENTS_NOTE: AnnotationResponse = {
  id: '0190a000-0000-7000-8000-000000000005',
  type: 'NOTE',
  page: 2,
  colour: 'GREEN',
  body: { point: [5000, 3000], text: 'Ask the secretary for the stock statements.' },
  audience: { members: [], secretary: false },
}

const RECIPIENTS: AnnotationRecipientsResponse = {
  members: [
    { userId: 'u-ben', name: 'Ben Okafor' },
    { userId: 'u-shirin', name: 'Shirin Akter' },
  ],
  secretary: true,
}

/** Mahmud Karim's highlight and note, shared with the reader. */
const SHARED: AnnotationListResponse['shared'] = [
  {
    id: '0190a000-0000-7000-8000-000000000010',
    type: 'HIGHLIGHT',
    page: 12,
    colour: 'PINK',
    body: { rects: [[1000, 1000, 4000, 200]], quote: 'Working capital line', text: 'Same tenor as last year?' },
    author: { id: 'u-mahmud', name: 'Mahmud Karim' },
  },
  {
    id: '0190a000-0000-7000-8000-000000000011',
    type: 'NOTE',
    page: 13,
    colour: 'BLUE',
    body: { point: [3000, 2000], text: 'The October figures were corrected.' },
    author: { id: 'u-nasrin', name: 'Nasrin Akter' },
  },
]

interface Calls {
  ops: AnnotationOpRequest[][]
  /** Answers a batch before the usual. */
  answer?: (ops: AnnotationOpRequest[]) => Response | undefined
}

function handlers(list: () => AnnotationListResponse, calls: Calls = { ops: [] }) {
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
    http.get(`${API}/meetings/m1/book/annotations`, ({ request }) => {
      const copy = new URL(request.url).searchParams.get('copy')
      return HttpResponse.json<AnnotationListResponse>(copy === 'c2' ? list() : { mine: [], shared: [], elsewhere: [] })
    }),
    http.get(`${API}/meetings/m1/book/annotations/recipients`, () =>
      HttpResponse.json<AnnotationRecipientsResponse>(RECIPIENTS),
    ),
    http.post(`${API}/meetings/m1/book/annotations/ops`, async ({ request }) => {
      const body = (await request.json()) as AnnotationOpsRequest
      const batch = body.ops ?? []
      calls.ops.push(batch)
      const special = calls.answer?.(batch)
      if (special) return special
      return HttpResponse.json<AnnotationOpsResponse>({
        results: batch.map((op) => ({ opId: op.opId, status: 'APPLIED' })),
        annotations: [],
      })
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

/** The viewer on copy 2 at [where], its pages drawn and the marks read. */
async function openAt(where = '&page=12', options?: Parameters<typeof userEvent.setup>[0]) {
  const user = userEvent.setup(options)
  const rendered = renderRoute(`/meetings/m1?copy=mine${where}`)
  const viewer = await viewerOf(2)
  await within(viewer).findByRole('group', { name: 'Mark the page' }, { timeout: 10_000 })
  return { user, viewer, ...rendered }
}

beforeEach(() => {
  window.localStorage.removeItem(PREFERENCE_KEYS.sharedNotes)
})

describe('sharing a note (board A4)', () => {
  it('shares with readers and the secretary, says so on the card, then stops sharing', async () => {
    const calls: Calls = { ops: [] }
    server.use(...handlers(() => ({ mine: [NOTE], shared: [], elsewhere: [] }), calls))
    const { user, viewer, container } = await openAt()
    await user.click(
      await within(viewer).findByRole('button', { name: 'Your note on page 12: Ask about the collateral cover.' }),
    )
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    expect(card).toHaveTextContent('Only you can see this note.')
    await user.click(within(card).getByRole('button', { name: 'Share' }))

    const dialog = await screen.findByRole('dialog', { name: 'Share this note' })
    expect(dialog).toHaveTextContent('Note · page 12 · item 5')
    expect(dialog).toHaveTextContent('Only you can see this note until you share it.')
    const who = within(dialog).getByRole('group', { name: 'Who can see this note' })
    expect(await within(who).findByRole('checkbox', { name: /^The secretary/ })).not.toBeChecked()
    expect(who).toHaveTextContent('Whoever is secretary, now and later.')
    expect(who).toHaveTextContent('People who read this book')
    expect(
      within(who)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['The secretaryWhoever is secretary, now and later.', 'Ben Okafor', 'Shirin Akter'])
    expect(dialog).toHaveTextContent('They are told that you shared a note with them, not what it says.')
    expect(dialog).toHaveTextContent('Administrators never see notes, shared or not.')
    expect(within(dialog).queryByRole('button', { name: 'Stop sharing' })).toBeNull()
    await expectNoA11yViolations(container.ownerDocument.body)

    // Nothing chosen: said, nothing sent.
    await user.click(within(dialog).getByRole('button', { name: 'Share' }))
    expect(await within(dialog).findByText('Choose who can see this note.')).toBeInTheDocument()
    expect(calls.ops).toEqual([])

    await user.click(within(who).getByRole('checkbox', { name: 'Ben Okafor' }))
    await user.click(within(who).getByRole('checkbox', { name: /^The secretary/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Share' }))
    expect(
      await screen.findByText('Note shared with Ben Okafor and the secretary. They have been told.'),
    ).toBeInTheDocument()
    expect(calls.ops).toHaveLength(1)
    expect(calls.ops[0]).toEqual([
      expect.objectContaining({
        kind: 'SHARE',
        annotationId: NOTE.id,
        audience: { members: ['u-ben'], secretary: true },
      }),
    ])
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Share this note' })).toBeNull()
    })
    expect(card).toHaveTextContent('Shared with Ben Okafor and the secretary.')
    expect(card).not.toHaveTextContent('Only you can see this note.')

    // Shared: Save and Stop sharing.
    await user.click(within(card).getByRole('button', { name: 'Share' }))
    const again = await screen.findByRole('dialog', { name: 'Share this note' })
    expect(again).toHaveTextContent('Shared with Ben Okafor and the secretary.')
    expect(within(again).getByRole('checkbox', { name: 'Ben Okafor' })).toBeChecked()
    await user.click(within(again).getByRole('button', { name: 'Stop sharing' }))
    expect(await screen.findByText('You stopped sharing this note. Only you can see it now.')).toBeInTheDocument()
    expect(calls.ops[1]).toEqual([
      expect.objectContaining({ kind: 'SHARE', audience: { members: [], secretary: false } }),
    ])
    await waitFor(() => {
      expect(card).toHaveTextContent('Only you can see this note.')
    })
  }, 30_000)

  it('the Share dialog has the keys: F and + leave the viewer alone, Escape closes the dialog only', async () => {
    server.use(...handlers(() => ({ mine: [NOTE], shared: [], elsewhere: [] })))
    const { user, viewer } = await openAt()
    await user.click(
      await within(viewer).findByRole('button', { name: 'Your note on page 12: Ask about the collateral cover.' }),
    )
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    await user.click(within(card).getByRole('button', { name: 'Share' }))
    const dialog = await screen.findByRole('dialog', { name: 'Share this note' })
    const ben = await within(dialog).findByRole('checkbox', { name: 'Ben Okafor' })
    ben.focus()
    // The viewer is behind the modal (hidden from the accessibility tree while it is open).
    const fit = within(viewer).getByRole('button', { name: 'Fit width', hidden: true })
    await user.keyboard('f')
    await user.keyboard('+')
    await user.keyboard('{Control>}f{/Control}')
    expect(within(viewer).queryByRole('region', { name: 'Search', hidden: true })).toBeNull()
    expect(fit).toHaveAttribute('aria-pressed', 'true')

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Share this note' })).toBeNull()
    })
    // The card behind it and the viewer stay open.
    expect(within(viewer).getByRole('dialog', { name: 'Your note · page 12' })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /Board book/ })).toBeInTheDocument()
  }, 30_000)

  it('says when someone chosen cannot see the item, and keeps the dialog open', async () => {
    const calls: Calls = {
      ops: [],
      answer: (batch) =>
        HttpResponse.json<AnnotationOpsResponse>({
          results: batch.map((op) => ({ opId: op.opId, status: 'REJECTED', code: 'NOT_A_READER' })),
          annotations: [],
        }),
    }
    server.use(...handlers(() => ({ mine: [NOTE], shared: [], elsewhere: [] }), calls))
    const { user, viewer, container } = await openAt()
    await user.click(
      await within(viewer).findByRole('button', { name: 'Your note on page 12: Ask about the collateral cover.' }),
    )
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    await user.click(within(card).getByRole('button', { name: 'Share' }))
    const dialog = await screen.findByRole('dialog', { name: 'Share this note' })
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Shirin Akter' }))
    await user.click(within(dialog).getByRole('button', { name: 'Share' }))
    expect(
      await within(dialog).findByText('Someone you chose cannot see this item now. Untick them and try again.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: 'Shirin Akter' })).toBeChecked()
    await expectNoA11yViolations(container.ownerDocument.body)
    // Nothing changed on the card.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(card).toHaveTextContent('Only you can see this note.')
  }, 30_000)

  it('a note on the contents cannot be shared', async () => {
    const calls: Calls = { ops: [] }
    server.use(...handlers(() => ({ mine: [CONTENTS_NOTE], shared: [], elsewhere: [] }), calls))
    const { user, viewer } = await openAt('&page=2')
    await user.click(
      await within(viewer).findByRole('button', {
        name: 'Your note on page 2: Ask the secretary for the stock statements.',
      }),
    )
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 2' })
    await user.click(within(card).getByRole('button', { name: 'Share' }))
    const refused = await screen.findByRole('alertdialog', { name: 'This note cannot be shared' })
    expect(refused).toHaveTextContent('Notes on cover and contents pages cannot be shared.')
    expect(refused).toHaveTextContent('Notes on the papers can be shared.')
    await user.click(within(refused).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })
    expect(calls.ops).toEqual([])
  }, 30_000)
})

describe('notes shared with me (boards A2 and A3)', () => {
  it('draws them with the author’s initials, read only; lists them by author; the switch hides them', async () => {
    server.use(...handlers(() => ({ mine: [NOTE], shared: SHARED, elsewhere: [] })))
    const { user, viewer, container } = await openAt()
    const marker = await within(viewer).findByRole('button', { name: 'Mahmud Karim’s highlight, shared with you' })
    expect(marker).toHaveTextContent('MK')
    expect(container.ownerDocument.querySelectorAll('rect[data-shared]')).toHaveLength(1)
    await user.click(marker)
    const card = await within(viewer).findByRole('dialog', { name: 'Mahmud Karim · page 12' })
    expect(card).toHaveTextContent('“Working capital line”')
    expect(card).toHaveTextContent('Same tenor as last year?')
    expect(card).toHaveTextContent('Shared with you. Only Mahmud Karim can change it.')
    expect(within(card).queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(within(card).queryByRole('button', { name: 'Share' })).toBeNull()
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(within(viewer).queryByRole('dialog', { name: 'Mahmud Karim · page 12' })).toBeNull()
    })

    await user.click(within(viewer).getByRole('button', { name: 'Notes' }))
    const panel = await within(viewer).findByRole('region', { name: 'Notes' })
    await user.click(within(panel).getByRole('tab', { name: 'Shared with me (2)' }))
    const list = within(panel).getByRole('group', { name: 'Notes shared with you' })
    expect(
      within(list)
        .getAllByRole('region')
        .map((r) => r.getAttribute('aria-label')),
    ).toEqual(['Mahmud Karim', 'Nasrin Akter'])
    expect(within(list).getByRole('region', { name: 'Nasrin Akter' })).toHaveTextContent(
      'Notepage 13The October figures were corrected.',
    )
    expect(panel).toHaveTextContent('Someone who declares an interest in an item stops seeing the notes on it.')
    const toggle = within(panel).getByRole('switch', { name: 'Show notes shared with me on the pages' })
    expect(toggle).toBeChecked()
    await expectNoA11yViolations(container.ownerDocument.body)

    // Hidden on the pages, still listed; kept for next time.
    await user.click(toggle)
    expect(panel).toHaveTextContent('Shared notes are hidden on the pages. They are still listed here.')
    await waitFor(() => {
      expect(within(viewer).queryByRole('button', { name: /shared with you$/ })).toBeNull()
    })
    expect(window.localStorage.getItem(PREFERENCE_KEYS.sharedNotes)).toBe('hidden')
    expect(within(list).getByRole('region', { name: 'Mahmud Karim' })).toBeInTheDocument()

    // Choosing one goes to its page and opens it.
    await user.click(toggle)
    await user.click(within(list).getByRole('button', { name: /The October figures were corrected/ }))
    expect(await within(viewer).findByRole('dialog', { name: 'Nasrin Akter · page 13' })).toBeInTheDocument()
  }, 30_000)

  it('the notice’s link opens the panel at Shared with me', async () => {
    server.use(...handlers(() => ({ mine: [NOTE], shared: SHARED, elsewhere: [] })))
    renderRoute('/meetings/m1?copy=mine&panel=notes')
    const viewer = await viewerOf(2)
    const panel = await within(viewer).findByRole('region', { name: 'Notes' })
    expect(await within(panel).findByRole('tab', { name: 'Shared with me (2)' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(within(panel).getByRole('group', { name: 'Notes shared with you' })).toHaveTextContent(
      'Same tenor as last year?',
    )
  }, 30_000)

  it('a note its author stops sharing leaves within a minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let shared = SHARED
      server.use(...handlers(() => ({ mine: [], shared, elsewhere: [] })))
      const { viewer } = await openAt('&page=12', { advanceTimers: vi.advanceTimersByTime.bind(vi) })
      expect(
        await within(viewer).findByRole('button', { name: 'Mahmud Karim’s highlight, shared with you' }),
      ).toBeInTheDocument()
      shared = []
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SHARED_POLL_MS)
      })
      await waitFor(() => {
        expect(within(viewer).queryByRole('button', { name: 'Mahmud Karim’s highlight, shared with you' })).toBeNull()
      })
    } finally {
      vi.useRealTimers()
    }
  }, 30_000)
})

afterEach(() => {
  window.localStorage.removeItem(PREFERENCE_KEYS.sharedNotes)
})
