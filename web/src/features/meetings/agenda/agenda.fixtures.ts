// What the agenda builder's tests share: a committee's meeting, its agenda, and a server that answers for them.
import { http, HttpResponse } from 'msw'
import type {
  AgendaDraftResponse,
  AgendaItemResponse,
  MeetingPageResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberResponse,
  PublishPreviewResponse,
  SubmissionResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'

const API = `${API_ORIGIN}/api/v1`
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** BRC on Saturday 12 December 2026, 10:00–13:00 in Dhaka (04:00–07:00 UTC). */
export const meeting: MeetingResponse = {
  id: 'm1',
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
  mode: 'HYBRID',
  location: 'Board Room',
  joinUrl: 'https://meet.example/abc',
  joinDetails: null,
  classificationId: 'l1',
  number: null,
  label: null,
  status: 'SCHEDULED',
  statusReason: null,
  relation: 'OFFICER',
  canManage: true,
  guests: [{ userId: 'u7', name: 'Chief Financial Officer', addedAt: '2026-11-01T00:00:00Z' }],
  version: 3,
}

export const levels = [
  { id: 'l0', name: 'Internal', rank: 0, version: 0 },
  { id: 'l1', name: 'Confidential', rank: 1, version: 0 },
  { id: 'l2', name: 'Strictly confidential', rank: 2, version: 0 },
]

export const members: MemberResponse[] = [
  {
    id: 's1',
    kind: 'PERSON',
    person: { id: 'u1', name: 'S. Ali' },
    role: 'CHAIR',
    state: 'IN_OFFICE',
    startsOn: '2026-01-01',
    termNumber: 1,
    version: 0,
    voting: true,
    attributes: [],
  },
  {
    id: 's2',
    kind: 'PERSON',
    person: { id: 'u2', name: 'Demo Director' },
    role: 'MEMBER',
    state: 'IN_OFFICE',
    startsOn: '2026-01-01',
    termNumber: 1,
    version: 0,
    voting: true,
    attributes: [],
  },
  {
    id: 's3',
    kind: 'PERSON',
    person: { id: 'u3', name: 'R. Khan' },
    role: 'MEMBER',
    state: 'IN_OFFICE',
    startsOn: '2026-01-01',
    termNumber: 1,
    version: 0,
    voting: true,
    attributes: [],
  },
]

export const item = (
  over: Partial<AgendaItemResponse> & Pick<AgendaItemResponse, 'id' | 'title'>,
): AgendaItemResponse => ({
  kind: 'ITEM',
  late: 'NONE',
  purpose: 'INFORMATION',
  presenters: [],
  attendees: [],
  titleHidden: false,
  classificationId: 'l1',
  papers: [],
  outOfPack: [],
  subItems: [],
  number: null,
  minutes: null,
  ...over,
})

export const welcome = item({
  id: 'i1',
  title: 'Welcome and apologies',
  kind: 'STANDING',
  standingKind: 'APOLOGIES',
  number: '1',
  minutes: 5,
  localStartsAt: '2026-12-12T10:00:00',
})
export const declarations = item({
  id: 'i2',
  title: 'Declarations of interest',
  kind: 'STANDING',
  standingKind: 'DECLARATIONS',
  number: '2',
  minutes: 5,
  localStartsAt: '2026-12-12T10:05:00',
})
export const termLoan = item({
  id: 'i3',
  title: 'Term loan, Delta Textiles',
  kind: 'SUBMISSION',
  submissionId: 'sub1',
  memoId: 'memo1',
  memoReference: 'CR/HO-CR/2026-27/0042',
  purpose: 'DECISION',
  number: '3',
  minutes: 30,
  localStartsAt: '2026-12-12T10:10:00',
  presenters: [{ userId: 'u3', name: 'R. Khan' }],
  attendees: [{ id: 'u3', name: 'R. Khan' }],
  resolutionSought: 'To approve a term loan',
  papers: [
    {
      id: 'p1',
      source: 'MEMO_DOCUMENT',
      fileId: 'file1',
      title: 'Paper: CR/HO-CR/2026-27/0042',
      classificationId: 'l1',
      late: 'NONE',
      pages: 9,
    },
    {
      id: 'p2',
      source: 'MEMO_ATTACHMENT',
      fileId: 'file2',
      title: 'Security valuation report',
      classificationId: 'l1',
      late: 'NONE',
      pages: 5,
    },
  ],
  outOfPack: [{ fileId: 'file3', source: 'MEMO_ATTACHMENT', title: 'Customer KYC file', classificationId: 'l1' }],
})
export const marketRisk = item({
  id: 'i4',
  title: 'Market risk limits',
  purpose: 'DECISION',
  number: '4',
  minutes: 20,
  localStartsAt: '2026-12-12T10:40:00',
  restrictedTo: [
    { id: 'u1', name: 'S. Ali' },
    { id: 'u2', name: 'Demo Director' },
  ],
  titleHidden: true,
  subItems: [item({ id: 'i5', title: 'VaR back-testing', number: '4.1' })],
})
export const compliance = item({ id: 'i6', title: 'Quarterly compliance report', number: '5' })

export function draftOf(over: Partial<AgendaDraftResponse> = {}): AgendaDraftResponse {
  return {
    meetingId: 'm1',
    started: true,
    origin: 'TEMPLATE',
    currentRevision: 1,
    dirty: true,
    changes: 'ANY',
    canEdit: true,
    canAgree: false,
    chairAgreementRequired: true,
    chairAgreement: {
      by: { id: 'u1', name: 'S. Ali' },
      at: '2026-12-04T08:00:00Z',
      onBehalfBy: { id: 'u9', name: 'Company Secretary' },
      note: 'By email on 4 Dec',
    },
    chairComments: [],
    startsAt: meeting.startsAt,
    endsAt: meeting.endsAt,
    timeZone: 'Asia/Dhaka',
    paperDeadline: '2026-12-05',
    deadlinePassed: false,
    lateMode: 'CHAIR_APPROVAL',
    totalMinutes: 60,
    plannedEndsAt: '2026-12-12T05:00:00Z',
    overrun: false,
    traySize: 1,
    state: 'PUBLISHED',
    revisions: [
      {
        number: 1,
        publishedAt: '2026-12-04T10:00:00Z',
        notified: true,
        publishedBy: { id: 'u9', name: 'Company Secretary' },
      },
    ],
    sections: [
      {
        id: 'sOpen',
        title: 'Opening',
        kind: 'STANDARD',
        membersOnly: false,
        receivesSubmissions: false,
        purpose: 'DECISION',
        minutes: 10,
        items: [welcome, declarations],
      },
      {
        id: 'sDecide',
        title: 'For decision',
        kind: 'STANDARD',
        membersOnly: false,
        receivesSubmissions: true,
        purpose: 'DECISION',
        minutes: 50,
        items: [termLoan, marketRisk],
      },
      {
        id: 'sConsent',
        title: 'Consent items',
        kind: 'CONSENT',
        membersOnly: false,
        receivesSubmissions: false,
        purpose: 'DECISION',
        minutes: 0,
        items: [compliance],
      },
    ],
    version: 7,
    ...over,
  }
}

export const ready: SubmissionResponse = {
  id: 'sub9',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  status: 'ACCEPTED',
  purpose: 'DECISION',
  subjectId: 'memo9',
  subjectType: 'memo',
  memo: { id: 'memo9', reference: 'CR/HO-CR/2026-27/0051', subject: 'Working capital, Orion' },
  presenter: { id: 'u3', name: 'R. Khan' },
  submittedAt: '2026-11-10T00:00:00Z',
  submittedBy: { id: 'u5', name: 'Credit Officer' },
  triagedAt: '2026-11-18T00:00:00Z',
  version: 2,
  waits: false,
}

export interface Call {
  method: string
  path: string
  body: unknown
  ifMatch: string | null
  key: string | null
}

interface Options {
  draft?: AgendaDraftResponse
  /** The answer to a change: the draft, or a problem with its status. */
  answer?: (call: Call) => AgendaDraftResponse | { status: number; problem: object }
  preview?: Partial<PublishPreviewResponse>
  /** The papers waiting for a meeting; one without it. */
  waiting?: SubmissionResponse[]
}

export function setup(options: Options = {}) {
  const calls: Call[] = []
  const state = { draft: options.draft ?? draftOf(), draftReads: 0 }
  const record = async (request: Request): Promise<Call> => {
    const url = new URL(request.url)
    const text = await request.text()
    const call: Call = {
      method: request.method,
      path: url.pathname.replace('/api/v1', ''),
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ifMatch: request.headers.get('If-Match'),
      key: request.headers.get('Idempotency-Key'),
    }
    calls.push(call)
    return call
  }
  const change = async ({ request }: { request: Request }) => {
    const call = await record(request)
    const answer = options.answer?.(call) ?? { ...state.draft, version: state.draft.version + 1 }
    if ('problem' in answer) return HttpResponse.json(answer.problem, { status: answer.status })
    state.draft = answer
    return HttpResponse.json<AgendaDraftResponse>(answer)
  }
  server.use(
    sessionHandler(signedInSession(false)),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/meetings/:id`, () => HttpResponse.json<MeetingResponse>(meeting)),
    http.get(`${API}/meetings/:id/agenda/draft`, () => {
      state.draftReads += 1
      return HttpResponse.json<AgendaDraftResponse>(state.draft)
    }),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json(levels)),
    http.get(`${API}/forums/:id/members`, () => HttpResponse.json<MemberResponse[]>(members)),
    http.get(`${API}/forums/:id/submissions/ready`, () =>
      HttpResponse.json<SubmissionResponse[]>(options.waiting ?? [ready]),
    ),
    http.get(`${API}/forums/:id/meetings`, () =>
      HttpResponse.json<MeetingPageResponse>({
        items: [
          {
            ...meeting,
            id: 'm0',
            label: 'BRC 2/2026',
            startsAt: '2026-10-10T04:00:00Z',
            endsAt: '2026-10-10T07:00:00Z',
            status: 'HELD',
          },
        ],
        nextCursor: null,
      }),
    ),
    http.get(`${API}/meetings/:id/agenda/publish-preview`, () =>
      HttpResponse.json<PublishPreviewResponse>({
        meetingId: 'm1',
        revision: 2,
        started: true,
        noteRequired: true,
        meetingNotScheduled: false,
        chairAgreementMissing: false,
        nothingToPublish: false,
        unreadablePapers: [],
        awaitingChair: [],
        changes: [
          { itemId: 'i5', title: 'VaR back-testing', number: '4.1', flags: ['ADDED'], removed: false },
          {
            itemId: 'i3',
            title: 'Term loan, Delta Textiles',
            number: '3',
            previousNumber: '4',
            flags: ['MOVED', 'PAPER_REPLACED'],
            removed: false,
          },
        ],
        version: state.draft.version,
        ...options.preview,
      }),
    ),
    http.get(`${API}/meetings/:id/agenda/preview`, ({ request }) =>
      HttpResponse.json<MemberAgendaResponse>({
        meetingId: 'm1',
        preview: true,
        revision: null,
        latestRevision: 1,
        startsAt: meeting.startsAt,
        endsAt: meeting.endsAt,
        timeZone: 'Asia/Dhaka',
        status: 'SCHEDULED',
        sections: [
          {
            id: 'sDecide',
            title: 'For decision',
            kind: 'STANDARD',
            membersOnly: false,
            items: [
              {
                id: 'i4',
                access: new URL(request.url).searchParams.get('as') === 'u3' ? 'HIDDEN' : 'FULL',
                number: '4',
                title: new URL(request.url).searchParams.get('as') === 'u3' ? null : 'Market risk limits',
                kind: 'ITEM',
                late: 'NONE',
                changes: [],
                papers: [],
                presenters: [],
                subItems: [],
                links: [],
              },
            ],
          },
        ],
      }),
    ),
    http.post(`${API}/meetings/:id/agenda`, change),
    http.post(`${API}/meetings/:id/agenda/*`, change),
    http.patch(`${API}/meetings/:id/agenda/*`, change),
  )
  return { calls, state }
}

/**
 * An agenda that answers changes as the server does, for tests that make several in a row: items added (with the
 * section's usual purpose, as the server gives it), changed and removed.
 */
export function live(draft: AgendaDraftResponse): (call: Call) => AgendaDraftResponse {
  let now = draft
  let added = 0
  return (call) => {
    // /meetings/m1/agenda/items/i3/remove
    const [, , , , , id, act] = call.path.split('/')
    const body = (call.body ?? {}) as Partial<AgendaItemResponse> & { sectionId?: string }
    const sections = now.sections.map((s) => {
      if (call.path.endsWith('/items') && s.id === body.sectionId) {
        added += 1
        const fresh = item({
          id: `new${String(added)}`,
          title: body.title ?? ready.memo?.subject ?? '',
          ...(body.kind ? { kind: body.kind } : {}),
          ...(body.submissionId ? { submissionId: body.submissionId } : {}),
          purpose: s.purpose,
          number: String(100 + added),
        })
        return { ...s, items: [...s.items, fresh] }
      }
      if (act === 'remove') return { ...s, items: s.items.filter((i) => i.id !== id) }
      if (call.method === 'PATCH') {
        const { title, purpose, minutes, resolutionSought } = body
        return {
          ...s,
          items: s.items.map((i) =>
            i.id === id
              ? { ...i, title: title ?? i.title, purpose: purpose ?? 'INFORMATION', minutes, resolutionSought }
              : i,
          ),
        }
      }
      return s
    })
    now = { ...now, sections, version: now.version + 1 }
    return now
  }
}

export const last = (calls: Call[]) => calls.at(-1)
