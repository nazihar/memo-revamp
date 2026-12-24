import { http, HttpResponse } from 'msw'
import type {
  AgendaDraftResponse,
  AgendaItemResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
  MemberResponse,
  RoomInviteeResponse,
  RoomSummaryResponse,
  Session,
  TrackerResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, myForumsHandler, sessionHandler, signedInSession } from '@/test/msw'

/** The review rooms' tests (Phase 5 E09 T6 and T7): MCC R2/2026 of the Management Credit Committee, on Dhaka's clock. */
export const API = `${API_ORIGIN}/api/v1`

export const SECRETARY = { id: 'u9', name: 'Nasrin Akter' }
export const CHAIR = { id: 'u1', name: 'Abdul Kader' }
export const INVITEE = { id: 'u2', name: 'Shirin Akter' }
export const OUTSIDER = { id: 'u5', name: 'Kamal Hossain' }

export const sessionOf = (user: { id: string; name: string }): Session => {
  const s = signedInSession()
  return { ...s, ...(s.user ? { user: { ...s.user, id: user.id, displayName: user.name } } : {}) }
}

/** The room's meeting: a draft by default, closing 26 Nov 2026 at 17:00 in Dhaka. */
export const room = (over: Partial<MeetingResponse> = {}): MeetingResponse => ({
  id: 'm1',
  forumId: 'f1',
  forumName: 'Management Credit Committee',
  forumCode: 'MCC',
  typeVersion: 2,
  kind: 'REVIEW',
  title: 'Year-end credit proposals',
  startsAt: '2026-11-21T05:00:00Z',
  endsAt: '2026-11-26T11:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2026-11-21T11:00:00',
  localEndsAt: '2026-11-26T17:00:00',
  mode: 'ONLINE',
  classificationId: 'l2',
  guests: [],
  status: 'DRAFT',
  relation: 'OFFICER',
  canManage: true,
  version: 4,
  ...over,
})

export const OPEN_ROOM = room({ status: 'SCHEDULED', label: 'MCC R2/2026', number: 2 })

export const summary = (over: Partial<RoomSummaryResponse> = {}): RoomSummaryResponse => ({
  meetingId: 'm1',
  forumId: 'f1',
  state: 'DRAFT',
  title: 'Year-end credit proposals',
  committee: 'Management Credit Committee',
  timeZone: 'Asia/Dhaka',
  closesAt: '2026-11-26T11:00:00Z',
  policy: { maxDays: 14, reminderHours: 24, stepUpToSignOff: true },
  items: [
    { itemId: 'i1', number: null, title: 'Padma Textiles: working capital', access: 'FULL', mayReview: false },
    { itemId: 'i2', number: null, title: 'Rupali Foods: term loan', access: 'FULL', mayReview: false },
  ],
  mayManage: true,
  // A seated secretary: reads the tracker; not invited.
  canSeeSignOffs: true,
  mySignOff: false,
  ...over,
})

export const OPEN_SUMMARY = summary({
  state: 'OPEN',
  label: 'MCC R2/2026',
  opensAt: '2026-11-21T05:00:00Z',
  items: [
    { itemId: 'i1', number: '1', title: 'Padma Textiles: working capital', access: 'FULL', mayReview: false },
    { itemId: 'i2', number: '2', title: 'Rupali Foods: term loan', access: 'FULL', mayReview: false },
  ],
})

const paper = (id: string, title: string, pages: number) => ({
  id,
  title,
  pages,
  classificationId: 'l2',
  fileId: `file-${id}`,
  late: 'NONE' as const,
  source: 'UPLOAD' as const,
})

const draftItem = (id: string, title: string, papers: ReturnType<typeof paper>[]): AgendaItemResponse => ({
  id,
  title,
  kind: 'ITEM',
  late: 'NONE',
  purpose: 'DECISION',
  attendees: [],
  outOfPack: [],
  papers,
  presenters: [],
  subItems: [],
  titleHidden: false,
  classificationId: 'l2',
})

/** The room's one section, For review: two matters, the second without a paper unless [papered]. */
export const draft = ({ papered = false, open = false, dirty = false } = {}): AgendaDraftResponse => ({
  meetingId: 'm1',
  canAgree: false,
  canEdit: true,
  chairAgreementRequired: false,
  chairComments: [],
  changes: 'ANY',
  currentRevision: open ? 1 : 0,
  deadlinePassed: false,
  dirty,
  endsAt: '2026-11-26T11:00:00Z',
  lateMode: 'ALLOW',
  overrun: false,
  plannedEndsAt: '2026-11-26T11:00:00Z',
  revisions: [],
  started: true,
  startsAt: '2026-11-21T05:00:00Z',
  state: open ? 'PUBLISHED' : 'DRAFT',
  timeZone: 'Asia/Dhaka',
  totalMinutes: 0,
  traySize: 0,
  version: 3,
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      minutes: 0,
      receivesSubmissions: true,
      purpose: 'DECISION',
      title: 'For review',
      items: [
        draftItem('i1', 'Padma Textiles: working capital', [paper('p1', 'Credit memo — Padma Textiles', 12)]),
        draftItem('i2', 'Rupali Foods: term loan', papered ? [paper('p2', 'Credit memo — Rupali Foods', 8)] : []),
      ],
    },
  ],
})

const memberItem = (id: string, number: string, title: string, changed = false): MemberItemResponse =>
  ({
    id,
    number,
    title,
    kind: 'ITEM',
    access: 'FULL',
    late: 'NONE',
    purpose: 'DECISION',
    changes: changed ? ['PAPER_ADDED'] : [],
    papers: [paper(`p-${id}`, `Credit memo — ${title}`, 10)],
    presenters: [],
    subItems: [],
  }) as unknown as MemberItemResponse

/** The published agenda: revision [latest], matter 2 changed in it when [latest] is 2 or more. */
export const agenda = (latest = 1): MemberAgendaResponse => ({
  meetingId: 'm1',
  status: 'SCHEDULED',
  startsAt: '2026-11-21T05:00:00Z',
  endsAt: '2026-11-26T11:00:00Z',
  timeZone: 'Asia/Dhaka',
  revision: latest,
  latestRevision: latest,
  preview: false,
  lastSeenRevision: latest,
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      title: 'For review',
      items: [
        memberItem('i1', '1', 'Padma Textiles: working capital'),
        memberItem('i2', '2', 'Rupali Foods: term loan', latest >= 2),
      ],
    },
  ],
})

export const invitee = (user: { id: string; name: string }, member: boolean): RoomInviteeResponse => ({
  userId: user.id,
  name: user.name,
  member,
  addedAt: '2026-11-20T06:00:00Z',
})

export const members: MemberResponse[] = [CHAIR, INVITEE, SECRETARY, { id: 'u3', name: 'Rafiq Chowdhury' }].map(
  (p, i) => ({
    id: `mem${String(i)}`,
    kind: 'PERSON',
    person: p,
    role: i === 0 ? 'CHAIR' : i === 2 ? 'SECRETARY' : 'MEMBER',
    attributes: [],
    startsOn: '2026-01-01',
    state: 'IN_OFFICE',
    termNumber: 1,
    version: 1,
    voting: true,
  }),
)

/** Shirin approved matter 1 on revision 1 and is pending on 2; Kamal commented on 1 and declined 2. */
export const tracker: TrackerResponse = {
  items: [
    {
      itemId: 'i1',
      number: '1',
      rows: [
        {
          userId: INVITEE.id,
          name: INVITEE.name,
          state: 'APPROVE',
          revision: 1,
          at: '2026-11-22T04:10:00Z',
          history: [],
        },
        {
          userId: OUTSIDER.id,
          name: OUTSIDER.name,
          state: 'COMMENT',
          comment: 'Ask for the latest stock report.',
          revision: 1,
          at: '2026-11-22T05:00:00Z',
          history: [],
        },
      ],
    },
    {
      itemId: 'i2',
      number: '2',
      rows: [
        { userId: INVITEE.id, name: INVITEE.name, state: 'PENDING', history: [] },
        {
          userId: OUTSIDER.id,
          name: OUTSIDER.name,
          state: 'DECLINE',
          comment: 'The security is too thin.',
          revision: 1,
          at: '2026-11-22T05:05:00Z',
          history: [{ choice: 'APPROVE', revision: 1, at: '2026-11-22T04:55:00Z' }],
        },
      ],
    },
  ],
}

export interface Sent {
  method: string
  path: string
  body: unknown
  ifMatch: string | null
  key: string | null
}

/** Answers for a path (without `/api/v1`) in place of the default. */
export type Answers = Record<string, () => Response>

export const problem = (status: number, reason: string, errors?: { field: string; code: string }[]) => (): Response =>
  HttpResponse.json(
    { status, title: 'Refused', reason, ...(errors ? { errors } : {}) },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

/** The backend for a room's page: every read, and the writes recorded in [sent]. */
export function roomBackend({
  user = SECRETARY,
  meeting = room(),
  roomSummary = summary(),
  agendaDraft = draft(),
  published = agenda(),
  invitees = [invitee(INVITEE, true), invitee(OUTSIDER, false)],
  answers = {},
}: {
  user?: { id: string; name: string }
  meeting?: MeetingResponse | null
  roomSummary?: RoomSummaryResponse
  agendaDraft?: AgendaDraftResponse
  published?: MemberAgendaResponse
  invitees?: RoomInviteeResponse[]
  answers?: Answers
} = {}) {
  const sent: Sent[] = []
  const write = async ({ request }: { request: Request }) => {
    const text = await request.text()
    const call: Sent = {
      method: request.method,
      path: new URL(request.url).pathname.replace('/api/v1', ''),
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ifMatch: request.headers.get('If-Match'),
      key: request.headers.get('Idempotency-Key'),
    }
    sent.push(call)
    const answer = answers[call.path]
    if (answer) return answer()
    if (call.path.endsWith('/remind-reviewers')) return HttpResponse.json({ reminded: 1, at: '2026-11-24T05:05:00Z' })
    if (call.path.endsWith('/invitees') || call.method === 'DELETE') return new HttpResponse(null, { status: 204 })
    if (call.path.endsWith('/sign-offs'))
      return HttpResponse.json({ choice: 'APPROVE', revision: 1, at: '2026-11-24T05:00:00Z' })
    return HttpResponse.json(meeting)
  }
  const handlers = [
    sessionHandler(sessionOf(user)),
    accessHandler([]),
    csrfHandler(),
    myForumsHandler([]),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([
        { id: 'l1', name: 'Internal', rank: 1 },
        { id: 'l2', name: 'Confidential', rank: 2 },
      ]),
    ),
    http.get(`${API}/meetings/m1`, () =>
      meeting ? HttpResponse.json<MeetingResponse>(meeting) : problem(404, 'NOT_FOUND')(),
    ),
    http.get(`${API}/meetings/m1/room`, () => HttpResponse.json<RoomSummaryResponse>(roomSummary)),
    http.get(`${API}/meetings/m1/room/sign-offs`, () => HttpResponse.json<TrackerResponse>(tracker)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json<MemberAgendaResponse>(published)),
    http.get(`${API}/meetings/m1/agenda/draft`, () => HttpResponse.json(agendaDraft)),
    http.get(`${API}/meetings/m1/invitees`, () => HttpResponse.json({ invitees })),
    http.get(`${API}/forums/f1/members`, () => HttpResponse.json<MemberResponse[]>(members)),
    http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: [] })),
    http.post(`${API}/meetings/m1/seen`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API}/meetings/m1/open-room`, write),
    http.post(`${API}/meetings/m1/extend-room`, write),
    http.post(`${API}/meetings/m1/close-room`, write),
    http.post(`${API}/meetings/m1/withdraw`, write),
    http.post(`${API}/meetings/m1/remind-reviewers`, write),
    http.post(`${API}/meetings/m1/invitees`, write),
    http.delete(`${API}/meetings/m1/invitees/:userId`, write),
    http.post(`${API}/meetings/m1/items/:itemId/sign-offs`, write),
  ]
  return { sent, handlers }
}
