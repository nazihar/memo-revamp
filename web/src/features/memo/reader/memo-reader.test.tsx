import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  FileVersionView,
  FileView,
  MemoMarkOpRequest,
  MemoMarkOpsRequest,
  MemoMarkOpsResponse,
  MemoMarksView,
  MemoMarkView,
  MemoView,
  NoteSheetView,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { media } from '@/test/setup'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/**
 * A memo's reading page with the marking tools (feature updates, item 2, board 5): what the bars offer, marks kept on the
 * version they were made on and sent to nobody, the Notes panel's words, versions and comparing, a version whose pages
 * cannot be shown, search in the browser, and a sent comment opened on its page. PDF.js is mocked as in the book's tests.
 */
const API = `${API_ORIGIN}/api/v1`

const opened = vi.hoisted(() => ({ urls: [] as string[] }))
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: ({ url }: { url: string }) => {
    opened.urls.push(url)
    return {
      promise: Promise.resolve({
        numPages: 4,
        getPage: (page: number) =>
          Promise.resolve({
            getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
            render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
            streamTextContent: () => ({}),
            getTextContent: () =>
              Promise.resolve({ items: page === 2 ? [{ str: 'Security cover is 104%', hasEOL: true }] : [] }),
            cleanup: () => undefined,
          }),
      }),
      destroy: () => Promise.resolve(),
    }
  },
  TextLayer: class {
    constructor({ container }: { container: HTMLElement }) {
      container.append(Object.assign(document.createElement('span'), { textContent: 'Security cover is 104%' }))
    }
    render() {
      return Promise.resolve()
    }
    cancel() {
      return undefined
    }
  },
}))

const spies: { mockRestore: () => void }[] = []
beforeEach(() => {
  opened.urls.length = 0
  spies.push(
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-page') ? new DOMRect(0, 0, 595, 842) : new DOMRect(0, 0, 0, 0)
    }),
  )
  Element.prototype.setPointerCapture = () => undefined
  Element.prototype.releasePointerCapture = () => undefined
  Range.prototype.getClientRects = function () {
    return [new DOMRect(59.5, 84.2, 238, 16.84)] as unknown as DOMRectList
  }
})
afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore()
})

const memo = {
  id: 'm1',
  origin: 'NATIVE',
  reference: 'CR/2026/0142',
  subject: 'Term loan, Delta Textiles',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  document: {
    fileId: 'f1',
    fileVersion: 2,
    versionId: 'v2',
    number: 2,
    name: 'proposal.docx',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-12-10T08:00:00Z',
  },
  allowedActions: ['VIEW_DOCUMENT'],
} as unknown as MemoView

const version = (number: number, uploadedAt: string): FileVersionView => ({
  fileId: 'f1',
  versionId: `v${String(number)}`,
  number,
  name: 'proposal.docx',
  mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  sizeBytes: 1200,
  sha256: 'a'.repeat(64),
  uploadedAt,
})

const mark = (over: Partial<MemoMarkView>): MemoMarkView => ({
  id: '0190a000-0000-7000-8000-000000000001',
  type: 'NOTE',
  colour: 'GREEN',
  versionId: 'v2',
  version: 2,
  page: 1,
  deleted: false,
  sent: false,
  body: { point: [5000, 3000], text: 'Please add the 2025 accounts.' },
  updatedAt: '2026-12-16T08:00:00Z',
  ...over,
})
const HIGHLIGHT = mark({
  id: '0190a000-0000-7000-8000-000000000002',
  type: 'HIGHLIGHT',
  colour: 'YELLOW',
  body: { rects: [[1000, 1000, 4000, 200]], quote: 'Security cover is 104%', text: 'When was the new valuation done?' },
  sent: true,
})
const DRAWING = mark({
  id: '0190a000-0000-7000-8000-000000000003',
  type: 'INK',
  colour: 'BLUE',
  page: 2,
  body: { strokes: [{ width: 30, points: [1000, 1000, 2000, 1500] }] },
})
const OLDER = mark({ id: '0190a000-0000-7000-8000-000000000004', versionId: 'v1', version: 1 })

function handlers(marks: MemoMarkView[], batches: MemoMarkOpRequest[][] = []) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/memos/m1`, () => HttpResponse.json(memo)),
    http.get(`${API}/files/f1`, () =>
      HttpResponse.json<FileView>({
        id: 'f1',
        purpose: 'memo.document',
        ownerId: 'm1',
        version: 2,
        versionCount: 2,
        versions: [version(2, '2026-12-10T08:00:00Z'), version(1, '2026-12-04T08:00:00Z')],
      }),
    ),
    http.get(`${API}/files/f1/versions/:id/renditions`, () => HttpResponse.json({ preview: 'PDF', renditions: [] })),
    http.get(`${API}/memos/m1/marks`, () => HttpResponse.json<MemoMarksView>({ marks })),
    http.post(`${API}/memos/m1/marks/ops`, async ({ request }) => {
      const ops = ((await request.json()) as MemoMarkOpsRequest).ops ?? []
      batches.push(ops)
      return HttpResponse.json<MemoMarkOpsResponse>({
        results: ops.map((op) => ({ opId: op.opId ?? '', status: 'APPLIED' })),
        marks: ops.map((op) =>
          mark({
            id: op.markId ?? '',
            deleted: op.kind === 'DELETE',
            body: { point: op.point ?? [0, 0], text: op.text ?? null },
          }),
        ),
      })
    }),
  ]
}

/** The page with its pages drawn and the marks read. */
async function openPage(where = '') {
  const user = userEvent.setup()
  const rendered = renderRoute(`/memos/m1/document?mode=view${where}`)
  await screen.findByRole('group', { name: 'Mark the page' }, { timeout: 10_000 })
  return { user, ...rendered }
}

describe('reading and marking a memo (board 5)', () => {
  it('has the memo’s title and number, its version, Download, and the board book’s tools without what only a book needs', async () => {
    server.use(...handlers([]))
    const { container } = await openPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /^Term loan, Delta Textiles · .?CR\/2026\/0142.?$/,
    )
    expect(screen.getByRole('link', { name: 'Back to the memo' })).toHaveAttribute('href', '/memos/m1')
    expect(screen.getByRole('button', { name: 'Version 2, current' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      '/api/v1/files/f1/versions/v2/content',
    )
    for (const name of ['Search', 'Highlight', 'Note', 'Draw', 'Notes', 'Fit width']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    for (const name of ['Bookmarks', 'What changed', 'Print', 'Share']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(await screen.findByText('1 / 4')).toBeInTheDocument()
    expect(opened.urls).toEqual(['/api/v1/files/f1/versions/v2/renditions/pdf'])
    await expectNoA11yViolations(container)
  }, 20_000)

  it('lists the reader’s own marks: only they see them, drawings stay private, one was sent, and some are on version 1', async () => {
    server.use(...handlers([mark({}), HIGHLIGHT, DRAWING, OLDER]))
    const { user, container } = await openPage()
    await user.click(screen.getByRole('button', { name: 'Notes' }))
    const panel = await screen.findByRole('region', { name: 'Notes' })
    expect(panel).toHaveTextContent('Only you see these. When you decide, you choose which comments to send.')
    expect(within(panel).queryByRole('tab')).not.toBeInTheDocument()
    const first = within(panel).getByRole('region', { name: 'Page 1' })
    expect(
      within(first)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      'NotePlease add the 2025 accounts.',
      'HighlightSent“Security cover is 104%”When was the new valuation done?',
    ])
    expect(within(panel).getByRole('region', { name: 'Page 2' })).toHaveTextContent(
      'DrawingDrawings always stay private.',
    )
    await expectNoA11yViolations(container)

    // A mark's card has nothing to share; a sent one says what changing it does.
    await user.click(within(first).getByRole('button', { name: /^Highlight/ }))
    const card = await screen.findByRole('dialog', { name: 'Your highlight · page 1' })
    expect(card).toHaveTextContent('Only you see this mark: changing it does not change what was sent.')
    expect(within(card).queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Version 1 (1 note)' }))
    expect(await screen.findByText('This is version 1. The current version is version 2.')).toBeInTheDocument()
    expect(opened.urls.at(-1)).toBe('/api/v1/files/f1/versions/v1/renditions/pdf')
  }, 20_000)

  it('saves a note on the version open, in words the memo’s endpoint takes', async () => {
    const batches: MemoMarkOpRequest[][] = []
    server.use(...handlers([], batches))
    const { user } = await openPage()
    await user.click(screen.getByRole('button', { name: 'Note' }))
    await user.click(await screen.findByRole('button', { name: 'Add without a mouse' }))
    await user.click(await screen.findByRole('button', { name: /^New note at the top right of page 1/ }))
    await user.type(await screen.findByRole('textbox', { name: 'Your note' }), 'Ask for the valuation')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(batches).toHaveLength(1)
    })
    const op = batches[0]?.[0] as Record<string, unknown>
    expect(op).toMatchObject({ kind: 'CREATE', versionId: 'v2', page: 1, type: 'NOTE', text: 'Ask for the valuation' })
    expect(op.markId).toEqual(expect.any(String))
    // Nothing of the board book's shape goes along.
    expect(Object.keys(op)).not.toEqual(expect.arrayContaining(['annotationId']))
    expect(Object.keys(op)).not.toEqual(expect.arrayContaining(['copyId']))
  }, 20_000)

  it('compares versions from the version menu, and offers Download for a version that cannot be shown', async () => {
    server.use(
      http.get(`${API}/files/f1/versions/v1/renditions`, () => HttpResponse.json({ preview: 'NONE', renditions: [] })),
      ...handlers([]),
    )
    const { user } = await openPage()
    await user.click(screen.getByRole('button', { name: 'Version 2, current' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Compare versions' }))
    const compare = await screen.findByRole('dialog', { name: 'Compare versions' })
    await user.click(within(compare).getByRole('button', { name: 'Close' }))

    await user.click(await screen.findByRole('button', { name: 'Version 2, current' }))
    await user.click(await screen.findByRole('menuitemradio', { name: /^Version 1/ }))
    expect(await screen.findByText('This version cannot be shown here. Download it to open it.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    // Without pages there is nothing to mark.
    expect(screen.queryByRole('group', { name: 'Mark the page' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      '/api/v1/files/f1/versions/v1/content',
    )
  }, 20_000)

  it('searches the document’s own words in the browser', async () => {
    server.use(...handlers([]))
    const { user } = await openPage()
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await user.type(await screen.findByRole('searchbox', { name: 'Search this document' }), 'cover is{Enter}')
    const results = await screen.findByRole('list', { name: 'Results' })
    expect(within(results).getByRole('button')).toHaveTextContent('Page 2…Security cover is 104%')
    await user.click(within(results).getByRole('button'))
    expect(await screen.findByText('2 / 4')).toBeInTheDocument()
  }, 20_000)

  it('opens at a comment sent with a decision: whose it is, on its version and page, and nothing to change', async () => {
    const notes = {
      canWrite: true,
      entries: [
        {
          id: 'n1',
          kind: 'REMARK',
          author: { id: 'u9', name: 'Farhana Rahman' },
          createdAt: '2026-12-16T08:10:00Z',
          comments: [
            {
              id: 'k1',
              versionId: 'v1',
              version: 1,
              page: 3,
              type: 'HIGHLIGHT',
              colour: 'YELLOW',
              rects: [[1000, 1000, 4000, 200]],
              quote: 'Security cover is 104%',
              text: 'When was the new valuation done?',
            },
          ],
        },
      ],
    } as unknown as NoteSheetView
    server.use(
      ...handlers([]),
      http.get(`${API}/memos/m1/notes`, () => HttpResponse.json(notes)),
    )
    await openPage('&comment=k1')
    const card = await screen.findByRole('dialog', { name: 'Farhana Rahman · page 3' })
    expect(card).toHaveTextContent('“Security cover is 104%”')
    expect(card).toHaveTextContent('When was the new valuation done?')
    expect(card).toHaveTextContent('It is part of the memo’s permanent record and cannot be changed.')
    expect(within(card).getAllByRole('button')).toHaveLength(1)
    expect(opened.urls).toEqual(['/api/v1/files/f1/versions/v1/renditions/pdf'])
    expect(await screen.findByText('3 / 4')).toBeInTheDocument()
  }, 20_000)

  it('says so when the comment asked for is not on the memo', async () => {
    server.use(
      ...handlers([]),
      http.get(`${API}/memos/m1/notes`, () => HttpResponse.json<NoteSheetView>({ canWrite: true, entries: [] })),
    )
    await openPage('&comment=gone')
    expect(screen.getByText('That comment could not be found on this memo.')).toBeInTheDocument()
  }, 20_000)

  it('on a phone has the number, four buttons at the bottom, and the rest under More', async () => {
    media.phone = true
    server.use(...handlers([]))
    const user = userEvent.setup()
    const { container } = renderRoute('/memos/m1/document?mode=view')
    const bar = await screen.findByRole('toolbar', { name: 'Reading and marking' }, { timeout: 10_000 })
    await within(bar).findByRole('button', { name: 'Mark up' }, { timeout: 10_000 })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Search', 'Mark up', 'Notes', 'More'])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^.?CR\/2026\/0142.?$/)
    await user.click(within(bar).getByRole('button', { name: 'More' }))
    const more = await screen.findByRole('region', { name: 'More' })
    expect(
      within(more)
        .getAllByRole('button')
        .slice(1)
        .map((b) => b.textContent),
    ).toEqual(['VersionsVersion 2, current', 'Compare versions', 'Download', 'About this document'])
    await expectNoA11yViolations(container)
  }, 20_000)
})
