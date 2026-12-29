import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import type {
  AnnotatedCopyResponse,
  AnnotationListResponse,
  AnnotationRecipientsResponse,
  MyMemoPage,
  MyRoomsResponse,
  MyVotesResponse,
  ApprovalsDashboard,
  BoxPage,
  CommitteeWorkResponse,
  ForumResponse,
  ForumTypeImpactView,
  Health,
  InboxPage,
  InboxSummary,
  LateRequestsResponse,
  NotificationPage,
  PasswordRules,
  GivenActionsResponse,
  MeetingCommitteeResponse,
  WaitingCommitteeRequestResponse,
  MemoActionsResponse,
  MemoMeetingsResponse,
  MemoSignaturesView,
  MySignature,
  MySignaturesPage,
  MySigningCertificateView,
  SigningPreviewView,
  SigningStatusView,
  SavedSearchView,
  MyAccess,
  MyActionsQuery,
  MyActionsResponse,
  MeetingActionsResponse,
  MeetingSummaryResponse,
  MyForumResponse,
  MemoVisitView,
  Session,
  SubmissionResponse,
  SuggestedDueResponse,
  Branding,
  DirectorMode,
  PlatformHealth,
  PlatformSession,
  Term,
  Terms,
  TypeCommitteesView,
  WatchSettings,
  WatchStatus,
} from '@/api/generated/types.gen'

// jsdom has no origin for relative URLs; the generated client uses baseUrl "/" which resolves against this.
export const API_ORIGIN = 'http://localhost:3000'

/** The public status: the overall state only (ADR-0016 amendment 2026-12-12). */
export const healthyResponse: Health = { status: 'UP', checkedAt: '2026-10-14T10:00:00Z' }

/**
 * The live channel (E07 T4) as a server with live updates switched off answers it: 404, so the frame's live client polls
 * and opens nothing more. The client's own tests drive a fake stream (`lib/live/client.test.ts`).
 */
export const liveOffHandler = () =>
  http.get(`${API_ORIGIN}/api/v1/live`, () =>
    HttpResponse.json({ type: 'about:blank', title: 'Not Found', status: 404, detail: 'Not found' }, { status: 404 }),
  )

/** Handlers are typed from the generated API types, so mocks cannot drift from the contract (TESTING_STRATEGY §4). */
export const healthHandler = (body: Health = healthyResponse, status = 200) =>
  http.get(`${API_ORIGIN}/api/v1/health`, () => HttpResponse.json<Health>(body, { status }))

/** The operator console's status per service: one scanner down, the document server not set up. */
export const platformHealthResponse: PlatformHealth = {
  status: 'DEGRADED',
  checkedAt: '2026-10-14T10:00:00Z',
  components: [
    { name: 'database', status: 'UP' },
    { name: 'objectStorage', status: 'UP' },
    { name: 'documentServer', status: 'DISABLED' },
    { name: 'malwareScanner', status: 'DOWN' },
    { name: 'mail', status: 'UP' },
  ],
}

export const platformHealthHandler = (body: PlatformHealth = platformHealthResponse, status = 200) =>
  http.get(`${API_ORIGIN}/api/v1/platform/health`, () => HttpResponse.json<PlatformHealth>(body, { status }))

export const anonymousSession: Session = { state: 'ANONYMOUS', organisation: 'Bank of Example' }

export const signedInSession = (tenantAdmin = false): Session => ({
  state: 'AUTHENTICATED',
  organisation: 'Bank of Example',
  user: {
    id: '01900000-0000-7000-8000-0000000000aa',
    email: 'nadia@bank.example',
    displayName: 'Nadia Karim',
    tenantAdmin,
  },
})

export const sessionHandler = (body: Session = anonymousSession) =>
  http.get(`${API_ORIGIN}/api/v1/auth/session`, () => HttpResponse.json<Session>(body))

/** The CSRF endpoint sets the cookie the client echoes in X-XSRF-TOKEN (jsdom keeps it in document.cookie). */
export const csrfHandler = () =>
  http.get(`${API_ORIGIN}/api/v1/auth/csrf`, () => {
    document.cookie = 'XSRF-TOKEN=test-csrf-token; path=/'
    return new HttpResponse(null, { status: 204 })
  })

/** `GET /me/access`: what the signed-in user may do; by default only the implicit user role (directory.read). */
export const accessHandler = (permissions: string[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
    HttpResponse.json<MyAccess>({
      permissions: ['directory.read', ...permissions].map((key) => ({ key, tenantWide: true, scopeUnitIds: [] })),
      clearance: { rank: 0, name: 'Public' },
    }),
  )

/** Default handlers: every test starts from a healthy backend and an anonymous visitor, and overrides what it needs. */
/** The bell polls the unread count on every signed-in page (E06). */
export const unreadHandler = (count = 0) =>
  http.get(`${API_ORIGIN}/api/v1/me/notifications/unread-count`, () => HttpResponse.json({ count }))

/** Branding (E07): the default look unless a test sets colours or a logo. */
export const brandingHandler = (body: Partial<Branding> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/branding`, () =>
    HttpResponse.json<Branding>({ organisation: 'Bank of Example', version: 0, ...body }),
  )

/** The organisation's terms (ADR-0032): none by default, so the standard words. */
export const termsHandler = (terms: Term[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/terms`, ({ request }) =>
    HttpResponse.json<Terms>({ locale: new URL(request.url).searchParams.get('locale') ?? 'en', terms, version: 0 }),
  )

/** The operator console's session (ADR-0031); anonymous unless a test signs in. */
export const platformSessionHandler = (body: PlatformSession = { state: 'ANONYMOUS' }) =>
  http.get(`${API_ORIGIN}/api/v1/platform/auth/session`, () => HttpResponse.json<PlatformSession>(body))

/** The team view (E05): 403 unless a test gives the user a unit to oversee, so the inbox hides the Team tab. */
export const noTeamHandler = () =>
  http.get(`${API_ORIGIN}/api/v1/inbox/team`, () =>
    HttpResponse.json({ type: 'about:blank', title: 'Forbidden', status: 403 }, { status: 403 }),
  )

/** Whether the user follows a memo (E05): not, unless a test says so. */
export const watchStatusHandler = (body: WatchStatus = { watching: false }) =>
  http.get(`${API_ORIGIN}/api/v1/memos/:id/watch`, () => HttpResponse.json<WatchStatus>(body))

/** How the user follows memos (E05): the defaults, auto-follow on and a daily digest. */
export const watchSettingsHandler = (body: WatchSettings = { autoWatch: true, email: 'DIGEST' }) =>
  http.get(`${API_ORIGIN}/api/v1/me/watch-settings`, () => HttpResponse.json<WatchSettings>(body))

/** The committees the user sits on (Phase 4 E01): none, unless a test says so; the home page asks for them. */
export const myForumsHandler = (body: MyForumResponse[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/me/forums`, () => HttpResponse.json<MyForumResponse[]>(body))

/** The committees the user runs as secretary, with their work (web redesign E11 T7): none, unless a test says so. */
export const myCommitteeWorkHandler = (body: CommitteeWorkResponse = { committees: [] }) =>
  http.get(`${API_ORIGIN}/api/v1/me/committee-work`, () => HttpResponse.json<CommitteeWorkResponse>(body))

/**
 * A committee type's draft impact and the committees using a type (web redesign E11 T8): none, unless a test says so;
 * the committee type's page asks for them.
 */
export const forumTypeImpactHandlers = (
  impact: ForumTypeImpactView = { committees: [], restricted: 0, warnings: 0 },
  used: TypeCommitteesView = { committees: [], restricted: 0 },
) => [
  http.get(`${API_ORIGIN}/api/v1/admin/forum-types/:typeId/versions/:number/impact`, () =>
    HttpResponse.json<ForumTypeImpactView>(impact),
  ),
  http.get(`${API_ORIGIN}/api/v1/admin/forum-types/:typeId/committees`, () =>
    HttpResponse.json<TypeCommitteesView>(used),
  ),
]

/** A memo's actions (`GET /memos/{id}/actions`): none, and none to give. */
export const memoActionsHandler = (body: Partial<MemoActionsResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/memos/:memoId/actions`, ({ params }) =>
    HttpResponse.json<MemoActionsResponse>({ memoId: String(params.memoId), actions: [], mayGive: false, ...body }),
  )

/** The actions given at a meeting without a committee (ADR-0087): none, and none to give, unless a test says so. */
export const givenActionsHandler = (body: Partial<GivenActionsResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/given-actions`, ({ params }) =>
    HttpResponse.json<GivenActionsResponse>({
      meetingId: String(params.meetingId),
      actions: [],
      mayGive: false,
      ...body,
    }),
  )

/** Making a meeting formal (ADR-0088): no committee asked and no meeting linked, unless a test says so. */
export const meetingCommitteeHandler = (body: Partial<MeetingCommitteeResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/committee`, () =>
    HttpResponse.json<MeetingCommitteeResponse>({ continuedIn: [], ...body }),
  )

/** The meetings the reader's committees are asked to hold: none, unless a test says so; Meetings asks for them. */
export const committeeRequestsHandler = (body: WaitingCommitteeRequestResponse[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/me/committee-requests`, () =>
    HttpResponse.json<WaitingCommitteeRequestResponse[]>(body),
  )

/** A memo's committee papers (Phase 4 E02): none, unless a test says so; the memo page asks for them. */
export const memoPapersHandler = (body: SubmissionResponse[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/memos/:memoId/forum-submissions`, () => HttpResponse.json<SubmissionResponse[]>(body))
/** The meetings a memo is on (ADR-0086): none, unless a test says so; the memo page asks for them. */
export const memoMeetingsHandler = (body: MemoMeetingsResponse = { meetings: [], papers: 1, requests: [] }) =>
  http.get(`${API_ORIGIN}/api/v1/memos/:memoId/meetings`, () => HttpResponse.json<MemoMeetingsResponse>(body))
/** The user's meetings (Phase 4 E03): none, unless a test says so; the home page and My committees ask for them. */
/** The committees the viewer may see (`GET /forums`): none unless a test says (Meetings asks, for Schedule a meeting). */
export const forumsListHandler = (body: ForumResponse[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/forums`, () => HttpResponse.json<ForumResponse[]>(body))

export const myMeetingsHandler = (body: MeetingSummaryResponse[] = []) =>
  http.get(`${API_ORIGIN}/api/v1/me/meetings`, () => HttpResponse.json<MeetingSummaryResponse[]>(body))

/** The late papers the viewer decides on a meeting (Phase 4 E04): none, unless a test says so; the meeting page asks. */
export const lateRequestsHandler = (requests: LateRequestsResponse['requests'] = [], version = 7) =>
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/agenda/late-requests`, ({ params }) =>
    HttpResponse.json<LateRequestsResponse>({ meetingId: String(params.meetingId), requests, version }),
  )

/** "My actions" (Phase 4 E07 T11): none, unless a test says so; the inbox asks for the counts of its tab. */
export const myActionsHandler = (body: Partial<MyActionsResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/me/actions`, ({ request }) =>
    HttpResponse.json<MyActionsResponse>({
      tab: (new URL(request.url).searchParams.get('tab') ?? 'MINE') as MyActionsResponse['tab'],
      items: [],
      counts: { mine: 0, toVerify: 0, contributing: 0 },
      nextCursor: null,
      keys: [],
      parts: {},
      total: 0,
      markedDone: {},
      ...body,
    }),
  )

/** My actions' list in the Inbox, asked by POST with its filters (2026-12-14): none, unless a test says so. */
export const myActionsQueryHandler = (body: Partial<MyActionsResponse> = {}) =>
  http.post(`${API_ORIGIN}/api/v1/me/actions/query`, async ({ request }) =>
    HttpResponse.json<MyActionsResponse>({
      tab: ((await request.json()) as MyActionsQuery).tab ?? 'MINE',
      items: [],
      counts: { mine: 0, toVerify: 0, contributing: 0 },
      nextCursor: null,
      keys: [],
      parts: {},
      total: 0,
      markedDone: {},
      ...body,
    }),
  )

/** A meeting's actions (Phase 4 E07 T10): none, unless a test says so; the meeting page and the decision panel ask. */
export const meetingActionsHandler = (body: Partial<MeetingActionsResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/actions`, ({ params }) =>
    HttpResponse.json<MeetingActionsResponse>({ meetingId: String(params.meetingId), actions: [], drafts: 0, ...body }),
  )

/**
 * A meeting's board book (Phase 5 E01 T5): 404, as for anyone who is not one of its officers, unless a test says so; the
 * officers' Agenda tab asks.
 */
export const meetingBookHandler = () =>
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/book`, () =>
    HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 }),
  )

/** The reader's own annotations (Phase 5 E04): none, unless a test says so; the book viewer reads them once per copy. */
export const bookAnnotationsHandler = (body: Partial<AnnotationListResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/book/annotations`, () =>
    HttpResponse.json<AnnotationListResponse>({ mine: [], shared: [], elsewhere: [], ...body }),
  )

/**
 * Whom a note can be shared with, and the reader's copy with notes (Phase 5 E04 T6): no one else, and none prepared,
 * unless a test says so.
 */
export const bookAnnotationExtrasHandlers = () => [
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/book/annotations/recipients`, () =>
    HttpResponse.json<AnnotationRecipientsResponse>({ members: [], secretary: false }),
  ),
  http.get(`${API_ORIGIN}/api/v1/meetings/:meetingId/book/copies/:copyId/annotated/status`, () =>
    HttpResponse.json<AnnotatedCopyResponse>({ state: 'NONE' }),
  ),
]

/** The committee type's suggested due date (E07 follow-up): by the next meeting, with no date, unless a test says so. */
export const suggestedDueHandler = (body: Partial<SuggestedDueResponse> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/forums/:forumId/actions/suggested-due`, ({ params }) =>
    HttpResponse.json<SuggestedDueResponse>({
      forumId: String(params.forumId),
      defaultDue: 'NEXT_MEETING',
      basis: 'NEXT_MEETING',
      ...body,
    }),
  )

/** The visit every memo page makes (redesign E05 T14): a first visit, so no card and no New tags, unless a test says so. */
export const memoVisitHandler = (body: MemoVisitView = {}) =>
  http.post(`${API_ORIGIN}/api/v1/memos/:id/visits`, () => HttpResponse.json<MemoVisitView>(body))

/**
 * Home's own reads (redesign E04 T10): no task, no notification and no saved search unless a test says so. Every test
 * that renders `/` gets them (the team view, meetings and committees above serve Home too).
 */
export const homeReadsHandlers = () => [
  http.get(`${API_ORIGIN}/api/v1/inbox/tasks`, () => HttpResponse.json<InboxPage>({ items: [], nextCursor: null })),
  http.get(`${API_ORIGIN}/api/v1/me/signatures`, () => HttpResponse.json<MySignaturesPage>({ items: [] })),
  // Your memos (E04 T11): none in any box.
  http.get(`${API_ORIGIN}/api/v1/memos`, () => HttpResponse.json<BoxPage>({ items: [], nextCursor: null })),
  // Home's fourth figure: nothing overdue, and no decision yet.
  http.get(`${API_ORIGIN}/api/v1/dashboards/approvals`, () =>
    HttpResponse.json<ApprovalsDashboard>({
      scope: 'me',
      from: '2026-08-24',
      to: '2026-11-17',
      overdue: 0,
      pendingByAge: [],
      pendingByPerson: [],
      cycleTimes: [],
      throughput: [],
    }),
  ),
  http.get(`${API_ORIGIN}/api/v1/me/notifications`, () => HttpResponse.json<NotificationPage>({ items: [] })),
  http.get(`${API_ORIGIN}/api/v1/saved-searches`, () => HttpResponse.json<SavedSearchView[]>([])),
  // Votes waiting for you (Phase 5 E05 T9): none, so the card stays away.
  http.get(`${API_ORIGIN}/api/v1/me/votes`, () => HttpResponse.json<MyVotesResponse>({ items: [] })),
  // To review (Phase 5 E09 T7): no review room, so the card stays away.
  http.get(`${API_ORIGIN}/api/v1/me/review-rooms`, () => HttpResponse.json<MyRoomsResponse>({ rooms: [] })),
]

/**
 * My tasks (redesign E04 T6): `POST /inbox/tasks/query`, answering [page] (no task by default) whatever the body. Every
 * test that renders `/inbox` gets it.
 */
export const myTasksHandler = (page: InboxPage = { items: [], nextCursor: null, total: 0 }) =>
  http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, () => HttpResponse.json<InboxPage>(page))

/**
 * The Inbox's memo lists (2026-12-14): `POST /inbox/memos/query`, answering [page] (no memo by default) whatever the
 * body. Every test that renders `/inbox` gets it (Waiting for you asks for the memos sent back).
 */
export const myMemosHandler = (page: MyMemoPage = { items: [], nextCursor: null, total: 0 }) =>
  http.post(`${API_ORIGIN}/api/v1/inbox/memos/query`, () => HttpResponse.json<MyMemoPage>(page))

/**
 * The Inbox's summary (redesign E04 T11): the sidebar's badge, Home's figures and the My tasks tab's count read it
 * on every signed-in page. Nothing waiting unless a test says so.
 */
export const inboxSummaryHandler = (body: Partial<InboxSummary> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/inbox/summary`, () =>
    HttpResponse.json<InboxSummary>({
      tasks: 0,
      overdue: 0,
      dueThisWeek: 0,
      inReview: 0,
      returned: 0,
      weekEndsAt: '2026-11-13T00:00:00Z',
      ...body,
    }),
  )

/** The organisation's password rules (`GET /auth/password-rules`, E06-h): 12 to 128 characters unless a test says. */
export const passwordRulesHandler = (body: PasswordRules = { minLength: 12, maxLength: 128 }) =>
  http.get(`${API_ORIGIN}/api/v1/auth/password-rules`, () => HttpResponse.json<PasswordRules>(body))

/** Signing (Phase 5 E06): switched off unless a test switches it on, so no signature part shows. */
export const signingStatusHandler = (
  body: SigningStatusView = { enabled: false, provider: 'NONE', level: 'PADES_B_B', anchors: [] },
) => http.get(`${API_ORIGIN}/api/v1/signatures/status`, () => HttpResponse.json<SigningStatusView>(body))

/** The signer's own certificate (`GET /me/signing-certificate`, E06 T6): none (404) unless a test gives one. */
export const mySigningCertificateHandler = (body?: MySigningCertificateView) =>
  http.get(`${API_ORIGIN}/api/v1/me/signing-certificate`, () =>
    body
      ? HttpResponse.json<MySigningCertificateView>(body)
      : HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 }),
  )

/** Simple view (Phase 5 E08): off and not offered, unless a test says so. */
export const directorModeHandler = (
  body: DirectorMode = { choice: 'AUTO', on: false, available: false, byDefault: false },
) => http.get(`${API_ORIGIN}/api/v1/me/director-mode`, () => HttpResponse.json<DirectorMode>(body))

/** The user's saved signature (ADR-0084): none, unless a test says so. */
export const mySignatureHandler = (body: Partial<MySignature> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/me/signature`, () => HttpResponse.json<MySignature>({ name: 'Nadia Karim', ...body }))

/** What approving places (ADR-0084): the printed name and position, unless a test says so; the approve dialog asks. */
export const signingPreviewHandler = (body: Partial<SigningPreviewView> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/memos/:id/signing-preview`, () =>
    HttpResponse.json<SigningPreviewView>({ required: false, name: 'Nadia Karim', ...body }),
  )

/** The signatures on a memo's document (ADR-0084): none, unless a test says so. */
export const memoSignaturesHandler = (body: Partial<MemoSignaturesView> = {}) =>
  http.get(`${API_ORIGIN}/api/v1/memos/:id/signatures`, () =>
    HttpResponse.json<MemoSignaturesView>(body as MemoSignaturesView),
  )

export const server = setupServer(
  mySignatureHandler(),
  signingPreviewHandler(),
  memoSignaturesHandler(),
  directorModeHandler(),
  passwordRulesHandler(),
  signingStatusHandler(),
  mySigningCertificateHandler(),
  ...homeReadsHandlers(),
  myTasksHandler(),
  myMemosHandler(),
  inboxSummaryHandler(),
  healthHandler(),
  liveOffHandler(),
  platformHealthHandler(),
  sessionHandler(),
  csrfHandler(),
  accessHandler(),
  unreadHandler(),
  brandingHandler(),
  termsHandler(),
  platformSessionHandler(),
  noTeamHandler(),
  watchStatusHandler(),
  watchSettingsHandler(),
  myForumsHandler(),
  myCommitteeWorkHandler(),
  ...forumTypeImpactHandlers(),
  memoPapersHandler(),
  memoActionsHandler(),
  givenActionsHandler(),
  meetingCommitteeHandler(),
  committeeRequestsHandler(),
  memoMeetingsHandler(),
  myMeetingsHandler(),
  forumsListHandler(),
  lateRequestsHandler(),
  myActionsHandler(),
  myActionsQueryHandler(),
  meetingActionsHandler(),
  meetingBookHandler(),
  bookAnnotationsHandler(),
  ...bookAnnotationExtrasHandlers(),
  suggestedDueHandler(),
  memoVisitHandler(),
)
