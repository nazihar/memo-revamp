import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  AgendaDraftResponse,
  ForumPolicyResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
  MemberResponse,
  MyDeclarationsResponse,
  Session,
  VoteResponse,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  myForumsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`

const SECRETARY = { id: 'u9', name: 'Nasrin Akter' }
const PEOPLE = [
  { id: 'u1', name: 'Abdul Kader' },
  { id: 'u2', name: 'Shirin Akter' },
  { id: 'u3', name: 'Rafiq Chowdhury' },
]

/** MCC C3/2026, a circular resolution of the Management Credit Committee, closing 26 Nov 2026 at 17:00 in Dhaka. */
const circulation = (over: Partial<MeetingResponse> = {}): MeetingResponse => ({
  id: 'm1',
  forumId: 'f1',
  forumName: 'Management Credit Committee',
  forumCode: 'MCC',
  typeVersion: 2,
  kind: 'CIRCULATION',
  form: 'CIRCULAR_RESOLUTION',
  title: 'Temporary limit increases before the year end',
  startsAt: '2026-11-21T05:00:00Z',
  endsAt: '2026-11-26T11:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2026-11-21T11:00:00',
  localEndsAt: '2026-11-26T17:00:00',
  mode: 'ONLINE',
  classificationId: 'l1',
  guests: [],
  status: 'DRAFT',
  relation: 'OFFICER',
  canManage: true,
  version: 4,
  ...over,
})

const item = (id: string, number: string, title: string): MemberItemResponse => ({
  id,
  number,
  title,
  kind: 'SUBMISSION',
  access: 'FULL',
  late: 'NONE',
  purpose: 'DECISION',
  changes: [],
  papers: [],
  presenters: [],
  subItems: [],
  resolutionSought: `That ${title.toLowerCase()} be approved.`,
})

const agendaOf = (m: MeetingResponse): MemberAgendaResponse => ({
  meetingId: 'm1',
  status: m.status,
  startsAt: m.startsAt,
  endsAt: m.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: m.status === 'DRAFT' ? null : 1,
  latestRevision: m.status === 'DRAFT' ? 0 : 1,
  preview: m.status === 'DRAFT',
  lastSeenRevision: 1,
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      title: 'For resolution',
      items: [
        item('i1', '1', 'Temporary overdraft for Padma Textiles'),
        item('i2', '2', 'Letter of credit for Rupali Foods'),
      ],
    },
  ],
})

const draftItem = (id: string, number: string, title: string) => ({
  ...item(id, number, title),
  late: 'NONE',
  attendees: [],
  outOfPack: [],
  titleHidden: false,
  classificationId: 'l1',
  title,
})

const draft = {
  meetingId: 'm1',
  canAgree: false,
  canEdit: true,
  chairAgreementRequired: true,
  chairAgreement: { at: '2026-11-20T06:00:00Z', by: { id: 'u1', name: 'Abdul Kader' } },
  chairComments: [],
  changes: 'ANY',
  currentRevision: 0,
  revisions: [],
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      minutes: 0,
      receivesSubmissions: true,
      title: 'For resolution',
      items: [
        draftItem('i1', '1', 'Temporary overdraft for Padma Textiles'),
        draftItem('i2', '2', 'Letter of credit for Rupali Foods'),
      ],
    },
  ],
} as unknown as AgendaDraftResponse

const vote = (over: Partial<VoteResponse> = {}): VoteResponse => ({
  id: 'v1',
  meetingId: 'm1',
  itemId: 'i1',
  forumId: 'f1',
  kind: 'CIRCULATION',
  form: 'CIRCULAR_RESOLUTION',
  state: 'PREPARED',
  motionText: 'That the temporary overdraft be sanctioned.',
  carriedOutcome: 'APPROVED',
  conditions: [],
  notCarried: 'NO_DECISION',
  secret: false,
  preparedAt: '2026-11-20T05:00:00Z',
  me: { eligible: false, reason: 'NO_SEAT', seatVoted: false, casting: false },
  progress: { voted: 0, of: 3 },
  warnings: [],
  version: 1,
  ...over,
})

const OPEN = vote({
  state: 'OPEN',
  version: 2,
  rule: { threshold: { kind: 'MAJORITY' }, base: 'ELIGIBLE_IN_OFFICE', tie: 'NOT_CARRIED', abstentionsInBase: false },
  openedAt: '2026-11-21T05:00:00Z',
  deadlineAt: '2026-11-26T11:00:00Z',
  progress: {
    voted: 1,
    of: 3,
    voters: [
      { userId: 'u1', voted: true, castAt: '2026-11-23T08:20:00Z' },
      { userId: 'u2', voted: false },
      { userId: 'u3', voted: false },
    ],
  },
})

const members: MemberResponse[] = PEOPLE.map((p, i) => ({
  id: `mem${String(i)}`,
  kind: 'PERSON',
  person: p,
  role: i === 0 ? 'CHAIR' : 'MEMBER',
  attributes: [],
  startsOn: '2026-01-01',
  state: 'IN_OFFICE',
  termNumber: 1,
  version: 1,
  voting: true,
}))

const policy = {
  typeId: 't1',
  typeName: 'Management committee',
  version: 2,
  memberAttributes: [],
  memoResumes: 'AT_MEETING_END',
  chairAgreesAgenda: true,
  outcomes: [
    { kind: 'APPROVED', label: 'Sanctioned', resolution: true },
    { kind: 'REJECTED', label: 'Declined', resolution: true },
  ],
  quorumOverride: 'NEVER',
  quorumBasis: 3,
  quorumNeeded: 2,
} as unknown as ForumPolicyResponse

const mine: MyDeclarationsResponse = {
  meetingId: 'm1',
  latestRevision: 1,
  reviewedRevision: 1,
  declarations: [],
  toReview: [],
}

const sessionOf = (user: { id: string; name: string }): Session => {
  const s = signedInSession()
  return { ...s, ...(s.user ? { user: { ...s.user, id: user.id, displayName: user.name } } : {}) }
}

interface Sent {
  path: string
  body: unknown
  ifMatch: string | null
  key: string | null
}

function setup(m: MeetingResponse, votes: VoteResponse[], answers: Record<string, () => Response> = {}) {
  const sent: Sent[] = []
  const write = async ({ request }: { request: Request }) => {
    const text = await request.text()
    const call: Sent = {
      path: new URL(request.url).pathname.replace('/api/v1', ''),
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ifMatch: request.headers.get('If-Match'),
      key: request.headers.get('Idempotency-Key'),
    }
    sent.push(call)
    const answer = answers[call.path]
    if (answer) return answer()
    if (call.path.endsWith('/remind-voters')) return HttpResponse.json({ reminded: 2, at: '2026-11-24T05:05:00Z' })
    if (call.path.endsWith('/votes')) return HttpResponse.json(vote({ itemId: 'i2', id: 'v2' }), { status: 201 })
    return HttpResponse.json(m)
  }
  server.use(
    sessionHandler(sessionOf(SECRETARY)),
    accessHandler([]),
    csrfHandler(),
    myForumsHandler([]),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([])),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>(m)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agendaOf(m))),
    http.get(`${API}/meetings/m1/agenda/draft`, () => HttpResponse.json(draft)),
    http.get(`${API}/meetings/m1/declarations/mine`, () => HttpResponse.json<MyDeclarationsResponse>(mine)),
    http.get(`${API}/meetings/m1/declarations`, () =>
      HttpResponse.json({ meetingId: 'm1', revision: 1, items: [], reviews: { done: 0, of: 0, waiting: [] } }),
    ),
    http.get(`${API}/meetings/m1/decisions`, () => HttpResponse.json({ decisions: [] })),
    http.get(`${API}/forums/f1/members`, () => HttpResponse.json<MemberResponse[]>(members)),
    http.get(`${API}/forums/f1/policy`, () => HttpResponse.json<ForumPolicyResponse>(policy)),
    http.get(`${API}/meetings/m1/votes`, () =>
      HttpResponse.json({
        votes: votes.map((v) => ({
          id: v.id,
          itemId: v.itemId,
          state: v.state,
          version: v.version,
          voted: v.progress?.voted,
        })),
      }),
    ),
    http.get(`${API}/votes/:voteId`, ({ params }) => HttpResponse.json(votes.find((v) => v.id === params.voteId))),
    http.get(`${API}/me/votes`, () => HttpResponse.json({ items: [] })),
    http.post(`${API}/meetings/m1/seen`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API}/meetings/m1/circulate`, write),
    http.post(`${API}/meetings/m1/remind-voters`, write),
    http.post(`${API}/meetings/m1/withdraw`, write),
    http.post(`${API}/meetings/m1/items/:itemId/votes`, write),
  )
  return { sent }
}

const problem = (status: number, reason: string) => () =>
  HttpResponse.json(
    { status, title: 'Refused', reason },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

describe('a circulation for its secretaries (Phase 5 E05 T8, board B5)', () => {
  it('shows a draft: what is missing before it goes out, each item’s motion, and Circulate', async () => {
    const user = userEvent.setup()
    const { sent } = setup(circulation(), [vote()], {
      '/meetings/m1/circulate': problem(409, 'NO_MOTION'),
    })
    const { container } = renderRoute('/meetings/m1')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Temporary limit increases before the year end' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText(/Circular resolution/)).toBeInTheDocument()
    const before = await screen.findByRole('region', { name: 'Before it goes out' })
    expect(before).toHaveTextContent('2 items, with their papers.')
    expect(before).toHaveTextContent(/The chair agreed the items: Abdul Kader, /)
    expect(await within(before).findByText('Item 2 has no motion yet.')).toBeInTheDocument()
    // Item 1 has its motion; item 2 asks for one.
    expect(await screen.findByText('That the temporary overdraft be sanctioned.')).toBeInTheDocument()
    expect(screen.getByText('No motion yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Prepare the motion' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Agenda builder' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Circulate' }))
    const dialog = await screen.findByRole('dialog', { name: /^Circulate .*\?$/ })
    expect(dialog).toHaveTextContent('Once it is out, the items and motions cannot change.')
    await user.click(within(dialog).getByRole('button', { name: 'Circulate' }))
    expect(
      await within(dialog).findByText('An item for decision has no motion. Prepare one, or take the item off.'),
    ).toBeInTheDocument()
    expect(sent[0]).toMatchObject({
      path: '/meetings/m1/circulate',
      ifMatch: '"4"',
      body: { deadline: '2026-11-26T17:00:00' },
    })
  }, 60_000)

  it('prepares the motion on an item of a draft', async () => {
    const user = userEvent.setup()
    const { sent } = setup(circulation(), [vote()])
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Prepare the motion' }))
    const dialog = await screen.findByRole('dialog', { name: 'The motion — item 2' })
    expect(within(dialog).getByRole('textbox', { name: /The motion/ })).toHaveValue(
      'That letter of credit for rupali foods be approved.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Save the motion' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({
      path: '/meetings/m1/items/i2/votes',
      body: { carriedOutcome: 'APPROVED', notCarried: 'NO_DECISION' },
    })
  }, 60_000)

  it('tracks it once out, and reminds those who have not voted', async () => {
    const user = userEvent.setup()
    const { sent } = setup(circulation({ status: 'SCHEDULED', label: 'MCC C3/2026', number: 3 }), [OPEN])
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByText('Out for votes')).toBeInTheDocument()
    expect(await screen.findByText('1 of 3 have voted')).toBeInTheDocument()
    expect(screen.getByText('Voted (1)')).toBeInTheDocument()
    expect(screen.getByText('Waiting (2)')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Carried when more than half of the eligible members in office vote For. A vote is final once given.',
      ),
    ).toBeInTheDocument()
    const reminders = screen.getByRole('region', { name: 'Reminders' })
    expect(reminders).toHaveTextContent('Nobody has been reminded by hand yet.')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Remind now' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remind those who have not voted?' })
    expect(dialog).toHaveTextContent('2 people have not voted on every item: Shirin Akter and Rafiq Chowdhury.')
    await user.click(within(dialog).getByRole('button', { name: 'Remind them' }))
    expect(await within(reminders).findByText(/2 people were reminded at/)).toBeInTheDocument()
    expect(sent[0]?.path).toBe('/meetings/m1/remind-voters')
    expect(sent[0]?.key).toBeTruthy()
  }, 60_000)

  it('withdraws it only with a reason', async () => {
    const user = userEvent.setup()
    const { sent } = setup(circulation({ status: 'SCHEDULED', label: 'MCC C3/2026', number: 3 }), [OPEN])
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Actions for MCC C3/2026' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Withdraw' }))
    const dialog = await screen.findByRole('dialog', { name: 'Withdraw MCC C3/2026?' })
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }))
    expect(sent).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'The borrower withdrew the request.')
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({
      path: '/meetings/m1/withdraw',
      ifMatch: '"4"',
      body: { reason: 'The borrower withdrew the request.' },
    })
  }, 60_000)

  it('says why it was withdrawn, and that one ended', async () => {
    setup(
      circulation({ status: 'CANCELLED', label: 'MCC C3/2026', statusReason: 'The borrower withdrew the request.' }),
      [],
    )
    const first = renderRoute('/meetings/m1')
    // No date: the meeting carries no time for the withdrawal (its end time is the deadline, maybe in the future).
    expect(await screen.findByText('Withdrawn: “The borrower withdrew the request.”')).toBeInTheDocument()
    expect(screen.getByText('Withdrawn')).toBeInTheDocument()
    first.unmount()

    setup(circulation({ status: 'HELD', label: 'MCC C3/2026' }), [])
    renderRoute('/meetings/m1')
    expect(await screen.findByText(/^Ended on /)).toBeInTheDocument()
    expect(screen.getByText(/The decisions are numbered and sent to their memos/)).toBeInTheDocument()
  }, 60_000)
})

describe('creating a circulation (board B5)', () => {
  it('creates a draft from the committee’s Meetings tab, due a week from the organisation’s today', async () => {
    const user = userEvent.setup()
    const created: unknown[] = []
    server.use(
      // The organisation's calendar, not the browser's (review voting 2 N6, E10 C12): its today is far from the browser's.
      sessionHandler({ ...sessionOf(SECRETARY), today: '2031-03-15' }),
      accessHandler([]),
      csrfHandler(),
      myForumsHandler([]),
      http.get(`${API}/authz/classification-levels`, () =>
        HttpResponse.json([{ id: 'l1', name: 'Confidential', rank: 2 }]),
      ),
      http.get(`${API}/forums/f1`, () =>
        HttpResponse.json({
          id: 'f1',
          code: 'MCC',
          name: 'Management Credit Committee',
          status: 'ACTIVE',
          typeId: 't1',
          typeName: 'Management committee',
          classificationId: 'l1',
          canManageMembers: true,
          canOpen: true,
        }),
      ),
      http.get(`${API}/forums/f1/meetings`, () => HttpResponse.json({ items: [] })),
      http.post(`${API}/forums/f1/meetings`, async ({ request }) => {
        created.push(await request.json())
        return HttpResponse.json(circulation(), { status: 201 })
      }),
    )
    renderRoute('/committees/f1?tab=meetings')
    await user.click(await screen.findByRole('button', { name: 'New circular resolution' }))
    const dialog = await screen.findByRole('dialog', { name: 'New circular resolution' })
    expect(within(dialog).getByRole('radio', { name: 'Circular resolution' })).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    expect(created).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /Title/ }), 'Temporary limit increases')
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    await waitFor(() => {
      expect(created).toHaveLength(1)
    })
    expect(created[0]).toMatchObject({
      kind: 'CIRCULATION',
      form: 'CIRCULAR_RESOLUTION',
      title: 'Temporary limit increases',
    })
    expect((created[0] as { deadline: string }).deadline).toBe('2031-03-22T17:00:00')
  }, 60_000)
})

describe('a circulation for its members (Phase 5 E05 T9, board B4)', () => {
  const MEMBER = PEOPLE[1] ?? { id: 'u2', name: 'Shirin Akter' }
  const out = circulation({
    status: 'SCHEDULED',
    label: 'MCC C3/2026',
    number: 3,
    canManage: false,
    relation: 'MEMBER',
  })
  const mineOpen = vote({ ...OPEN, me: { eligible: true, seatVoted: false, casting: false } })
  const second = vote({
    ...OPEN,
    id: 'v2',
    itemId: 'i2',
    motionText: 'That the letter of credit be opened.',
    me: {
      eligible: true,
      seatVoted: true,
      casting: false,
      ballot: { castAt: '2026-11-23T08:30:00Z', choice: 'AGAINST', how: 'IN_APP' },
    },
  })

  it('says how many items are left to vote on and by when, and takes a vote on an item', async () => {
    const user = userEvent.setup()
    const { sent } = setup(out, [mineOpen, second], {
      '/votes/v1/ballots': () => HttpResponse.json(mineOpen, { status: 201 }),
    })
    server.use(
      sessionHandler(sessionOf(MEMBER)),
      http.post(`${API}/votes/:voteId/ballots`, async ({ request, params }) => {
        sent.push({
          path: `/votes/${String(params.voteId)}/ballots`,
          body: (await request.json()) as unknown,
          ifMatch: null,
          key: request.headers.get('Idempotency-Key'),
        })
        return HttpResponse.json(mineOpen, { status: 201 })
      }),
    )
    const { container } = renderRoute('/meetings/m1')
    const left = await screen.findByText(/^You have 1 item to vote on, by /)
    expect(left).toHaveTextContent('You have 1 item to vote on, by Thu, 26 Nov, 05:00 PM.')
    // The secretary's tracking is theirs: no voters list, no Remind now.
    expect(screen.queryByRole('region', { name: 'Reminders' })).not.toBeInTheDocument()
    expect(await screen.findByText(/You voted Against at/)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    const group = await screen.findByRole('group', { name: 'Your vote' })
    await user.click(within(group).getByRole('button', { name: 'Vote For on item 1' }))
    const dialog = await screen.findByRole('dialog', { name: 'You are voting For' })
    expect(dialog).toHaveTextContent('Item 1 — Temporary overdraft for Padma Textiles.')
    await user.click(within(dialog).getByRole('button', { name: 'For' }))
    expect(await screen.findByText('Your vote on item 1 is recorded.')).toBeInTheDocument()
    expect(sent.at(-1)).toMatchObject({ path: '/votes/v1/ballots', body: { choice: 'FOR', pad: 'x'.repeat(13) } })
  }, 60_000)

  it('says when every item is voted on', async () => {
    setup(out, [second])
    server.use(sessionHandler(sessionOf(MEMBER)))
    renderRoute('/meetings/m1')
    expect(await screen.findByText('You have voted on every item you may vote on.')).toBeInTheDocument()
  }, 60_000)
})
