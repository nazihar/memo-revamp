import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import type {
  ActionReportResponse,
  ActionReportRowResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
  MemoView,
  MyDeclarationsResponse,
  PublishedRevisionResponse,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  memoPapersHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import arMessages from '@/i18n/messages/ar.json'
import { countsLine } from './report-links'

const API = `${API_ORIGIN}/api/v1`

const row = (
  over: Partial<ActionReportRowResponse> & Pick<ActionReportRowResponse, 'actionId' | 'reference' | 'title'>,
) =>
  ({
    sourceLabel: 'BRC 3/2026, item 7',
    owner: 'Head of Treasury',
    dueDate: '2026-11-28',
    originalDueDate: '2026-11-28',
    dueRevisions: 0,
    rag: { colour: 'GREEN', word: 'ON_TRACK' },
    status: 'IN_PROGRESS',
    memos: [],
    canClose: false,
    ...over,
  }) satisfies ActionReportRowResponse

/** BRC 4/2026's report as an officer reads it (flow AO's drawing): two sections that need the meeting first. */
const report: ActionReportResponse = {
  reportId: 'r2',
  meetingId: 'm4',
  forumId: 'f1',
  committee: 'Board Risk Committee',
  meetingLabel: 'BRC 4/2026',
  previousMeetingLabel: 'BRC 3/2026',
  since: '2026-11-10T04:00:00Z',
  revision: 2,
  revisions: [1, 2],
  itemId: 'i3',
  builtAt: '2026-11-28T10:05:00Z',
  more: 2,
  heldBack: 1,
  key: { amberWorkingDays: 10, staleWorkingDays: 20 },
  can: { closeAgreed: false },
  summary:
    'Action taken report: 1 to close, 1 overdue, 1 closed since the last meeting, 1 cancelled since the last meeting',
  sections: [
    {
      section: 'TO_CLOSE',
      count: 1,
      corrections: [],
      rows: [
        row({
          actionId: 'a9',
          reference: 'BRC A9/2026',
          title: 'Revise the liquidity contingency plan',
          holder: 'A. Karim',
          status: 'DONE_PENDING',
          rag: { colour: 'BLUE', word: 'TO_VERIFY' },
          doneAt: '2026-12-02T09:00:00Z',
          latestUpdate: 'Plan revised and approved by ALCO on 1 Dec.',
          latestUpdateAt: '2026-12-02T09:00:00Z',
          // The follow-up memos this reader may read now (the server leaves out the others).
          memos: [
            {
              memoId: 'mm1',
              kind: 'RAISED',
              reference: 'MEMO/2026/0412',
              subject: 'Revised liquidity plan',
              status: 'APPROVED',
            },
            { memoId: 'mm2', kind: 'LINKED', subject: 'Treasury note', status: 'DRAFT' },
          ],
        }),
      ],
    },
    {
      section: 'OVERDUE',
      count: 1,
      corrections: [],
      rows: [
        row({
          actionId: 'a5',
          reference: 'BRC A5/2026',
          title: 'Report the revised collateral valuation',
          dueDate: '2026-10-30',
          originalDueDate: '2026-10-15',
          dueRevisions: 2,
          rag: { colour: 'RED', word: 'OVERDUE' },
        }),
      ],
    },
    { section: 'OPEN', count: 0, corrections: [], rows: [] },
    {
      section: 'CLOSED',
      count: 1,
      corrections: [],
      rows: [
        row({
          actionId: 'a3',
          reference: 'BRC A3/2026',
          title: 'Update the liquidity risk appetite',
          status: 'CLOSED',
          rag: { colour: 'GREY', word: 'CLOSED' },
          closedAt: '2026-11-20T09:00:00Z',
        }),
      ],
    },
    {
      section: 'CANCELLED',
      count: 1,
      corrections: [],
      rows: [
        row({
          actionId: 'a2',
          reference: 'BRC A2/2026',
          title: 'Review the old risk appetite',
          status: 'CANCELLED',
          rag: { colour: 'GREY', word: 'CANCELLED' },
          cancelKind: 'RISK_ACCEPTED',
          cancelReason: 'Superseded by the new risk appetite.',
        }),
      ],
    },
    {
      section: 'CORRECTIONS',
      count: 1,
      corrections: [{ label: 'BRC 2/2026, item 4: the amount read BDT 50 crore', approvedAt: '2026-11-15T09:00:00Z' }],
      rows: [],
    },
  ],
}

function reportHandler(body: ActionReportResponse = report) {
  const asked: (string | null)[] = []
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.get(`${API}/meetings/m4`, () => HttpResponse.json<MeetingResponse>(meeting)),
    http.get(`${API}/meetings/m4/action-report`, ({ request }) => {
      const revision = new URL(request.url).searchParams.get('revision')
      asked.push(revision)
      return HttpResponse.json<ActionReportResponse>(revision === '1' ? { ...body, revision: 1, heldBack: null } : body)
    }),
  )
  return asked
}

describe('the action taken report (Phase 4 E07 T11, flow AO)', () => {
  it('shows the sections that need the meeting first, each reader’s rows in words, and prints as a PDF', async () => {
    reportHandler()
    const { container } = renderRoute('/meetings/m4/action-report')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Action taken report for BRC 4/2026' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Revision 2')).toBeInTheDocument()
    expect(await screen.findByText('Meeting on Dec 12, 2026')).toBeInTheDocument()
    expect(screen.getByText(/^Built Nov 28, 2026, /)).toBeInTheDocument()
    const stands = screen.getByRole('region', { name: 'Where the report stands' })
    expect(stands).toHaveTextContent(/Built when the agenda was published on Nov 28, 2026 at/)
    expect(stands).toHaveTextContent('It does not change. “Since the last meeting” means since BRC 3/2026 began.')
    expect(
      within(screen.getByRole('article'))
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      '1. Proposed to close (1)',
      '2. Overdue (1)',
      '3. Open (0)',
      '4. Closed since the last meeting (1)',
      '5. Cancelled since the last meeting (1)',
      '6. Corrections to earlier minutes (1)',
      'About this report',
      'Key',
    ])
    const toClose = screen.getByRole('region', { name: '1. Proposed to close (1)' })
    expect(toClose).toHaveTextContent('The committee is asked to agree.')
    expect(within(toClose).getByRole('link', { name: 'Revise the liquidity contingency plan' })).toHaveAttribute(
      'href',
      '/actions/a9',
    )
    expect(toClose).toHaveTextContent('Marked done')
    expect(toClose).toHaveTextContent(
      'Owner: Head of Treasury (held by A. Karim) · Done Dec 2, 2026 · BRC 3/2026, item 7',
    )
    expect(toClose).toHaveTextContent('Dec 2, 2026: “Plan revised and approved by ALCO on 1 Dec.”')
    const memos = within(toClose).getByRole('list', { name: 'Follow-up memos, as they stand now' })
    expect(within(memos).getByRole('link', { name: 'MEMO/2026/0412 — Revised liquidity plan' })).toHaveAttribute(
      'href',
      '/memos/mm1',
    )
    expect(within(memos).getByRole('link', { name: 'Treasury note' })).toHaveAttribute('href', '/memos/mm2')
    expect(
      within(memos)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['MEMO/2026/0412 — Revised liquidity planApproved', 'Treasury noteDraft'])
    const overdue = screen.getByRole('region', { name: '2. Overdue (1)' })
    expect(overdue).toHaveTextContent('due Oct 30, 2026 (originally Oct 15, 2026, revised twice)')
    expect(overdue).toHaveTextContent('Overdue')
    expect(screen.getByRole('region', { name: '3. Open (0)' })).toHaveTextContent('None.')
    expect(screen.getByRole('region', { name: '4. Closed since the last meeting (1)' })).toHaveTextContent(
      'For noting.',
    )
    const cancelled = screen.getByRole('region', { name: '5. Cancelled since the last meeting (1)' })
    expect(cancelled).toHaveTextContent('For noting.')
    expect(cancelled).toHaveTextContent('Cancelled: risk accepted')
    expect(cancelled).toHaveTextContent('“Superseded by the new risk appetite.”')
    expect(screen.getByRole('region', { name: /^6\. Corrections/ })).toHaveTextContent(
      'BRC 2/2026, item 4: the amount read BDT 50 crore (approved November 15, 2026)',
    )
    expect(screen.getByText('And 2 more open actions: see the committee’s tracker.')).toBeInTheDocument()
    // About this report: the meeting and committee as links, the other revisions, when it was built, since, held back.
    const about = screen.getByRole('region', { name: 'About this report' })
    expect(within(about).getByRole('link', { name: 'BRC 4/2026' })).toHaveAttribute('href', '/meetings/m4')
    expect(within(about).getByRole('link', { name: 'Board Risk Committee' })).toHaveAttribute('href', '/committees/f1')
    expect(about).toHaveTextContent('Revision2, the latest')
    expect(within(about).getByRole('button', { name: 'Revision 1' })).toBeInTheDocument()
    expect(about).toHaveTextContent('SinceBRC 3/2026 began')
    expect(about).toHaveTextContent('Held back1 actionBy the secretary. Only officers see this.')
    const print = screen.getByRole('link', { name: 'Print' })
    expect(print).toHaveAttribute('href', '/api/v1/meetings/m4/action-report/pdf')
    expect(print).toHaveAccessibleDescription('Opens your rows as a PDF, to print or keep.')
    // A reader who closes nothing has Print alone.
    expect(
      within(screen.getByRole('toolbar', { name: 'Report actions' }))
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Print'])
    // The way back is above the title, to the meeting by its name; one per page.
    const back = screen.getByRole('link', { name: 'Back to BRC 4/2026' })
    expect(back).toHaveAttribute('href', '/meetings/m4')
    expect(
      back.compareDocumentPosition(screen.getByRole('heading', { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // The key as a card: each colour's icon in its pill, said in words.
    const key = screen.getByRole('region', { name: 'Key' })
    expect(
      within(key)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Overdue or off track',
      expect.stringMatching(/^Due within \d+ working days?, at risk, or no recent update$/),
      'On track',
      'Marked done, waiting to be verified',
    ])
    await expectNoA11yViolations(container)
  })

  it('opens an earlier revision’s report, unchanged, by its address; a member reads no held-back line', async () => {
    const asked = reportHandler()
    const user = userEvent.setup()
    const { router } = renderRoute('/meetings/m4/action-report')
    const about = await screen.findByRole('region', { name: 'About this report' }, { timeout: 5000 })
    await user.click(within(about).getByRole('button', { name: 'Revision 1' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ revision: 1 })
    })
    await waitFor(() => {
      expect(asked).toContain('1')
    })
    expect(await screen.findByText('Revision 1, not the latest')).toBeInTheDocument()
    const stands = screen.getByRole('region', { name: 'Where the report stands' })
    expect(stands).toHaveTextContent('This is the report of revision 1 of the agenda')
    expect(stands).toHaveTextContent('Revision 2 is the latest. Each revision’s report stays as it was built.')
    expect(screen.getByRole('link', { name: 'Print' })).toHaveAttribute(
      'href',
      '/api/v1/meetings/m4/action-report/pdf?revision=1',
    )
    expect(screen.getByRole('region', { name: 'About this report' })).not.toHaveTextContent('Held back')
    await user.click(within(stands).getByRole('button', { name: 'Read the latest' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(await screen.findByText('Revision 2')).toBeInTheDocument()
  })

  it('says there is no report for a reader it is not for (404)', async () => {
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API}/meetings/m4/action-report`, () => HttpResponse.json({ status: 404 }, { status: 404 })),
    )
    const { container } = renderRoute('/meetings/m4/action-report')
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'There is no action taken report for this meeting, or it is not for you.' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('A meeting’s report is made when its agenda is published.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the meeting' })).toHaveAttribute('href', '/meetings/m4')
    expect(screen.queryByRole('link', { name: 'Search memos' })).toBeNull()
    await expectNoA11yViolations(container)
  })

  it('reads the report right to left in Arabic', async () => {
    reportHandler()
    const { container } = renderRoute('/meetings/m4/action-report', { locale: 'ar' })
    expect(await screen.findByRole('link', { name: 'اطبع' }, { timeout: 5000 })).toBeInTheDocument()
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('تقرير الإجراءات المتخذة')
    await expectNoA11yViolations(container)
  })
})

/** BRC 4/2026, scheduled, with its "Matters arising" item linking to the report (through the item-links port). */
const meeting: MeetingResponse = {
  id: 'm4',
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
  classificationId: 'l1',
  number: 4,
  label: 'BRC 4/2026',
  status: 'SCHEDULED',
  statusReason: null,
  relation: 'MEMBER',
  canManage: false,
  guests: [],
  version: 3,
}

const item = (id: string, extra: Partial<MemberItemResponse>): MemberItemResponse => ({
  id,
  access: 'FULL',
  kind: 'ITEM',
  links: [],
  late: 'NONE',
  changes: [],
  papers: [],
  presenters: [],
  subItems: [],
  ...extra,
})

function agendaOf(links: MemberItemResponse['links']): MemberAgendaResponse {
  return {
    meetingId: 'm4',
    status: 'SCHEDULED',
    startsAt: meeting.startsAt,
    endsAt: meeting.endsAt,
    timeZone: 'Asia/Dhaka',
    revision: 2,
    latestRevision: 2,
    publishedAt: '2026-11-28T10:05:00Z',
    note: null,
    preview: false,
    lastSeenRevision: 2,
    whatChanged: null,
    sections: [
      {
        id: 's1',
        title: 'Opening',
        kind: 'STANDARD',
        membersOnly: false,
        items: [
          item('i3', {
            number: '3',
            title: 'Matters arising and actions',
            kind: 'STANDING',
            standingKind: 'MATTERS_ARISING',
            purpose: 'INFORMATION',
            links,
          }),
        ],
      },
    ],
  }
}

function meetingPage(agenda: MemberAgendaResponse) {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([{ id: 'l1', name: 'Confidential', rank: 1 }]),
    ),
    http.get(`${API}/meetings/m4`, () => HttpResponse.json<MeetingResponse>(meeting)),
    http.get(`${API}/meetings/m4/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agenda)),
    http.get(`${API}/meetings/m4/agenda/revisions`, () =>
      HttpResponse.json<PublishedRevisionResponse[]>([{ number: 2, publishedAt: '2026-11-28T10:05:00Z', note: null }]),
    ),
    http.post(`${API}/meetings/m4/seen`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${API}/meetings/m4/declarations/mine`, () =>
      HttpResponse.json<MyDeclarationsResponse>({
        meetingId: 'm4',
        latestRevision: 2,
        reviewedRevision: 2,
        declarations: [],
        toReview: [],
      }),
    ),
  )
}

describe('the Matters arising item’s link to its report (Phase 4 E07 T11, flow AO)', () => {
  it('lists the report among the item’s papers with the reader’s counts in their words, and in “For this meeting”', async () => {
    meetingPage(
      agendaOf([
        {
          kind: 'ACTION_REPORT',
          meetingId: 'm4',
          state: 'BUILT',
          at: '2026-11-28T10:05:00Z',
          // The English label is never read back: the words come from the counts.
          label: 'Action taken report: 99 open',
          counts: { TO_CLOSE: 2, OVERDUE: 3, OPEN: 9, CLOSED: 4, CANCELLED: 0, CORRECTIONS: 0 },
        },
      ]),
    )
    const { container } = renderRoute('/meetings/m4')
    // A row of the item's papers (the `Meeting` boards, 2026-12-17): the report, the counts under it, when published.
    const row = (await screen.findByRole('link', { name: 'Action taken report' }, { timeout: 8000 })).closest('li')
    expect(within(row as HTMLElement).getByRole('link')).toHaveAttribute('href', '/meetings/m4/action-report')
    expect(row).toHaveTextContent('2 proposed to close · 3 overdue · 9 open · 4 closed since the last meeting')
    expect(row).toHaveTextContent('Published Nov 28')
    expect(row).not.toHaveTextContent('99 open')
    // And in the right column, before the meeting starts.
    const card = screen.getByRole('region', { name: 'For this meeting' })
    expect(within(card).getByRole('link', { name: /^Action taken report for / })).toHaveAttribute(
      'href',
      '/meetings/m4/action-report',
    )
    await expectNoA11yViolations(container)
  })

  it('shows no link to a reader the report is not for', async () => {
    meetingPage(agendaOf([]))
    renderRoute('/meetings/m4')
    expect(
      await screen.findByRole('heading', { name: /Matters arising and actions/ }, { timeout: 8000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Action taken report/ })).toBeNull()
  })

  it('words the link’s structured counts in the reader’s language, and shows the label only without counts', () => {
    const en = createIntl({ locale: 'en' })
    const label = 'Action taken report: 1 cancelled since the last meeting'
    expect(countsLine(en, { label, counts: { CANCELLED: 1, CORRECTIONS: 2, OPEN: 0 } })).toBe(
      '1 cancelled since the last meeting · 2 corrections to earlier minutes',
    )
    expect(countsLine(en, { label, counts: { TO_CLOSE: 0, OPEN: 0 } })).toBe('Nothing to report')
    expect(countsLine(en, { label: 'Minutes of BRC 3/2026', counts: null })).toBe('Minutes of BRC 3/2026')
    const ar = createIntl({ locale: 'ar', messages: arMessages })
    expect(countsLine(ar, { label, counts: { OVERDUE: 3 } })).not.toContain('overdue')
  })
})

const memo: MemoView = {
  origin: 'NATIVE',
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: null,
  subject: 'Revised liquidity contingency plan',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c1', rank: 2, name: 'Confidential' },
  status: 'DRAFT',
  initiator: { id: 'u1', name: 'A. Karim' },
  route: [],
  round: 1,
  holders: [],
  sendBackTargets: [],
  allowedActions: [],
  createdAt: '2026-11-27T08:00:00Z',
  updatedAt: '2026-11-27T08:00:00Z',
  version: 1,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
}

function memoPage(view: MemoView) {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    memoPapersHandler([]),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API}/memos/m1/history`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API}/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API}/memos/m1/shares`, () => HttpResponse.json([])),
  )
}

describe('“Raised from action” on the memo (Phase 4 E07 T11, flow AP)', () => {
  it('links the action for a reader who sees it, and names it in words for one who does not', async () => {
    memoPage({
      ...memo,
      followsUp: [
        {
          kind: 'RAISED_FROM',
          recordType: 'ACTION',
          reference: 'BRC A9/2026',
          owner: 'Board Risk Committee',
          recordId: 'a9',
        },
        {
          kind: 'LINKED_TO',
          recordType: 'ACTION',
          reference: 'MCC A1/2026',
          owner: 'Management Credit Committee',
          recordId: null,
        },
      ],
    })
    const { container } = renderRoute('/memos/m1')
    const list = await screen.findByRole('list', { name: 'Committee actions this memo follows up' }, { timeout: 8000 })
    expect(
      within(list).getByRole('link', { name: 'Raised from action BRC A9/2026 (Board Risk Committee)' }),
    ).toHaveAttribute('href', '/actions/a9')
    expect(
      within(list).getByText('Follows up action MCC A1/2026 (Management Credit Committee)').closest('a'),
    ).toBeNull()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('says nothing on a memo that follows up no action', async () => {
    memoPage(memo)
    renderRoute('/memos/m1')
    expect(await screen.findByRole('heading', { name: 'Revised liquidity contingency plan' }, { timeout: 8000 }))
    expect(screen.queryByRole('list', { name: /actions this memo follows up/ })).toBeNull()
  }, 20_000)
})
