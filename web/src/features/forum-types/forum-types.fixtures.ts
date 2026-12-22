// The committee type editor's test data (Phase 4 E01 T4 on): types, a published version, a draft and a version in review,
// and the API's answers, shared by the editor's test files (Phase 5 E03 T6 added the Board book section's).
import { http, HttpResponse } from 'msw'
import type {
  ClassificationLevel,
  ForumTypePresetResponse,
  ForumTypeResponse,
  ForumTypeVersionResponse,
  QuorumPreviewRequest,
  QuorumResult,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, sessionHandler, signedInSession } from '@/test/msw'

export const BASE = `${API_ORIGIN}/api/v1/admin/forum-types`

const boardCommittee: ForumTypeResponse = {
  id: 't1',
  code: 'BC',
  name: 'Board committee',
  active: true,
  publishedVersion: 2,
  openVersion: 3,
  openState: 'IN_REVIEW',
  openSubmittedBy: { id: 'u2', name: 'Admin Two' },
  committees: 2,
}

export const types: ForumTypeResponse[] = [
  boardCommittee,
  {
    id: 't2',
    code: 'MC',
    name: 'Management committee',
    active: true,
    publishedVersion: 1,
    openVersion: 2,
    openState: 'DRAFT',
    committees: 1,
  },
  { id: 't3', code: 'BOARD', name: 'Board', active: false, publishedVersion: 1, committees: 0 },
]

export const published: ForumTypeVersionResponse = {
  number: 2,
  state: 'PUBLISHED',
  revision: 4,
  name: 'Board committee',
  description: 'Committees of the Board',
  memberAttributes: [
    { key: 'independent', label: 'Independent' },
    { key: 'nonExecutive', label: 'Non-executive' },
  ],
  quorum: {
    counts: 'VOTING',
    basis: 'IN_OFFICE',
    threshold: { kind: 'MAJORITY' },
    minimum: 2,
    required: [['CHAIR', 'VICE_CHAIR']],
    composition: [{ attribute: 'independent', majority: true }],
    alternatesCount: true,
    remoteCounts: true,
    recusedCount: false,
  },
  outcomes: [
    { kind: 'APPROVED', label: 'Approved', resolution: true },
    { kind: 'NOTED', label: 'Noted', resolution: false },
  ],
  termPolicy: { termMonths: 36, maxTerms: 3, reminderDays: [42, 1] },
  submissionPolicy: { deadlineWorkingDays: 5, lateMode: 'CHAIR_APPROVAL', triageWorkingDays: 5 },
  agenda: {
    chairAgreement: true,
    sections: [
      {
        title: 'Opening',
        kind: 'STANDARD',
        membersOnly: false,
        receivesSubmissions: false,
        items: [{ title: 'Welcome and apologies', standingKind: 'APOLOGIES', purpose: 'INFORMATION', minutes: 5 }],
      },
      { title: 'For decision', kind: 'STANDARD', membersOnly: false, receivesSubmissions: true, items: [] },
    ],
  },
  meetings: {
    invitationTitle: 'NAME',
    neutralTitle: 'Committee meeting',
    replyDeadlineWorkingDays: 2,
    replyReminder: true,
    meetingReminder: true,
    quorumOverride: 'NEVER',
  },
  minutes: {
    approval: 'AT_NEXT_MEETING',
    signing: { minutes: ['CHAIR', 'SECRETARY'], extracts: ['ISSUER'] },
    circulationWorkingDays: 5,
    draftWorkingDays: 10,
    memoResumes: 'AT_MEETING_END',
    resolutionNumbering: {
      parts: [
        { kind: 'COMMITTEE_CODE' },
        { kind: 'TEXT', text: '/' },
        { kind: 'YEAR', digits: 4 },
        { kind: 'TEXT', text: '/' },
        { kind: 'SEQUENCE', digits: 3 },
      ],
      reset: 'YEARLY',
      fyStartMonth: 7,
    },
  },
  actions: {
    amberWorkingDays: 10,
    staleWorkingDays: 20,
    dueChange: 'SECRETARY_AGREES',
    verifiedBy: 'SECRETARY',
    evidenceRequired: false,
    defaultDue: 'NEXT_MEETING',
    defaultDueWorkingDays: 20,
    updateRequestWorkingDays: 5,
    definitionKey: 'action-item',
  },
  voting: {
    meeting: { threshold: { kind: 'MAJORITY' }, base: 'VOTES_CAST', abstentionsInBase: false, tie: 'NOT_CARRIED' },
    circular: {
      threshold: { kind: 'MAJORITY' },
      base: 'ELIGIBLE_IN_OFFICE',
      abstentionsInBase: false,
      tie: 'NOT_CARRIED',
    },
    quorumOfVotes: { threshold: { kind: 'MAJORITY' }, minimum: 1 },
    circularResolutions: true,
    approvals: true,
    writtenConsent: false,
    deadlineDays: 7,
    maxDeadlineDays: 30,
    reminderHours: 24,
    stepUpToVote: true,
    onBehalf: true,
    secretBallot: 'NEVER',
  },
  book: { members: 'PRINT', idleMinutes: 15 },
  rooms: { maxDays: 30, reminderHours: 24, stepUpToSignOff: true },
  retention: { years: 10, from: 'MEETING' },
  createdAt: '2026-11-18T08:00:00Z',
}

export const draft: ForumTypeVersionResponse = { ...published, number: 3, state: 'DRAFT', revision: 5 }
export const inReview: ForumTypeVersionResponse = {
  ...draft,
  state: 'IN_REVIEW',
  quorum: { ...published.quorum, threshold: { kind: 'FRACTION', numerator: 2, denominator: 3 } },
  outcomes: [
    { kind: 'APPROVED', label: 'Sanctioned', resolution: true },
    { kind: 'NOTED', label: 'Noted', resolution: false },
  ],
  meetings: { ...published.meetings, invitationTitle: 'NEUTRAL', neutralTitle: 'Board committee meeting' },
  minutes: {
    ...published.minutes,
    approval: 'BY_CIRCULATION',
    resolutionNumbering: { ...published.minutes.resolutionNumbering, reset: 'FINANCIAL_YEAR' },
  },
  actions: { ...published.actions, staleWorkingDays: 0, dueChange: 'OWNER_WITH_REASON', evidenceRequired: true },
  voting: {
    ...published.voting,
    meeting: { ...published.voting.meeting, tie: 'CHAIR_CASTING' },
    secretBallot: 'ALLOWED',
  },
  submittedBy: { id: 'u2', name: 'Admin Two' },
  submittedAt: '2026-11-18T10:20:00Z',
}

export const preview: QuorumResult = {
  basis: 7,
  needed: 4,
  present: 4,
  quorate: false,
  unmet: [{ kind: 'COMPOSITION', needed: 3, actual: 2, attribute: 'independent', majority: true }],
}

export function handlers(
  given: ForumTypeVersionResponse[] | (() => ForumTypeVersionResponse[]),
  permissions = ['forum.types.manage', 'forum.types.approve'],
  previews: QuorumPreviewRequest[] = [],
) {
  const versions = () => (typeof given === 'function' ? given() : given)
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(permissions),
    csrfHandler(),
    http.get(BASE, () => HttpResponse.json<ForumTypeResponse[]>(types)),
    http.get(`${BASE}/presets`, () =>
      HttpResponse.json<ForumTypePresetResponse[]>([
        { key: 'BOARD', name: 'Board', settings: {} },
        { key: 'BOARD_COMMITTEE', name: 'Board committee', settings: {} },
        { key: 'MANAGEMENT_COMMITTEE', name: 'Management committee', settings: {} },
      ]),
    ),
    http.get(`${BASE}/:id`, ({ params }) =>
      HttpResponse.json<ForumTypeResponse>(types.find((t) => t.id === params.id) ?? boardCommittee),
    ),
    http.get(`${BASE}/:id/versions`, () => HttpResponse.json(versions())),
    http.get(`${BASE}/:id/versions/:number`, ({ params }) =>
      HttpResponse.json(versions().find((v) => String(v.number) === params.number) ?? published),
    ),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>([{ id: 'l0', name: 'Internal', rank: 0 } as ClassificationLevel]),
    ),
    http.post(`${API_ORIGIN}/api/v1/forums/quorum-preview`, async ({ request }) => {
      previews.push((await request.json()) as QuorumPreviewRequest)
      return HttpResponse.json<QuorumResult>(preview)
    }),
  ]
}
