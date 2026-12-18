import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type {
  AttachmentView,
  MemoView,
  ReferTargetView,
  CoverSheetRequest,
  ForumPolicyResponse,
  ForumResponse,
  MemberResponse,
  SubmissionResponse,
} from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const API = `${API_ORIGIN}/api/v1`

const mcc: ForumResponse = {
  id: 'f1',
  key: 'mcc',
  code: 'MCC',
  codeLocked: false,
  name: 'Management Credit Committee',
  shortName: 'Credit',
  typeId: 't1',
  typeName: 'Management committee',
  status: 'ACTIVE',
  chair: { id: 'u1', name: 'S. Ali' },
  secretaries: [{ id: 'u9', name: 'Demo Company Secretary' }],
  memberCount: 5,
  termWarnings: 0,
  myRole: 'SECRETARY',
  canManageMembers: true,
  canManage: false,
  version: 2,
}

const alco: ForumResponse = { ...mcc, id: 'f2', key: 'alco', code: 'ALCO', name: 'Asset Liability Committee' }

const policy: ForumPolicyResponse = {
  typeId: 't1',
  typeName: 'Management committee',
  version: 1,
  memberAttributes: [],
  quorum: { counts: 'VOTING', basis: 'IN_OFFICE', threshold: { kind: 'MAJORITY' }, minimum: 2 },
  outcomes: [{ kind: 'APPROVED', label: 'Approved', resolution: true }],
  termPolicy: { termMonths: 24, reminderDays: [] },
  submissionPolicy: { deadlineWorkingDays: 5, lateMode: 'CHAIR_APPROVAL', triageWorkingDays: 5 },
  quorumBasis: 5,
  quorumNeeded: 3,
  quorumOverride: 'NEVER',
  memoResumes: 'AT_MEETING_END',
}

const DAY = 86_400_000

const paper = (s: Partial<SubmissionResponse> & Pick<SubmissionResponse, 'id'>): SubmissionResponse => ({
  forumId: 'f1',
  forumName: 'Management Credit Committee',
  subjectType: 'memo',
  subjectId: `m-${s.id}`,
  memo: { id: `m-${s.id}`, reference: 'CR/2026-27/0042', subject: 'Term loan, Delta Textiles' },
  waits: true,
  purpose: 'DECISION',
  status: 'QUEUED',
  submittedBy: { id: 'u5', name: 'R. Khan' },
  submittedAt: new Date(Date.now() - 2 * DAY).toISOString(),
  version: 3,
  ...s,
})

const queued = paper({ id: 's1' })
const restricted = paper({
  id: 's2',
  memo: null,
  purpose: 'INFORMATION',
  waits: false,
  submittedBy: { id: 'u6', name: 'N. Islam' },
  submittedAt: new Date(Date.now() - 9 * DAY).toISOString(),
  remindedAt: new Date(Date.now() - DAY).toISOString(),
})
const accepted = paper({
  id: 's3',
  status: 'ACCEPTED',
  memo: { id: 'm-s3', reference: 'CR/2026-27/0050', subject: 'Overdraft, Rupali Foods' },
  targetDate: '2026-12-12',
  triagedAt: new Date(Date.now() - DAY).toISOString(),
  triagedBy: { id: 'u9', name: 'Demo Company Secretary' },
})

interface Seen {
  statusQueries: string[][]
}

function handlers(
  forum: ForumResponse = mcc,
  papers: SubmissionResponse[] = [queued, restricted, accepted],
  seen?: Seen,
) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/forums`, () => HttpResponse.json<ForumResponse[]>([forum, alco])),
    // The refer targets (E09-a): ALCO, which the secretary sits on, and BRC, which they do not; never MCC itself.
    http.get(`${API}/forums/f1/refer-targets`, () =>
      HttpResponse.json<ReferTargetView[]>([
        { id: 'f2', name: 'Asset Liability Committee', code: 'ALCO' },
        { id: 'f3', name: 'Board Risk Committee', code: 'BRC' },
      ]),
    ),
    http.get(`${API}/forums/f1`, () => HttpResponse.json<ForumResponse>(forum)),
    http.get(`${API}/forums/f1/members`, () => HttpResponse.json<MemberResponse[]>([])),
    http.get(`${API}/forums/f1/policy`, () => HttpResponse.json<ForumPolicyResponse>(policy)),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([{ id: 'l0', name: 'Internal', rank: 0 }])),
    http.get(`${API}/forums/f1/submissions`, ({ request }) => {
      const status = new URL(request.url).searchParams.getAll('status')
      seen?.statusQueries.push(status)
      return HttpResponse.json<SubmissionResponse[]>(
        status.length ? [paper({ id: 's9', status: 'RETURNED', reason: 'Add the collateral valuation' })] : papers,
      )
    }),
  ]
}

async function openQueue(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('tab', { name: /^Papers/ }, { timeout: 5000 }))
  return screen.findByRole('table', { name: 'Papers sent to Management Credit Committee' })
}

/** Opens the Triage menu of the paper [name] (its memo's number) and picks [action]. */
async function triage(user: ReturnType<typeof userEvent.setup>, name: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Triage ${name}` }, { timeout: 5000 }))
  await user.click(await screen.findByRole('menuitem', { name: action }, { timeout: 5000 }))
  return screen.findByRole('dialog')
}

describe('a committee’s papers (Phase 4 E02 T4, flow M1)', () => {
  it('lists the waiting papers with purpose, memo or “Restricted”, sender, age and flags', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/committees/f1')

    expect(await screen.findByRole('tab', { name: 'Papers (2)' }, { timeout: 5000 })).toBeInTheDocument()
    const table = await openQueue(user)
    expect(screen.getByRole('tab', { name: 'Waiting (2)', selected: true })).toBeInTheDocument()
    const first = within((await within(table).findByText('R. Khan')).closest('tr') as HTMLElement)
    expect(first.getByText('For decision')).toBeInTheDocument()
    expect(first.getByRole('link', { name: /CR\/2026-27\/0042\s*Term loan, Delta Textiles/ })).toHaveAttribute(
      'href',
      '/committees/f1/submissions/s1',
    )
    expect(first.getByText('2 days')).toBeInTheDocument()
    expect(first.getByText('Waiting for triage')).toBeInTheDocument()

    const hidden = within(within(table).getByText('N. Islam').closest('tr') as HTMLElement)
    expect(hidden.getByText('Restricted')).toBeInTheDocument()
    expect(hidden.getByText('You are not cleared to read this memo.')).toBeInTheDocument()
    expect(hidden.queryByRole('link', { name: /Delta/ })).toBeNull()
    expect(hidden.getByRole('link', { name: /^Restricted/ })).toHaveAttribute('href', '/committees/f1/submissions/s2')
    expect(hidden.getByText('For noting')).toBeInTheDocument()
    expect(hidden.getByText('Waiting too long')).toBeInTheDocument()
    expect(hidden.getByText('For information only')).toBeInTheDocument()
    expect(within(table).queryByText('Overdraft, Rupali Foods')).toBeNull()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Accepted (1)' }))
    expect(await within(table).findByText('Overdraft, Rupali Foods')).toBeInTheDocument()
    expect(partsForPath('/committees/f1')).toContain('papers')
    expect(partsForPath('/memos/m1')).toContain('papers')
  }, 20_000)

  it('asks the server for the closed papers only when Closed is chosen', async () => {
    const user = userEvent.setup()
    const seen: Seen = { statusQueries: [] }
    server.use(...handlers(mcc, [queued], seen))
    renderRoute('/committees/f1')
    const table = await openQueue(user)
    await within(table).findByText('R. Khan')
    expect(seen.statusQueries.length).toBeGreaterThan(0)
    expect(seen.statusQueries.every((q) => q.length === 0)).toBe(true)

    await user.click(screen.getByRole('tab', { name: 'Closed' }))
    expect(await within(table).findByText('Returned')).toBeInTheDocument()
    expect(seen.statusQueries.at(-1)).toEqual(['DECIDED', 'RETURNED', 'DECLINED', 'WITHDRAWN', 'REFERRED'])
    expect(within(table).getByRole('link', { name: 'Open the paper' })).toHaveAttribute(
      'href',
      '/committees/f1/submissions/s9',
    )
  }, 20_000)

  it('accepts a paper for a date with If-Match, explaining the deadline and what happens to the memo', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const matches: (string | null)[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/submissions/s1/accept`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        bodies.push(await request.json())
        return HttpResponse.json<SubmissionResponse>({ ...queued, status: 'ACCEPTED', version: 4 })
      }),
    )
    renderRoute('/committees/f1')
    await openQueue(user)

    const dialog = await triage(user, 'CR/2026-27/0042', 'Accept')
    expect(within(dialog).getByRole('heading', { name: 'Accept the paper' })).toBeInTheDocument()
    expect(
      within(dialog).getByText(/The memo keeps waiting for the committee’s decision, and its author is told\./),
    ).toBeInTheDocument()
    const date = within(dialog).getByLabelText(/Target meeting date/)
    expect(date).toHaveAccessibleDescription(
      'Papers are due 5 working days before it. Late: the chair’s approval will be needed when it goes on the agenda.',
    )
    await user.type(date, '2027-01-14')
    await user.click(within(dialog).getByRole('button', { name: 'Accept' }))

    expect(await screen.findByText('Paper accepted.')).toBeInTheDocument()
    expect(matches).toEqual(['"3"'])
    expect(bodies).toEqual([{ targetDate: '2027-01-14' }])
    expect(screen.queryByRole('dialog')).toBeNull()
  }, 20_000)

  it('needs a reason to return a memo, then returns it with If-Match', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const matches: (string | null)[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/submissions/s1/return`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        bodies.push(await request.json())
        return HttpResponse.json<SubmissionResponse>({ ...queued, status: 'RETURNED', version: 4 })
      }),
    )
    renderRoute('/committees/f1')
    await openQueue(user)

    const dialog = await triage(user, 'CR/2026-27/0042', 'Return for more information')
    expect(within(dialog).getByText(/The memo goes back to its author to complete\./)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Return to the author' }))
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ })
    expect(reason).toHaveAccessibleDescription(/Give a reason\./)
    expect(bodies).toEqual([])

    await user.type(reason, 'Add the collateral valuation')
    await user.click(within(dialog).getByRole('button', { name: 'Return to the author' }))
    expect(await screen.findByText('Memo returned to its author.')).toBeInTheDocument()
    expect(bodies).toEqual([{ reason: 'Add the collateral valuation' }])
    expect(matches).toEqual(['"3"'])
  }, 20_000)

  it('shows the server’s REASON_REQUIRED at the field when declining', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/submissions/s1/decline`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Invalid',
            status: 422,
            errors: [{ field: 'reason', code: 'REASON_REQUIRED', message: 'Say why.' }],
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    renderRoute('/committees/f1')
    await openQueue(user)
    const dialog = await triage(user, 'CR/2026-27/0042', 'Decline')
    expect(within(dialog).getByText(/The committee will not take this paper\./)).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), '   x')
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }))
    expect(await within(dialog).findByText('Give a reason.')).toBeInTheDocument()
  }, 20_000)

  it('defers with a reason, and says when someone else got there first', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/submissions/s1/defer`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            reason: 'WRONG_STATE',
            detail: 'This submission is accepted.',
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }),
    )
    renderRoute('/committees/f1')
    await openQueue(user)
    const dialog = await triage(user, 'CR/2026-27/0042', 'Defer')
    await user.click(within(dialog).getByRole('button', { name: 'Defer' }))
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveAccessibleDescription(/Give a reason\./)
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Await the valuation')
    await user.click(within(dialog).getByRole('button', { name: 'Defer' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Someone has already dealt with this paper. The list now shows where it stands.',
    )
    expect(bodies).toEqual([{ reason: 'Await the valuation', targetDate: null }])
  }, 20_000)

  it('refers a paper to another committee with a reason', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/submissions/s1/refer`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<SubmissionResponse>({ ...queued, status: 'REFERRED', version: 4 })
      }),
    )
    renderRoute('/committees/f1')
    await openQueue(user)
    const dialog = await triage(user, 'CR/2026-27/0042', 'Refer to another committee')
    // A centred dialog; the picker lists the refer targets, a committee the secretary does not sit on included.
    expect(dialog).not.toHaveAttribute('data-side')
    await user.click(within(dialog).getByRole('combobox', { name: /Committee/ }))
    const alco = await screen.findByRole('option', { name: 'Asset Liability Committee (ALCO)' })
    expect(screen.getByRole('option', { name: 'Board Risk Committee (BRC)' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Management Credit Committee/ })).toBeNull()
    await user.click(alco)
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'A liquidity question')
    await user.click(within(dialog).getByRole('button', { name: 'Refer' }))
    expect(await screen.findByText('Paper referred.')).toBeInTheDocument()
    expect(bodies).toEqual([{ forumId: 'f2', reason: 'A liquidity question' }])
  }, 20_000)

  it('edits the cover sheet and keeps the presenter', async () => {
    const user = userEvent.setup()
    const bodies: CoverSheetRequest[] = []
    const matches: (string | null)[] = []
    const presented = { ...queued, presenter: { id: 'u5', name: 'R. Khan' } }
    server.use(
      ...handlers(mcc, [presented]),
      http.patch(`${API}/forums/f1/submissions/s1`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        bodies.push((await request.json()) as CoverSheetRequest)
        return HttpResponse.json<SubmissionResponse>({ ...presented, version: 4 })
      }),
    )
    renderRoute('/committees/f1')
    await openQueue(user)
    const dialog = await triage(user, 'CR/2026-27/0042', 'Edit cover sheet')
    // A long form: a side sheet (redesign E09 design §3.2).
    expect(dialog).toHaveAttribute('data-side', 'right')
    await user.click(within(dialog).getByRole('radio', { name: 'For discussion' }))
    await user.type(within(dialog).getByRole('textbox', { name: /Resolution sought/ }), 'Approve the term loan')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Cover sheet saved.')).toBeInTheDocument()
    expect(bodies).toEqual([
      { purpose: 'DISCUSSION', resolutionSought: 'Approve the term loan', presenterId: 'u5', targetDate: null },
    ])
    expect(matches).toEqual(['"3"'])
  }, 20_000)

  it('lets the chair read the papers without triage, and hides them from a plain member', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...mcc, myRole: 'CHAIR', canManageMembers: false }))
    const { unmount } = renderRoute('/committees/f1')
    const table = await openQueue(user)
    await within(table).findByText('R. Khan')
    expect(screen.queryByRole('button', { name: /^Triage/ })).toBeNull()
    expect(within(table).getAllByRole('link', { name: 'Open the paper' })).toHaveLength(2)
    unmount()

    server.use(...handlers({ ...mcc, myRole: 'MEMBER', canManageMembers: false }))
    renderRoute('/committees/f1')
    expect(await screen.findByRole('tab', { name: 'Members' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Submissions/ })).toBeNull()
  }, 20_000)

  it('makes each paper a card on phones, and the Triage menu a bottom sheet named after the memo (E09 T4)', async () => {
    media.phone = true
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/committees/f1?tab=submissions')
    const list = await screen.findByRole(
      'list',
      { name: 'Papers sent to Management Credit Committee' },
      { timeout: 5000 },
    )
    const card = within(list).getAllByRole('listitem')[0]!
    // "From R. Khan · waiting 2 days": the line's values, the "·" between them drawn by the list.
    const line = card.querySelector('[data-phone-line="1"]')
    expect(Array.from(line?.children ?? [], (c) => c.textContent)).toEqual(['From R. Khan', 'waiting 2 days'])
    expect(within(card).getByText('Waiting for triage')).toBeInTheDocument()
    // The tabs are pills on phones.
    expect(screen.getByRole('tablist', { name: 'Parts of the committee page' })).toHaveAttribute('data-look', 'pills')
    await expectNoA11yViolations(container)

    const trigger = within(card).getByRole('button', { name: 'Triage CR/2026-27/0042' })
    expect(trigger).toHaveTextContent('Triage')
    await user.click(trigger)
    const sheet = await screen.findByRole('dialog', { name: 'Triage CR/2026-27/0042' })
    await user.click(within(sheet).getByRole('button', { name: 'Accept' }))
    expect(await screen.findByRole('dialog', { name: 'Accept the paper' })).toBeInTheDocument()
  }, 20_000)

  it('reads in Arabic, right to left, without accessibility violations', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/committees/f1?tab=submissions', { locale: 'ar' })
    expect(await screen.findByRole('tab', { name: 'الأوراق (2)', selected: true }, { timeout: 5000 }))
    expect(document.documentElement.dir).toBe('rtl')
    expect(await screen.findByRole('table', { name: 'الأوراق المرسلة إلى Management Credit Committee' }))
    expect(screen.getByText('مقيّدة')).toBeInTheDocument()
    expect(screen.getAllByText('لاتخاذ قرار').length).toBeGreaterThan(0)
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: /^فرز CR\/2026-27\/0042/ }))
    expect(await screen.findByRole('menuitem', { name: 'قبول' })).toBeInTheDocument()
  }, 20_000)
})

describe('one paper (the Paper board, 2026-12-16)', () => {
  const ME = '01900000-0000-7000-8000-0000000000aa'
  const memoOf = (id: string, readingAs: MemoView['readingAs'] = 'FORUM'): MemoView => ({
    origin: 'NATIVE',
    followsUp: [],
    interestDetails: [],
    counts: { notes: 0, noteRounds: 0, attachments: 1, links: 0 },
    progress: [],
    id,
    reference: 'CR/2026-27/0042',
    subject: 'Term loan, Delta Textiles',
    type: { id: 't1', name: 'Credit proposal' },
    classification: { id: 'c1', rank: 0, name: 'Confidential' },
    status: 'IN_REVIEW',
    readingAs,
    initiator: { id: 'u5', name: 'R. Khan' },
    originUnit: { id: 'ou1', name: 'Corporate Banking' },
    document: {
      fileId: 'fd1',
      fileVersion: 3,
      versionId: 'v3',
      number: 3,
      name: 'proposal.docx',
      sizeBytes: 1200,
      sha256: 'a'.repeat(64),
      uploadedAt: '2026-11-12T08:00:00Z',
    },
    route: [],
    round: 1,
    holders: [],
    sendBackTargets: [],
    myTask: null,
    allowedActions: [],
    createdAt: '2026-11-09T08:00:00Z',
    updatedAt: '2026-11-16T13:58:00Z',
    version: 4,
    interests: [],
    details: [],
    staleDetails: [],
    links: [],
    linkedFrom: [],
    canLink: false,
    coauthors: [],
    rendition: 'NONE',
  })
  const memoHandlers = (id: string, readingAs?: MemoView['readingAs']) => [
    http.get(`${API}/memos/${id}`, () => HttpResponse.json<MemoView>(memoOf(id, readingAs))),
    http.get(`${API}/memos/${id}/attachments`, () =>
      HttpResponse.json<AttachmentView[]>([
        {
          id: 'a1',
          position: 0,
          restricted: false,
          title: 'Valuation report',
          sizeBytes: 2048,
          fileId: 'fa1',
          versionId: 'va1',
        },
        { id: 'a2', position: 1, restricted: true },
      ]),
    ),
    http.get(`${API}/memos/${id}/forum-submissions`, () => HttpResponse.json<SubmissionResponse[]>([])),
  ]
  const hidden = [
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.get(`${API}/forums/f1`, () => HttpResponse.json({ status: 404, title: 'Not found' }, { status: 404 })),
  ]

  it('shows a reader where the paper stands, its cover sheet and pack, the memo and the paper so far', async () => {
    server.use(
      ...hidden,
      ...memoHandlers('m-s3'),
      http.get(`${API}/forums/f1/submissions/s3`, () => HttpResponse.json<SubmissionResponse>(accepted)),
    )
    const { container } = renderRoute('/committees/f1/submissions/s3')
    // The memo's subject is the title, the status beside it.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Overdraft, Rupali Foods' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Paper for the Management Credit Committee')).toBeInTheDocument()
    const banner = screen.getByRole('region', { name: 'Where the paper stands' })
    expect(within(banner).getByText('Accepted, not on an agenda yet')).toBeInTheDocument()
    expect(within(banner).getByText(/It waits in Ready for an agenda\./)).toBeInTheDocument()
    const timeline = screen.getByRole('list', { name: 'What has happened to the paper' })
    expect(within(timeline).getByText(/Accepted for the meeting of Dec 12, 2026/)).toBeInTheDocument()
    expect(screen.getByText('Dec 12, 2026', { selector: 'dd' })).toBeInTheDocument()
    // The pack: the memo's document, then its attachments; a restricted one cannot be opened.
    const pack = await screen.findByRole('region', { name: 'The meeting pack' })
    expect(within(pack).getByText('proposal.docx')).toBeInTheDocument()
    expect(within(pack).getAllByRole('link', { name: 'Open' })[0]).toHaveAttribute(
      'href',
      '/memos/m-s3/document?mode=view',
    )
    expect(await within(pack).findByText('Valuation report')).toBeInTheDocument()
    expect(within(pack).getByText('Restricted: you are not cleared for this file')).toBeInTheDocument()
    expect(within(pack).getAllByRole('button', { name: 'Open' })).toHaveLength(1)
    const memo = screen.getByRole('region', { name: 'The memo' })
    expect(within(memo).getByText('Credit proposal')).toBeInTheDocument()
    expect(within(memo).getByRole('link', { name: 'Open the memo' })).toHaveAttribute('href', '/memos/m-s3')
    expect(screen.queryByRole('toolbar', { name: 'Triage' })).toBeNull()
    // Not an officer: the way back is the memo.
    expect(screen.getByRole('link', { name: 'Back to the memo' })).toHaveAttribute('href', '/memos/m-s3')
    await expectNoA11yViolations(container)
  }, 20_000)

  it('says which meeting the paper is on, with the way to it', async () => {
    server.use(
      ...hidden,
      http.get(`${API}/forums/f1/submissions/s3`, () =>
        HttpResponse.json<SubmissionResponse>({ ...accepted, meetingId: 'mt1', meetingDate: '2026-12-16' }),
      ),
    )
    renderRoute('/committees/f1/submissions/s3')
    const banner = await screen.findByRole('region', { name: 'Where the paper stands' }, { timeout: 5000 })
    expect(within(banner).getByText('On the agenda of Management Credit Committee, Dec 16, 2026')).toBeInTheDocument()
    expect(within(banner).getByRole('link', { name: 'Open the meeting' })).toHaveAttribute('href', '/meetings/mt1')
    const timeline = screen.getByRole('list', { name: 'What has happened to the paper' })
    expect(within(timeline).getByText('Accepted for the meeting of Dec 16, 2026')).toBeInTheDocument()
  }, 20_000)

  it('tells the author their paper came back, with the reason and the way to the memo', async () => {
    server.use(
      ...hidden,
      ...memoHandlers('m-s5', 'INITIATOR'),
      http.get(`${API}/forums/f1/submissions/s5`, () =>
        HttpResponse.json<SubmissionResponse>(
          paper({
            id: 's5',
            status: 'RETURNED',
            reason: 'Add the collateral valuation',
            submittedBy: { id: ME, name: 'Nadia Karim' },
            triagedAt: new Date(Date.now() - DAY).toISOString(),
            triagedBy: { id: 'u9', name: 'Demo Company Secretary' },
          }),
        ),
      ),
    )
    renderRoute('/committees/f1/submissions/s5')
    const banner = await screen.findByRole('region', { name: 'Where the paper stands' }, { timeout: 5000 })
    expect(within(banner).getByText('Returned to you for more information')).toBeInTheDocument()
    expect(within(banner).getByText('Add the collateral valuation')).toBeInTheDocument()
    expect(
      within(banner).getByText(/By Demo Company Secretary on .*Change the memo and send it again/),
    ).toBeInTheDocument()
    expect(within(banner).getByRole('link', { name: 'Open the memo' })).toHaveAttribute('href', '/memos/m-s5')
  }, 20_000)

  it('says a paper is not there in the kit’s words, with the way back (E09 T4)', async () => {
    server.use(
      ...hidden,
      http.get(`${API}/forums/f1/submissions/s7`, () =>
        HttpResponse.json({ status: 404, title: 'Not found' }, { status: 404 }),
      ),
    )
    const { container } = renderRoute('/committees/f1/submissions/s7')
    expect(
      await screen.findByRole(
        'heading',
        { name: 'This paper does not exist or you may not see it.' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Committees' })).toHaveAttribute('href', '/committees')
    expect(screen.getByRole('link', { name: 'Back to Committees' })).toHaveAttribute('href', '/committees')
    await expectNoA11yViolations(container)
  }, 20_000)

  it('gives the secretary Accept and Return, the rest under ⋯, and says the paper is late', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      ...memoHandlers('m-s1'),
      http.get(`${API}/forums/f1/submissions/s1`, () => HttpResponse.json(queued)),
      http.get(`${API}/forums/f1/meetings`, () =>
        HttpResponse.json({
          items: [
            {
              id: 'mt2',
              forumId: 'f1',
              forumCode: 'MCC',
              forumName: 'Management Credit Committee',
              kind: 'ORDINARY',
              mode: 'IN_PERSON',
              relation: 'OFFICER',
              status: 'SCHEDULED',
              title: 'MCC December meeting',
              startsAt: new Date(Date.now() + 3 * DAY).toISOString(),
              endsAt: new Date(Date.now() + 3 * DAY + 3_600_000).toISOString(),
              localStartsAt: '2026-12-19T10:00:00',
              localEndsAt: '2026-12-19T11:00:00',
              timeZone: 'UTC',
            },
          ],
          nextCursor: null,
        }),
      ),
      http.get(`${API}/meetings/mt2/agenda/draft`, () =>
        HttpResponse.json({
          deadlinePassed: true,
          paperDeadline: '2026-12-12',
          lateMode: 'CHAIR_APPROVAL',
          sections: [],
        }),
      ),
    )
    const { router } = renderRoute('/committees/f1/submissions/s1')
    const actions = await screen.findByRole('toolbar', { name: 'Triage' }, { timeout: 5000 })
    const back = screen.getByRole('link', { name: 'Back to Management Credit Committee' })
    const title = screen.getByRole('heading', { level: 1, name: 'Term loan, Delta Textiles' })
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      within(actions)
        .getAllByRole('button')
        .map((b) => b.textContent || b.getAttribute('aria-label')),
    ).toEqual(['Accept', 'Return for more information', 'More triage actions for CR/2026-27/0042'])
    const banner = screen.getByRole('region', { name: 'Where the paper stands' })
    expect(within(banner).getByText('Waiting for you to triage')).toBeInTheDocument()
    expect(await within(banner).findByText(/Next meeting: MCC December meeting on/)).toBeInTheDocument()
    expect(
      await within(banner).findByText(
        'Late for the next meeting: its papers were due on Dec 12, 2026. Putting it on that agenda needs the chair’s agreement.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Late')).toBeInTheDocument()
    expect(await screen.findByText('You can leave annexes out when you place it on an agenda.')).toBeInTheDocument()

    await user.click(within(actions).getByRole('button', { name: 'More triage actions for CR/2026-27/0042' }))
    expect((await screen.findAllByRole('menuitem')).map((m) => m.textContent)).toEqual([
      'Defer',
      'Refer to another committee',
      'Edit cover sheet',
      'Decline',
    ])
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('link', { name: 'Back to Management Credit Committee' }))
    await vi.waitFor(() => {
      expect(router.state.location.href).toBe('/committees/f1?tab=submissions')
    })
    expect(await screen.findByRole('tab', { name: 'Papers (2)', selected: true })).toBeInTheDocument()
  }, 30_000)

  it('puts triage in a bar at the foot of a phone, Return under ⋯', async () => {
    media.phone = true
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.get(`${API}/forums/f1/submissions/s1`, () => HttpResponse.json(queued)),
    )
    const { container } = renderRoute('/committees/f1/submissions/s1')
    const bar = await screen.findByRole('toolbar', { name: 'Triage' }, { timeout: 5000 })
    expect(bar).toHaveAttribute('data-slot', 'decision-bar')
    expect(within(bar).getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(bar).getByRole('button', { name: 'More triage actions for CR/2026-27/0042' }))
    const sheet = await screen.findByRole('dialog', { name: 'More triage actions for CR/2026-27/0042' })
    expect(within(sheet).getByRole('button', { name: 'Return for more information' })).toBeInTheDocument()
  }, 20_000)
})
