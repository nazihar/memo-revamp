import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type {
  AttachmentView,
  ClassificationLevel,
  EditSessionView,
  FileVersionView,
  FileView,
  HistoryRound,
  MemoView,
  OpenEditorRequest,
  OpenEditorResponse,
  VersionComparison,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const memo: MemoView = {
  origin: 'NATIVE',
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: null,
  numberedWhen: 'ON_SUBMIT',
  subject: 'Branch refurbishment',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c0', rank: 0, name: 'Internal' },
  status: 'DRAFT',
  initiator: { id: 'u1', name: 'Alice Author' },
  document: {
    fileId: 'f1',
    fileVersion: 2,
    versionId: 'v2',
    number: 2,
    name: 'refurbishment.docx',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-11-10T08:00:00Z',
  },
  route: [],
  round: 0,
  holders: [],
  sendBackTargets: [],
  allowedActions: ['EDIT', 'UPLOAD_DOCUMENT', 'EDIT_ROUTE', 'SUBMIT', 'DISCARD'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-10T08:00:00Z',
  version: 3,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: true,
  coauthors: [{ id: 'u2', name: 'Bob Builder' }],
  rendition: 'NONE',
}

const attachments: AttachmentView[] = [
  {
    id: 'a1',
    restricted: false,
    position: 0,
    fileId: 'fa1',
    title: 'quotation.pdf',
    mediaType: 'application/pdf',
    sizeBytes: 250_000,
    versionId: 'va1',
    versionNumber: 1,
    version: 0,
  },
  { id: 'a2', restricted: true, position: 1 },
]

function handlers(view: MemoView = memo) {
  return [
    sessionHandler(signedInSession()),
    accessHandler(['memo.create']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>([])),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/attachments`, () => HttpResponse.json<AttachmentView[]>(attachments)),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>([
        { id: 'c0', name: 'Internal', rank: 0 } as ClassificationLevel,
        { id: 'c1', name: 'Confidential', rank: 1 } as ClassificationLevel,
      ]),
    ),
  ]
}

describe('memo attachments, comparison and co-authors (Phase 3 E02 T7)', () => {
  it('lists attachments, a restricted one without details, and reclassifies one behind its version', async () => {
    const user = userEvent.setup()
    const patches: { body: unknown; ifMatch: string | null }[] = []
    server.use(...handlers())
    server.use(
      // Cleared for Confidential, so it may classify an attachment there.
      http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
        HttpResponse.json({
          permissions: [{ key: 'memo.create', tenantWide: true, scopeUnitIds: [] }],
          clearance: { rank: 1, name: 'Confidential' },
        }),
      ),
      http.patch(`${API_ORIGIN}/api/v1/memos/m1/attachments/a1`, async ({ request }) => {
        patches.push({ body: await request.json(), ifMatch: request.headers.get('If-Match') })
        return HttpResponse.json<AttachmentView>({ ...attachments[0]!, version: 1 })
      }),
    )
    // On a draft the attachments are a row of More options, opened in a dialog (the Draft board, 2026-12-13).
    const { container } = renderRoute('/memos/m1')

    await user.click(await screen.findByRole('button', { name: /^More options/ }, { timeout: 5000 }))
    const more = screen.getByRole('region', { name: /^More options/ })
    expect(await within(more).findByText('2 files')).toBeInTheDocument()
    await user.click(within(more).getByRole('button', { name: 'Add file' }))
    const section = await screen.findByRole('dialog', { name: 'Attachments' })
    expect(await within(section).findByText('quotation.pdf')).toBeInTheDocument()
    expect(within(section).getByText('Restricted attachment')).toBeInTheDocument()
    await user.click(within(section).getByRole('combobox', { name: 'Classification of quotation.pdf' }))
    await user.click(await screen.findByRole('option', { name: 'Confidential' }))
    await waitFor(() => {
      expect(patches).toEqual([{ body: { classificationId: 'c1' }, ifMatch: '"0"' }])
    })
    await expectNoA11yViolations(container)
  }, 20_000)

  it('compares two versions side by side, with removed and added words marked', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/files/f1/compare`, () =>
        HttpResponse.json<VersionComparison>({
          from: {
            number: 1,
            versionId: 'v1',
            name: 'refurbishment.docx',
            sha256: 'b'.repeat(64),
            uploadedAt: '2026-11-09T08:00:00Z',
            uploadedBy: { id: 'u1', name: 'Alice Author' },
            state: 'DONE',
            truncated: false,
            text: 'Budget 2 million\nThree branches',
          },
          to: {
            number: 2,
            versionId: 'v2',
            name: 'refurbishment.docx',
            sha256: 'a'.repeat(64),
            uploadedAt: '2026-11-10T08:00:00Z',
            uploadedBy: { id: 'u2', name: 'Bob Builder' },
            state: 'DONE',
            truncated: false,
            text: 'Budget 3 million\nThree branches',
          },
        }),
      ),
    )
    const { container } = renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'Compare versions' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Compare versions' })
    expect(await within(dialog).findByText('1 change')).toBeInTheDocument()
    expect(within(dialog).getByText('2', { selector: 'del' })).toBeInTheDocument()
    expect(within(dialog).getByText('3', { selector: 'ins' })).toBeInTheDocument()
    expect(
      within(dialog).getByRole('columnheader', { name: /Version 2 · refurbishment.docx · Bob Builder/ }),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('the initiator removes a co-author', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(...handlers())
    server.use(
      sessionHandler({ ...signedInSession(), user: { ...signedInSession().user!, id: 'u1' } }),
      http.put(`${API_ORIGIN}/api/v1/memos/m1/coauthors`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<MemoView>({ ...memo, coauthors: [] })
      }),
    )
    renderRoute('/memos/m1')
    // On a draft the co-authors are listed in their row of More options, each with Remove for the initiator.
    await user.click(await screen.findByRole('button', { name: /^More options/ }, { timeout: 5000 }))
    const more = screen.getByRole('region', { name: /^More options/ })
    await user.click(within(more).getByRole('button', { name: 'Remove Bob Builder' }))
    await waitFor(() => {
      expect(bodies).toEqual([{ userIds: [] }])
    })
    expect(await within(more).findByText('Nobody. Co-authors can edit the draft with you.')).toBeInTheDocument()
    expect(within(more).queryByRole('button', { name: 'Remove Bob Builder' })).not.toBeInTheDocument()
  }, 20_000)
})

describe('the document page (Phase 3 E02 T5; redesign E05 T9, the Document board)', () => {
  const script = '/office/web-apps/apps/api/documents/api.js'
  const editors: { config: object; destroyed: boolean }[] = []
  const numbered: MemoView = { ...memo, reference: 'M-2026-00042' }
  const editable: MemoView = { ...numbered, allowedActions: ['UPLOAD_DOCUMENT', 'EDIT_DOCUMENT', 'VIEW_DOCUMENT'] }

  /** The document server's script is not loaded in tests: stand in for its global, as if it had loaded. */
  function fakeEditorScript() {
    const tag = document.createElement('script')
    tag.dataset.editor = script
    document.head.append(tag)
    window.DocsAPI = {
      DocEditor: class {
        entry: { config: object; destroyed: boolean }
        constructor(_element: string, config: object) {
          this.entry = { config, destroyed: false }
          editors.push(this.entry)
        }
        destroyEditor() {
          this.entry.destroyed = true
        }
      },
    }
  }

  function editorHandlers(state: EditSessionView['state'], opens: OpenEditorRequest[] = []) {
    return [
      http.post(`${API_ORIGIN}/api/v1/files/f1/edit-sessions`, async ({ request }) => {
        const body = (await request.json()) as OpenEditorRequest
        opens.push(body)
        return HttpResponse.json<OpenEditorResponse>({
          sessionId: 's1',
          scriptUrl: script,
          config: { document: { key: 'mKEY' }, editorConfig: { mode: body.mode === 'EDIT' ? 'edit' : 'view' } },
        })
      }),
      http.get(`${API_ORIGIN}/api/v1/edit-sessions/s1`, () =>
        HttpResponse.json<EditSessionView>({ id: 's1', state, reason: state === 'FAILED' ? 'LOCKED' : null }),
      ),
    ]
  }

  const versionOf = (number: number, uploadedAt: string): FileVersionView => ({
    fileId: 'f1',
    versionId: `v${String(number)}`,
    number,
    name: 'refurbishment.docx',
    mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt,
  })
  const fileHandler = http.get(`${API_ORIGIN}/api/v1/files/f1`, () =>
    HttpResponse.json<FileView>({
      id: 'f1',
      purpose: 'memo.document',
      ownerId: 'm1',
      version: 2,
      versionCount: 2,
      versions: [versionOf(2, '2026-11-10T08:00:00Z'), versionOf(1, '2026-11-04T08:00:00Z')],
    }),
  )

  it('edits with the save status and the note, and Done waits for the save before going back', async () => {
    const user = userEvent.setup()
    fakeEditorScript()
    server.use(...handlers(editable), ...editorHandlers('SAVED'))
    const { container } = renderRoute('/memos/m1/document?mode=edit')

    expect(
      await screen.findByRole('heading', { level: 1, name: /^Editing .?M-2026-00042.?$/ }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('refurbishment.docx · version 2 · your changes become version 3')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(
      'Changes save on their own. Closing saves them as version 3. The memo cannot be submitted while the document is open here.',
    )
    await vi.waitFor(() => {
      expect(editors.at(-1)?.config).toMatchObject({ editorConfig: { mode: 'edit' } })
    })
    expect(await screen.findByText('All changes saved')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('link', { name: 'Back to the memo' })).toHaveAttribute('href', '/memos/m1')
    // Reading only: no version list or download while editing.
    expect(screen.queryByRole('combobox', { name: 'Version' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Download' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Branch refurbishment' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(editors.at(-1)?.destroyed).toBe(true)
  }, 20_000)

  it('takes the whole window, and the note goes away with Got it and stays behind ⓘ', async () => {
    const user = userEvent.setup()
    fakeEditorScript()
    server.use(...handlers(editable), ...editorHandlers('SAVED'))
    const { container } = renderRoute('/memos/m1/document?mode=edit')

    await screen.findByRole('heading', { level: 1, name: /^Editing/ }, { timeout: 5000 })
    await screen.findByText('All changes saved')
    // No sidebar and no top bar: the page's own bar, then the editor (the Document board, 2026-12-12).
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }))

    await user.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    expect(localStorage.getItem('memo.editorNote')).toBe('hidden')
    await user.click(screen.getByRole('button', { name: 'About saving' }))
    expect(await screen.findByText(/^Changes save on their own\. Closing saves them as version 3\./)).toBeVisible()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('says so when the save could not land, from Back to the memo too', async () => {
    const user = userEvent.setup()
    fakeEditorScript()
    server.use(...handlers(editable), ...editorHandlers('FAILED'))
    renderRoute('/memos/m1/document?mode=edit')

    await screen.findByRole('heading', { level: 1, name: /^Editing/ }, { timeout: 5000 })
    await screen.findByText('All changes saved')
    await user.click(screen.getByRole('link', { name: 'Back to the memo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your changes could not be saved')
    // Still here: the person reads why before going back.
    expect(screen.getByRole('heading', { level: 1, name: /^Editing/ })).toBeInTheDocument()
  }, 20_000)

  it('says when the editor could not be opened, with Try again and Download', async () => {
    const user = userEvent.setup()
    fakeEditorScript()
    let opens = 0
    server.use(
      // First, so it answers before the editor's own handler; the second try falls through to that.
      http.post(`${API_ORIGIN}/api/v1/files/f1/edit-sessions`, () => {
        opens += 1
        return opens === 1 ? HttpResponse.json({ status: 503 }, { status: 503 }) : undefined
      }),
      ...handlers(editable),
      ...editorHandlers('SAVED'),
    )
    const { container } = renderRoute('/memos/m1/document?mode=edit')

    const failed = await screen.findByRole('alert', {}, { timeout: 5000 })
    expect(failed).toHaveTextContent('The editor could not be opened.')
    expect(failed).toHaveTextContent(
      'Your document is safe. Try again, or download it and upload a new version from the memo page.',
    )
    expect(within(failed).getByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      '/api/v1/files/f1/versions/v2/content',
    )
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(failed).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('All changes saved')).toBeInTheDocument()
    expect(opens).toBe(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  }, 20_000)

  it('reads a version from the list, compares versions and downloads the one shown', async () => {
    const user = userEvent.setup()
    fakeEditorScript()
    const opens: OpenEditorRequest[] = []
    server.use(
      ...handlers({ ...numbered, status: 'IN_REVIEW', allowedActions: ['VIEW_DOCUMENT'] }),
      ...editorHandlers('SAVED', opens),
      fileHandler,
      http.get(`${API_ORIGIN}/api/v1/files/f1/versions/v1/renditions`, () => HttpResponse.json({ preview: 'PENDING' })),
    )
    const { container } = renderRoute('/memos/m1/document?mode=view')

    expect(
      await screen.findByRole('heading', { level: 1, name: /^Reading .?M-2026-00042.?$/ }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(await screen.findByText('refurbishment.docx · version 2 of 2')).toBeInTheDocument()
    const version = await screen.findByRole('combobox', { name: 'Version' })
    expect(version).toHaveTextContent('2 · Nov 10 (current)')
    const download = () => screen.getByRole('link', { name: 'Download' })
    expect(download()).toHaveAttribute('href', '/api/v1/files/f1/versions/v2/content')
    await vi.waitFor(() => {
      expect(opens).toMatchObject([{ mode: 'VIEW' }])
    })
    // Reading has no save to wait for.
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(version)
    await user.click(await screen.findByRole('option', { name: '1 · Nov 4' }))
    expect(await screen.findByText('refurbishment.docx · version 1 of 2')).toBeInTheDocument()
    expect(
      await screen.findByText(
        'This version is still being prepared for reading. Try again in a moment, or download it.',
      ),
    ).toBeInTheDocument()
    expect(download()).toHaveAttribute('href', '/api/v1/files/f1/versions/v1/content')

    await user.click(screen.getByRole('button', { name: 'Compare versions' }))
    expect(await screen.findByRole('dialog', { name: 'Compare versions' })).toBeInTheDocument()
  }, 20_000)
})

describe('the memo’s parts (redesign E05 T17)', () => {
  const inReview: MemoView = {
    ...memo,
    reference: 'CR/2026/0142',
    status: 'IN_REVIEW',
    round: 1,
    allowedActions: ['VIEW_DOCUMENT'],
    counts: { notes: 0, noteRounds: 0, attachments: 3, links: 0 },
    submittedAt: '2026-11-11T09:00:00Z',
  }
  const three: AttachmentView[] = [
    attachments[0]!,
    {
      id: 'a3',
      restricted: false,
      position: 1,
      fileId: 'fa3',
      title: 'site-photo.jpg',
      mediaType: 'image/jpeg',
      sizeBytes: 1_887_437,
      versionId: 'va3',
      versionNumber: 1,
      version: 0,
      addedAt: '2026-11-12T10:00:00Z',
    },
    { id: 'a2', restricted: true, position: 2 },
  ]
  const history: HistoryRound[] = [
    {
      round: 1,
      current: true,
      actions: [
        {
          seq: 1,
          kind: 'SUBMIT',
          actor: { id: 'u1', name: 'Alice Author' },
          documentNumber: 2,
          occurredAt: '2026-11-11T09:00:00Z',
          to: [],
          details: {},
        },
        {
          seq: 2,
          kind: 'APPROVE',
          actor: { id: 'u3', name: 'Carol Chief' },
          actingFor: { id: 'u4', name: 'Dan Director' },
          step: 'Head of Credit',
          occurredAt: '2026-11-12T11:00:00Z',
          to: [],
          details: {},
        },
      ],
    },
  ]

  function partHandlers() {
    return [
      // Before the shared handlers, so these answer first.
      http.get(`${API_ORIGIN}/api/v1/memos/m1/attachments`, () => HttpResponse.json<AttachmentView[]>(three)),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>(history)),
      ...handlers(inReview),
    ]
  }

  it('counts the tabs, and says what an empty one will hold', async () => {
    const user = userEvent.setup()
    server.use(...partHandlers())
    const { container } = renderRoute('/memos/m1')

    const tabs = await screen.findByRole('tablist', {}, { timeout: 5000 })
    expect(within(tabs).getByRole('tab', { name: 'Attachments 3' })).toBeInTheDocument()
    // No count where there is nothing.
    await user.click(within(tabs).getByRole('tab', { name: 'Linked memos' }))
    expect(
      await screen.findByText(
        'Memos this one refers to, follows up or supersedes appear here, and memos that refer to it.',
      ),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('lists each file with its kind, size and version, or when it was added after submission', async () => {
    server.use(...partHandlers())
    const { container } = renderRoute('/memos/m1?tab=attachments')

    const section = await screen.findByRole('region', { name: 'Attachments' }, { timeout: 5000 })
    expect(await within(section).findByText('PDF · 244 KB · version 1')).toBeInTheDocument()
    expect(within(section).getByText('Image · 1.8 MB · added Nov 12, 2026')).toBeInTheDocument()
    expect(within(section).getByText('Restricted attachment')).toBeInTheDocument()
    expect(within(section).getByText('Classified above your clearance.')).toBeInTheDocument()
    // Reading only: no upload, no classification, no removal.
    expect(within(section).queryByLabelText('Add an attachment')).not.toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'Download quotation.pdf' })).toHaveAttribute(
      'href',
      '/api/v1/files/fa1/versions/va1/content',
    )
    await expectNoA11yViolations(container)
  }, 20_000)

  it('says why a file cannot be previewed, or that its preview could not be shown', async () => {
    const user = userEvent.setup()
    server.use(
      ...partHandlers(),
      http.get(`${API_ORIGIN}/api/v1/files/fa1/versions/va1/renditions`, () => HttpResponse.json({ preview: 'NONE' })),
      http.get(`${API_ORIGIN}/api/v1/files/fa3/versions/va3/renditions`, () =>
        HttpResponse.json({ status: 500 }, { status: 500 }),
      ),
    )
    renderRoute('/memos/m1?tab=attachments')

    const section = await screen.findByRole('region', { name: 'Attachments' }, { timeout: 5000 })
    await user.click(await within(section).findByRole('button', { name: 'Preview quotation.pdf' }))
    let dialog = await screen.findByRole('dialog', { name: 'quotation.pdf' })
    expect(
      await within(dialog).findByText('This file cannot be previewed. Download it to open it.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      '/api/v1/files/fa1/versions/va1/content',
    )
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await user.click(within(section).getByRole('button', { name: 'Preview site-photo.jpg' }))
    dialog = await screen.findByRole('dialog', { name: 'site-photo.jpg' })
    expect(await within(dialog).findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'The preview could not be shown. Download the file to open it.',
    )
  }, 20_000)

  it('shows the history, newest first, ending with the draft’s creation', async () => {
    // In review the approvals or the timeline replace the History tab (the Memo and Sent boards); a returned memo read
    // by someone other than its authors still has it.
    const returnedHistory: HistoryRound[] = [
      {
        ...history[0]!,
        actions: [
          ...history[0]!.actions,
          {
            seq: 3,
            kind: 'RETURN',
            actor: { id: 'u4', name: 'Dan Director' },
            step: 'Managing Director',
            occurredAt: '2026-11-13T09:00:00Z',
            to: [{ id: 'u1', name: 'Alice Author' }],
            details: {},
          },
        ],
      },
    ]
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>(returnedHistory)),
      ...handlers({ ...inReview, status: 'RETURNED' }),
    )
    const { container } = renderRoute('/memos/m1?tab=history')

    const section = await screen.findByRole('region', { name: 'History' }, { timeout: 5000 })
    const rows = await within(section).findAllByRole('listitem')
    expect(rows.map((r) => r.textContent.replace(/^.*?(?=Dan|Carol|Alice)/, ''))).toEqual([
      'Dan Director Returned · Managing Director · to Alice AuthorRound 1',
      'Carol Chief Approved · for Dan Director · Head of CreditRound 1',
      'Alice Author Submitted · document version 2Round 1',
      'Alice Author Created the draft',
    ])
    await expectNoA11yViolations(container)
  }, 20_000)
})
