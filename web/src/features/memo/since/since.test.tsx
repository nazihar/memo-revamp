import { focusManager, useQuery } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { StrictMode } from 'react'
import { describe, expect, it } from 'vitest'
import { listMyTasksOptions } from '@/api/generated/@tanstack/react-query.gen'
import type {
  HistoryRound,
  InboxPage,
  MemoView,
  MemoVisitView,
  NoteEntryView,
  VersionComparison,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { compareTexts } from '../version-diff'
import { SinceCard } from './SinceCard'

const me = signedInSession().user!.id
const tanvir = { id: 'u1', name: 'Tanvir Ahmed' }
const mahmud = { id: 'u3', name: 'Mahmud Karim' }
const sadia = { id: 'u4', name: 'Sadia Islam' }

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  progress: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  id: 'm1',
  reference: 'CR/2026/0142',
  subject: 'Credit line renewal for Meghna Agro',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: tanvir,
  route: [{ ordinal: 1, approver: { id: me, name: 'Nadia Karim' } }],
  round: 2,
  holders: [{ id: me, name: 'Nadia Karim' }],
  myTask: { id: 'k1', role: 'DECIDE', waiting: false, shared: false, stepName: 'Head of Credit review' },
  sendBackTargets: [],
  allowedActions: ['APPROVE', 'RETURN', 'REJECT'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-14T16:05:00Z',
  version: 4,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
}

/** Returned on 10 Nov with a remark; since then: a resubmission, version 3, two attachments (one restricted), notes. */
const returned: MemoVisitView = {
  previousSeenAt: '2026-11-10T09:30:30Z',
  changes: {
    mine: { kind: 'RETURN', at: '2026-11-10T09:30:00Z', remark: 'Please attach a collateral valuation.' },
    resubmissions: [{ by: tanvir, at: '2026-11-14T16:05:00Z', remark: 'Added the revised valuation as requested.' }],
    decisions: [
      { by: mahmud, kind: 'RECOMMEND', at: '2026-11-15T10:00:00Z' },
      { by: sadia, kind: 'RECOMMEND', at: '2026-11-15T11:00:00Z' },
    ],
    document: { fileId: 'f1', from: 1, to: 3 },
    attachments: [{ id: 'a1', title: 'Panel valuation report, October 2026.pdf' }],
    restrictedAttachments: 1,
    notes: { count: 3, authors: [tanvir, mahmud, sadia] },
  },
}

const older = 'Facility: BDT 50 million\nTenor: 12 months\nCollateral: land'
const newer = 'Facility: BDT 60 million\nTenor: 12 months\nCollateral: land and valuation'
const comparison: VersionComparison = {
  from: {
    name: 'v2.docx',
    number: 2,
    sha256: 'a',
    state: 'DONE',
    text: older,
    truncated: false,
    uploadedAt: '2026-11-09T08:00:00Z',
    versionId: 'v2',
  },
  to: {
    name: 'v3.docx',
    number: 3,
    sha256: 'b',
    state: 'DONE',
    text: newer,
    truncated: false,
    uploadedAt: '2026-11-14T16:02:00Z',
    versionId: 'v3',
  },
}

const body = (text: string) =>
  ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }) as never

const note = (id: string, author: { id: string; name: string }, createdAt: string, text: string): NoteEntryView => ({
  id,
  kind: 'COMMENT',
  round: 2,
  author,
  body: body(text),
  text,
  createdAt,
  correctedBy: [],
  attachments: [],
  readableMemos: [],
  canCorrect: false,
  comments: [],
})

const notes: NoteEntryView[] = [
  note('n1', mahmud, '2026-11-09T12:00:00Z', 'Read before the return.'),
  note('n2', mahmud, '2026-11-15T10:00:00Z', 'Recommended, the valuation is fine.'),
  note('n3', { id: me, name: 'Nadia Karim' }, '2026-11-15T12:00:00Z', 'My own note.'),
]

/** The memo page's reads, with [visit] as the visit's answer (or a status); the visits' bodies are collected. */
function handlers(visit: MemoVisitView | number, visits: unknown[] = []) {
  const history: HistoryRound[] = [{ round: 2, current: true, reminders: [], actions: [] }]
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: false }),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(memo)),
    http.post(`${API_ORIGIN}/api/v1/memos/m1/visits`, async ({ request }) => {
      visits.push(await request.json())
      return typeof visit === 'number'
        ? HttpResponse.json({ title: 'Internal error' }, { status: visit })
        : HttpResponse.json<MemoVisitView>(visit)
    }),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/files/f1/compare`, () => HttpResponse.json(comparison)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>(history)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: notes, canWrite: true })),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/attachments`, () => HttpResponse.json([])),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: memo.version }),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/shares`, () => HttpResponse.json([])),
  ]
}

const heading = () => screen.findByRole('heading', { level: 1, name: 'Credit line renewal for Meghna Agro' })

describe('since you last looked (redesign E05 T14)', () => {
  it('lists what others changed since the last look, as design §9.2 says', async () => {
    const user = userEvent.setup()
    server.use(...handlers(returned))
    const { container, router } = renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()

    const card = await screen.findByRole('region', { name: 'Since you last looked' })
    expect(within(card).getByText('10 Nov 2026, when you returned it')).toBeInTheDocument()
    expect(
      within(card)
        .getByText(/^You asked: /)
        .closest('p'),
    ).toHaveTextContent(/^You asked: “.?Please attach a collateral valuation\..?”$/)
    const lines = within(card).getAllByRole('listitem')
    expect(lines.map((l) => l.textContent)).toEqual([
      expect.stringMatching(
        /^Resubmitted by .?Tanvir Ahmed.? · .?14 Nov 2026, \d{1,2}:\d{2}.*“.?Added the revised valuation as requested\..?”$/,
      ),
      expect.stringMatching(/^Document: version 1 → version 3/),
      'Attachment addedPanel valuation report, October 2026.pdfPreview',
      '1 restricted attachment added',
      '3 new notesMahmud Karim and Sadia Islam recommended itRead',
    ])
    // The count is Compare's own.
    const changes = compareTexts(older, newer).changes
    expect(changes).toBe(2)
    expect(await within(lines[1]!).findByText('2 changes')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Compare version 1 with version 3' })).toBeInTheDocument()
    expect(
      within(card).getByRole('button', { name: 'Preview Panel valuation report, October 2026.pdf' }),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // Compare opens on the two versions of the line.
    await user.click(within(card).getByRole('button', { name: 'Compare version 1 with version 3' }))
    const dialog = await screen.findByRole('dialog', { name: 'Compare versions' })
    expect(within(dialog).getByRole('combobox', { name: 'Older version' })).toHaveTextContent(/^1$/)
    expect(within(dialog).getByRole('combobox', { name: 'Newer version' })).toHaveTextContent(/^3$/)
    await user.keyboard('{Escape}')

    // Read opens the note sheet, where what others wrote since carries "New".
    await user.click(within(card).getByRole('button', { name: 'Read the new notes' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'notes' })
    })
    expect(screen.getByRole('tab', { name: 'Note sheet' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('New')).toBeInTheDocument()
  })

  it('tags only notes by others written after the previous visit as New', async () => {
    server.use(...handlers(returned))
    renderRoute('/memos/m1?tab=notes')
    expect(await heading()).toBeInTheDocument()
    const after = (await screen.findByText('Recommended, the valuation is fine.')).closest('article')!
    await waitFor(() => {
      expect(within(after).getByText('New')).toBeInTheDocument()
    })
    const before = screen.getByText('Read before the return.').closest('article')!
    expect(within(before).queryByText('New')).not.toBeInTheDocument()
    const own = screen.getByText('My own note.').closest('article')!
    expect(within(own).queryByText('New')).not.toBeInTheDocument()
  })

  it('keeps the card and makes no new visit when the window regains focus', async () => {
    const visits: unknown[] = []
    server.use(...handlers(returned, visits))
    renderRoute('/memos/m1')
    expect(await screen.findByRole('region', { name: 'Since you last looked' })).toBeInTheDocument()

    act(() => {
      focusManager.setFocused(false)
    })
    act(() => {
      focusManager.setFocused(true)
    })
    // Give a refetch the chance it must not take.
    await new Promise((resolve) => setTimeout(resolve, 50))
    act(() => {
      focusManager.setFocused(undefined)
    })
    expect(screen.getByRole('region', { name: 'Since you last looked' })).toBeInTheDocument()
    expect(visits).toHaveLength(1)
  })

  it('shows no card, no New tag and no error when the visit fails', async () => {
    const visits: unknown[] = []
    server.use(...handlers(500, visits))
    renderRoute('/memos/m1?tab=notes')
    expect(await heading()).toBeInTheDocument()
    expect(await screen.findByText('Recommended, the valuation is fine.')).toBeInTheDocument()
    await waitFor(() => {
      expect(visits).toHaveLength(1)
    })
    expect(screen.queryByText('New')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Since you last looked' })).not.toBeInTheDocument()
  })

  it('shows nothing on the page on a first visit, or when nothing changed', async () => {
    server.use(...handlers({ previousSeenAt: '2026-11-10T09:30:30Z' }))
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    expect(await screen.findByRole('tab', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Since you last looked' })).not.toBeInTheDocument()
    expect(screen.queryByText('First time you open it.')).not.toBeInTheDocument()
  })
})

describe('SinceCard, as the reading pane mounts it', () => {
  it('makes one visit for a double mount, with one visit id', async () => {
    const visits: unknown[] = []
    server.use(...handlers(returned, visits))
    renderWithProviders(
      <StrictMode>
        <SinceCard memoId="m1" onRead={() => undefined} />
      </StrictMode>,
    )
    expect(await screen.findByRole('region', { name: 'Since you last looked' })).toBeInTheDocument()
    expect(visits).toHaveLength(1)
    expect((visits[0] as { visitId: string }).visitId).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('reads My tasks again once the visit has answered, so its dot clears', async () => {
    let reads = 0
    server.use(
      ...handlers(returned),
      http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, () => {
        reads += 1
        return HttpResponse.json<InboxPage>({ items: [], nextCursor: null })
      }),
    )
    function MyTasks() {
      useQuery(listMyTasksOptions())
      return null
    }
    renderWithProviders(
      <>
        <MyTasks />
        <SinceCard memoId="m1" onRead={() => undefined} />
      </>,
    )
    expect(await screen.findByRole('region', { name: 'Since you last looked' })).toBeInTheDocument()
    await waitFor(() => {
      expect(reads).toBeGreaterThanOrEqual(2)
    })
  })

  it('says "First time you open it." with the reader\'s step when asked to', async () => {
    server.use(...handlers({}))
    const { container } = renderWithProviders(<SinceCard memoId="m1" firstTime />)
    expect(
      await screen.findByText('First time you open it. Head of Credit review: you approve or return it.'),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('names the last look "when you last opened it" when the reader acted earlier than that', async () => {
    server.use(
      ...handlers({
        previousSeenAt: '2026-11-12T08:00:00Z',
        changes: { ...returned.changes!, document: null, attachments: [], restrictedAttachments: 0 },
      }),
    )
    renderWithProviders(<SinceCard memoId="m1" onRead={() => undefined} />)
    const card = await screen.findByRole('region', { name: 'Since you last looked' })
    expect(within(card).getByText('12 Nov 2026, when you last opened it')).toBeInTheDocument()
  })
})
