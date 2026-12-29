import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AnnotationListResponse,
  AnnotationOpRequest,
  AnnotationOpsRequest,
  AnnotationOpsResponse,
  AnnotationResponse,
  BookSearchResponse,
  CopyDetailResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MyBookResponse,
  MyDeclarationsResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/**
 * The reader's marks in the book viewer (Phase 5 E04 T5, boards A1, A2, A3, A5 and A7): the Notes panel's states (the
 * marks by page with the item's title, "On an earlier version" with Open revision n, nothing yet, could not be read);
 * the keyboard's way (Note, Add without a mouse, the arrow keys, Enter, Save; a note's marker moved by the arrows);
 * a highlight from the words selected and from Search's "Highlight this"; "Not saved yet" kept in memory only, then
 * saved; a refused note with Copy the text and Discard; Delete asked first; Escape closing the annotations' things
 * before the panel. PDF.js is mocked at `getDocument` as in the search tests (every text layer holds one line).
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

/** The boards' sample marks: a highlight and a note on page 12, a drawing on page 13, one on revision 1 only. */
const MARKS: AnnotationListResponse = {
  mine: [
    {
      id: '0190a000-0000-7000-8000-000000000001',
      type: 'HIGHLIGHT',
      page: 12,
      colour: 'YELLOW',
      body: { rects: [[1000, 1000, 4000, 200]], quote: 'Credit line renewal' },
    },
    {
      id: '0190a000-0000-7000-8000-000000000002',
      type: 'NOTE',
      page: 12,
      colour: 'GREEN',
      body: { point: [5000, 3000], text: 'Ask about the collateral cover.' },
    },
    {
      id: '0190a000-0000-7000-8000-000000000003',
      type: 'INK',
      page: 13,
      colour: 'BLUE',
      body: { strokes: [{ width: 30, points: [1000, 1000, 2000, 1500, 3000, 1200] }] },
    },
  ],
  shared: [],
  elsewhere: [
    {
      id: '0190a000-0000-7000-8000-000000000004',
      type: 'NOTE',
      colour: 'PINK',
      madeOnRevision: 1,
      itemNumber: '4',
      text: 'Was the valuation updated?',
    },
  ],
}

/** The server's side of the operations: what each batch asked, and the marks folded from them. */
interface Ops {
  batches: AnnotationOpRequest[][]
  /** Answers a batch before the usual (not answered, refused). */
  answer?: (ops: AnnotationOpRequest[]) => Response | undefined
}

function fold(state: Map<string, AnnotationResponse>, op: AnnotationOpRequest): AnnotationResponse | undefined {
  const id = op.annotationId ?? ''
  const was = state.get(id)
  const body = { ...was?.body }
  for (const key of ['rects', 'point', 'strokes', 'text', 'quote'] as const) {
    if (op[key] !== undefined) Object.assign(body, { [key]: op[key] })
  }
  const next: AnnotationResponse =
    op.kind === 'DELETE'
      ? { id, deleted: true }
      : {
          ...was,
          id,
          type: op.type ?? was?.type,
          page: op.page ?? was?.page,
          colour: op.colour ?? was?.colour,
          body,
        }
  state.set(id, next)
  return next
}

function handlers(list: AnnotationListResponse | (() => Response), ops: Ops = { batches: [] }) {
  const state = new Map<string, AnnotationResponse>()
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
      if (typeof list === 'function') return list()
      return HttpResponse.json<AnnotationListResponse>(copy === 'c2' ? list : { mine: [], shared: [], elsewhere: [] })
    }),
    http.post(`${API}/meetings/m1/book/annotations/ops`, async ({ request }) => {
      const body = (await request.json()) as AnnotationOpsRequest
      const batch = body.ops ?? []
      ops.batches.push(batch)
      const special = ops.answer?.(batch)
      if (special) return special
      const annotations = batch.map((op) => fold(state, op)).filter((a) => a !== undefined)
      return HttpResponse.json<AnnotationOpsResponse>({
        results: batch.map((op) => ({ opId: op.opId, status: 'APPLIED' })),
        annotations,
      })
    }),
    http.post(`${API}/meetings/m1/book/copies/:copyId/search`, () =>
      HttpResponse.json<BookSearchResponse>({
        hits: [{ page: 12, before: 'Credit line renewal for ', match: 'Meghna Agro', after: '' }],
        total: 1,
        truncated: false,
      }),
    ),
  ]
}

const all = (ops: Ops) => ops.batches.flat()

/** The viewer once it shows the copy of [revision]: its versions menu names it (on a phone the versions are in More). */
const viewerOf = async (revision?: number) => {
  const viewer = await screen.findByRole('dialog', { name: 'Board book · MCC 12/2026' }, { timeout: 10_000 })
  if (revision)
    await within(viewer).findByRole('button', { name: (name) => name.startsWith(`Revision ${String(revision)},`) })
  return viewer
}

/** The viewer on copy 2 at page 12, its pages drawn and the marks read (the tools are offered). */
async function openAt(where = '&page=12') {
  const user = userEvent.setup()
  const rendered = renderRoute(`/meetings/m1?copy=mine${where}`)
  const viewer = await viewerOf(2)
  expect(await within(viewer).findByText('12 / 50')).toBeInTheDocument()
  await within(viewer).findByRole('group', { name: 'Mark the page' }, { timeout: 10_000 })
  return { user, viewer, ...rendered }
}

describe('the Notes panel (board A3)', () => {
  it('lists the marks by page with the item’s title, and those on an earlier version with Open revision n', async () => {
    server.use(...handlers(MARKS))
    const { user, viewer, container } = await openAt()
    // The marks are drawn over their pages: the note's marker names its words.
    expect(
      await within(viewer).findByRole('button', { name: 'Your note on page 12: Ask about the collateral cover.' }),
    ).toBeInTheDocument()
    expect(container.ownerDocument.querySelectorAll('rect[data-mark]')).toHaveLength(1)

    await user.click(within(viewer).getByRole('button', { name: 'Notes' }))
    const panel = await within(viewer).findByRole('region', { name: 'Notes' })
    expect(panel).toHaveTextContent('Only you see your notes unless you share one.')
    expect(within(panel).getByRole('tab', { name: 'Mine (3)' })).toHaveAttribute('aria-selected', 'true')
    const list = within(panel).getByRole('group', { name: 'Your notes' })
    const page12 = within(list).getByRole('region', { name: 'Page 12 · Credit line renewal for Meghna Agro' })
    expect(
      within(page12)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Highlight“Credit line renewal”', 'NoteAsk about the collateral cover.'])
    expect(within(list).getByRole('region', { name: /^Page 13/ })).toHaveTextContent('Drawing')
    expect(panel).toHaveTextContent('Choose a note to go to its page.')
    await expectNoA11yViolations(container.ownerDocument.body)

    // Choosing one goes to its page and opens it.
    await user.click(within(page12).getByRole('button', { name: /^Note/ }))
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    expect(card).toHaveTextContent('Only you can see this note.')
    expect(card).toHaveFocus()

    await user.click(within(panel).getByRole('tab', { name: 'Earlier (1)' }))
    const earlier = within(panel).getByRole('list', { name: 'On an earlier version' })
    expect(earlier).toHaveTextContent('Noterevision 1 · item 4Was the valuation updated?')
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(earlier).getByRole('button', { name: 'Open revision 1' }))
    // Revision 1 opens; it is not the current one, so nothing marks it.
    const first = await viewerOf(1)
    await waitFor(() => {
      expect(within(first).queryByRole('group', { name: 'Mark the page' })).toBeNull()
    })
  }, 30_000)

  it('says when there are no marks yet, and when the list could not be read', async () => {
    let fails = true
    server.use(
      ...handlers(() =>
        fails
          ? HttpResponse.json({ status: 500, title: 'Error' }, { status: 500 })
          : HttpResponse.json<AnnotationListResponse>({ mine: [], shared: [], elsewhere: [] }),
      ),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/meetings/m1?copy=mine&page=12&panel=notes')
    const viewer = await viewerOf(2)
    const panel = await within(viewer).findByRole('region', { name: 'Notes' })
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Your notes could not be loaded.')
    // No tools until the marks are read.
    expect(within(viewer).queryByRole('group', { name: 'Mark the page' })).toBeNull()

    fails = false
    await user.click(within(panel).getByRole('button', { name: 'Try again' }))
    expect(
      await within(panel).findByText('No notes yet. Select text to highlight it, or choose Note or Draw.'),
    ).toBeInTheDocument()
    expect(within(panel).getByRole('tab', { name: 'Mine (0)' })).toBeInTheDocument()
    await within(viewer).findByRole('group', { name: 'Mark the page' })
    // Nothing on an earlier version: no tab for it.
    expect(within(panel).queryByRole('tab', { name: /^Earlier/ })).toBeNull()
    await expectNoA11yViolations(container.ownerDocument.body)
  }, 30_000)
})

describe('the keyboard’s way (board A5)', () => {
  it('Note, Add without a mouse, the arrows, Enter, Save; a note’s marker moved by the arrows', async () => {
    const ops: Ops = { batches: [] }
    server.use(...handlers({ mine: [], shared: [], elsewhere: [] }, ops))
    const { user, viewer, container } = await openAt()
    const tools = within(viewer).getByRole('group', { name: 'Mark the page' })
    expect(within(tools).queryByRole('button', { pressed: true })).toBeNull()
    await user.click(within(tools).getByRole('button', { name: 'Note' }))
    expect(within(tools).getByRole('button', { name: 'Note' })).toHaveAttribute('aria-pressed', 'true')
    expect(viewer).toHaveTextContent('Click where the note goes.')

    await user.click(within(viewer).getByRole('button', { name: 'Add without a mouse' }))
    const fresh = await within(viewer).findByRole('button', {
      name: 'New note at the top right of page 12. Arrow keys move it.',
    })
    await waitFor(() => {
      expect(fresh).toHaveFocus()
    })
    expect(within(viewer).getByRole('note')).toHaveTextContent(
      'Arrow keys move the note. Enter writes it. Escape takes it away.',
    )
    // Placed from the keyboard, the tool is put away.
    expect(within(tools).queryByRole('button', { pressed: true })).toBeNull()
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowDown}{ArrowDown}{Enter}')
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    const field = within(card).getByRole('textbox', { name: 'Your note' })
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('maxlength', '4000')
    // Empty: said, nothing sent.
    await user.click(within(card).getByRole('button', { name: 'Save' }))
    expect(card).toHaveTextContent('Write the note first.')
    await user.type(field, 'Check the security cover')
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(card).getByRole('button', { name: 'Save' }))

    const marker = await within(viewer).findByRole('button', {
      name: 'Your note on page 12: Check the security cover',
    })
    await waitFor(() => {
      expect(all(ops)).toHaveLength(1)
    })
    expect(all(ops)[0]).toMatchObject({
      kind: 'CREATE',
      type: 'NOTE',
      page: 12,
      copyId: 'c2',
      colour: 'GREEN',
      point: [9100, 700],
      text: 'Check the security cover',
    })
    await waitFor(() => {
      expect(marker).toHaveFocus()
    })

    // The arrows move a note; the move is saved once they rest (Shift moves further).
    await user.keyboard('{ArrowDown}{Shift>}{ArrowLeft}{/Shift}')
    await waitFor(
      () => {
        expect(all(ops)).toHaveLength(2)
      },
      { timeout: 3000 },
    )
    expect(all(ops)[1]).toMatchObject({ kind: 'UPDATE', point: [8600, 800] })
    expect(marker).toHaveStyle({ left: '86%', top: '8%' })
  }, 30_000)

  it('an earlier version’s marks are read only: no Edit, Share or Delete, and the arrows do not move a note', async () => {
    const ops: Ops = { batches: [] }
    const earlierNote = {
      id: '0190a000-0000-7000-8000-000000000009',
      type: 'NOTE' as const,
      page: 3,
      colour: 'GREEN' as const,
      body: { point: [5000, 3000] as [number, number], text: 'Was the valuation updated?' },
    }
    server.use(
      ...handlers(
        () => HttpResponse.json<AnnotationListResponse>({ mine: [earlierNote], shared: [], elsewhere: [] }),
        ops,
      ),
    )
    const user = userEvent.setup()
    renderRoute('/meetings/m1?copy=c1&page=3')
    const viewer = await viewerOf(1)
    const marker = await within(viewer).findByRole(
      'button',
      { name: 'Your note on page 3: Was the valuation updated?' },
      { timeout: 10_000 },
    )
    expect(within(viewer).queryByRole('group', { name: 'Mark the page' })).toBeNull()
    await user.click(marker)
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 3' })
    expect(card).toHaveTextContent('Was the valuation updated?')
    for (const name of ['Edit', 'Share', 'Delete']) expect(within(card).queryByRole('button', { name })).toBeNull()

    await user.keyboard('{Escape}')
    marker.focus()
    await user.keyboard('{ArrowDown}{ArrowLeft}')
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(marker).toHaveStyle({ left: '50%', top: '30%' })
    expect(all(ops)).toEqual([])
  }, 30_000)

  it('Escape takes away a note being placed, closes a card, then puts the tool away, then the panel', async () => {
    server.use(...handlers(MARKS))
    const { user, viewer } = await openAt('&page=12&panel=notes')
    const tools = within(viewer).getByRole('group', { name: 'Mark the page' })
    await user.click(within(tools).getByRole('button', { name: 'Note' }))
    await user.click(within(viewer).getByRole('button', { name: 'Add without a mouse' }))
    await within(viewer).findByRole('note')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(within(viewer).queryByRole('note')).toBeNull()
    })

    await user.click(within(viewer).getByRole('button', { name: /^Your note on page 12/ }))
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    await user.click(within(card).getByRole('button', { name: 'Edit' }))
    expect(await within(viewer).findByRole('textbox', { name: 'Your note' })).toHaveValue(
      'Ask about the collateral cover.',
    )
    // Editing: Escape stops editing; again, the card closes and the focus goes back to its marker.
    await user.keyboard('{Escape}')
    expect(await within(viewer).findByRole('button', { name: 'Edit' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(within(viewer).queryByRole('dialog', { name: 'Your note · page 12' })).toBeNull()
    })
    await waitFor(() => {
      expect(within(viewer).getByRole('button', { name: /^Your note on page 12/ })).toHaveFocus()
    })

    await user.click(within(tools).getByRole('button', { name: 'Highlight' }))
    await user.keyboard('{Escape}')
    expect(within(tools).queryByRole('button', { pressed: true })).toBeNull()
    expect(within(viewer).getByRole('region', { name: 'Notes' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(within(viewer).queryByRole('region', { name: 'Notes' })).toBeNull()
    })
    expect(screen.getByRole('dialog', { name: /Board book/ })).toBeInTheDocument()
  }, 30_000)
})

describe('highlights (boards A2 and A5)', () => {
  it('highlights the words selected, from the bar while reading or at once in Highlight', async () => {
    const ops: Ops = { batches: [] }
    server.use(...handlers({ mine: [], shared: [], elsewhere: [] }, ops))
    const { user, viewer } = await openAt()
    const select = () => {
      const span = viewer.querySelector('[data-page="12"] .doc-viewer-text span')
      if (!span) throw new Error('no words on page 12')
      document.getSelection()?.selectAllChildren(span)
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    }

    select()
    const bar = await within(viewer).findByRole('toolbar', { name: 'Selected words' })
    await user.click(within(bar).getByRole('button', { name: 'Highlight' }))
    await waitFor(() => {
      expect(all(ops)).toHaveLength(1)
    })
    expect(all(ops)[0]).toMatchObject({
      kind: 'CREATE',
      type: 'HIGHLIGHT',
      page: 12,
      colour: 'YELLOW',
      quote: 'Credit line renewal for Meghna Agro',
      rects: [[1000, 1000, 4000, 200]],
    })
    expect(await screen.findByText('Highlight added on page 12.')).toBeInTheDocument()

    // In Highlight, the words are highlighted as they are let go.
    await user.click(within(viewer).getByRole('button', { name: 'Highlight', pressed: false }))
    select()
    await waitFor(() => {
      expect(all(ops)).toHaveLength(2)
    })
    expect(within(viewer).queryByRole('toolbar', { name: 'Selected words' })).toBeNull()
  }, 30_000)

  it('Highlight this under a search result highlights its words', async () => {
    const ops: Ops = { batches: [] }
    server.use(...handlers({ mine: [], shared: [], elsewhere: [] }, ops))
    const { user, viewer } = await openAt('&page=12&panel=search')
    const panel = await within(viewer).findByRole('region', { name: 'Search' })
    await user.type(within(panel).getByRole('searchbox'), 'Meghna Agro{Enter}')
    await user.click(await within(panel).findByRole('button', { name: /^Page 12/ }))
    await user.click(within(panel).getByRole('button', { name: 'Highlight this' }))
    await waitFor(() => {
      expect(all(ops)).toHaveLength(1)
    })
    expect(all(ops)[0]).toMatchObject({ kind: 'CREATE', type: 'HIGHLIGHT', page: 12, quote: 'Meghna Agro' })
  }, 30_000)
})

describe('saving (board A7)', () => {
  it('says Not saved yet while the server is out of reach, keeps the note in memory only, then saves it', async () => {
    const ops: Ops = { batches: [], answer: () => (reachable ? undefined : HttpResponse.error()) }
    let reachable = false
    server.use(...handlers({ mine: [], shared: [], elsewhere: [] }, ops))
    const stored = vi.spyOn(Storage.prototype, 'setItem')
    spies.push(stored)
    const { user, viewer } = await openAt('&page=12&panel=notes')
    const tools = within(viewer).getByRole('group', { name: 'Mark the page' })
    await user.click(within(tools).getByRole('button', { name: 'Note' }))
    await user.click(within(viewer).getByRole('button', { name: 'Add without a mouse' }))
    await user.keyboard('{Enter}')
    await user.type(await within(viewer).findByRole('textbox', { name: 'Your note' }), 'Ask for the cash flow')
    await user.click(within(viewer).getByRole('button', { name: 'Save' }))

    const panel = within(viewer).getByRole('region', { name: 'Notes' })
    expect(await within(panel).findByText('Not saved yet')).toBeInTheDocument()
    await user.click(within(viewer).getByRole('button', { name: /^Your note on page 12/ }))
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    expect(within(card).getByRole('status')).toHaveTextContent('Not saved yet. We will keep trying.')
    expect(card).toHaveTextContent(
      'Your note is kept on this page until it is saved. If you close the book first, it is lost.',
    )
    // Nothing of it is written to the browser's storage.
    expect(stored.mock.calls.filter(([, value]) => value.includes('cash flow'))).toEqual([])
    const kept = [localStorage, sessionStorage].flatMap((s) =>
      Array.from({ length: s.length }, (_, i) => s.getItem(s.key(i) ?? '')),
    )
    expect(kept.join(' ')).not.toContain('cash flow')

    reachable = true
    window.dispatchEvent(new Event('online'))
    await waitFor(() => {
      expect(within(panel).queryByText('Not saved yet')).toBeNull()
    })
    expect(within(card).queryByRole('status')).toBeNull()
    // The same operation was sent again.
    const ids = ops.batches.map((b) => b[0]?.opId)
    expect(new Set(ids).size).toBe(1)
    expect(ids.length).toBeGreaterThan(1)
  }, 30_000)

  it('a refused note says why, with Copy the text and Discard', async () => {
    const ops: Ops = {
      batches: [],
      answer: (batch) =>
        HttpResponse.json<AnnotationOpsResponse>({
          results: batch.map((op) => ({ opId: op.opId, status: 'REJECTED', code: 'PAGE_RANGE' })),
          annotations: [],
        }),
    }
    server.use(...handlers({ mine: [], shared: [], elsewhere: [] }, ops))
    const writeText = vi.fn(() => Promise.resolve())
    spies.push(vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText))
    const { user, viewer, container } = await openAt('&page=12&panel=notes')
    const tools = within(viewer).getByRole('group', { name: 'Mark the page' })
    await user.click(within(tools).getByRole('button', { name: 'Note' }))
    await user.click(within(viewer).getByRole('button', { name: 'Add without a mouse' }))
    await user.keyboard('{Enter}')
    await user.type(await within(viewer).findByRole('textbox', { name: 'Your note' }), 'Refused words')
    await user.click(within(viewer).getByRole('button', { name: 'Save' }))

    const panel = within(viewer).getByRole('region', { name: 'Notes' })
    expect(await within(panel).findByText('Not saved')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: /Refused words/ }))
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    expect(within(card).getByRole('alert')).toHaveTextContent(
      'This note could not be saved: the page is no longer in your book.',
    )
    expect(within(card).queryByRole('button', { name: 'Edit' })).toBeNull()
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(card).getByRole('button', { name: 'Copy the text' }))
    expect(writeText).toHaveBeenCalledWith('Refused words')
    await user.click(within(card).getByRole('button', { name: 'Discard' }))
    await waitFor(() => {
      expect(within(viewer).queryByRole('dialog', { name: 'Your note · page 12' })).toBeNull()
    })
    expect(within(panel).getByRole('tab', { name: 'Mine (0)' })).toBeInTheDocument()
    expect(ops.batches).toHaveLength(1)
  }, 30_000)

  it('a reader who has gone to another control as a note closes stays there', async () => {
    server.use(...handlers(MARKS, { batches: [] }))
    const { user, viewer } = await openAt('&page=12&panel=notes')
    await user.click(within(viewer).getByRole('button', { name: /^Your note on page 12/ }))
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    const back = within(viewer).getByRole('button', { name: 'Back to the meeting' })
    const frame = () =>
      new Promise((done) => {
        requestAnimationFrame(done)
      })
    fireEvent.click(within(card).getByRole('button', { name: 'Close the note' }))
    expect(within(viewer).queryByRole('dialog', { name: 'Your note · page 12' })).toBeNull()
    back.focus()
    for (let i = 0; i < 4; i++) await act(frame)
    expect(back).toHaveFocus()
  }, 30_000)

  it('asks before a mark is deleted, then deletes it', async () => {
    const ops: Ops = { batches: [] }
    server.use(...handlers(MARKS, ops))
    const { user, viewer } = await openAt('&page=12&panel=notes')
    await user.click(within(viewer).getByRole('button', { name: /^Your note on page 12/ }))
    const card = await within(viewer).findByRole('dialog', { name: 'Your note · page 12' })
    await user.click(within(card).getByRole('button', { name: 'Delete' }))
    const ask = await screen.findByRole('alertdialog', { name: 'Delete this note?' })
    expect(ask).toHaveTextContent(
      'Its words are removed for good, also from your other devices. This cannot be undone.',
    )
    // Escape belongs to the dialog: it closes, the card stays.
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })
    expect(within(viewer).getByRole('dialog', { name: 'Your note · page 12' })).toBeInTheDocument()
    expect(ops.batches).toEqual([])

    await user.click(within(card).getByRole('button', { name: 'Delete' }))
    await user.click(
      within(await screen.findByRole('alertdialog', { name: 'Delete this note?' })).getByRole('button', {
        name: 'Delete',
      }),
    )
    await waitFor(() => {
      expect(all(ops)).toHaveLength(1)
    })
    expect(all(ops)[0]).toMatchObject({ kind: 'DELETE', annotationId: '0190a000-0000-7000-8000-000000000002' })
    expect(await screen.findByText('Note deleted.')).toBeInTheDocument()
    expect(within(viewer).queryByRole('button', { name: /^Your note on page 12/ })).toBeNull()
    expect(within(viewer).getByRole('tab', { name: 'Mine (2)' })).toBeInTheDocument()
  }, 30_000)
})
