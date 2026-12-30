import type { SignedInRole } from './roles'

/**
 * Every route of the app (redesign E10 T2, the app sweep): each page with who opens it, how a seeded example address
 * is found, and the close whose keyboard and 400 % pass covers it. `routes.test.ts` fails when a file under
 * `src/routes/` is not listed here, so a new page cannot miss the sweep (`smoke/app-sweep.spec.ts`).
 *
 * Nothing here imports Playwright: the unit test reads the list in Vitest.
 */

/** Who opens a page: a demo role, nobody (signed out), or the demo operator on the console's host. */
export type Who = SignedInRole | 'anonymous' | 'operator' | 'visitor'

/** The API as [Who] sees it, for finding a seeded example: `/api/v1` is added to [path]. */
export interface Api {
  get: <T>(path: string) => Promise<T>
  post: <T>(path: string, body: unknown) => Promise<T>
}

export interface PageRoute {
  kind: 'page'
  /** The route file, from `src/routes/`. */
  file: string
  /** The address, with its parameters as the router writes them. */
  path: string
  /**
   * Who the sweep opens it as. `visitor` is a signed-out visitor on the console's host, `operator` the demo operator
   * there.
   */
  who: Who
  /** A seeded example: the path itself, or found through the API as [who]. */
  example?: (api: Api) => Promise<string>
  /**
   * The close whose keyboard and 400 % pass tabs through this page (`e2e/focus.ts`), with its spec. Left out, the
   * sweep's own pass covers it.
   */
  keyboard?: string
  /** How the sweep opens it, when not simply by its address. */
  note?: string
  /**
   * A third-party frame in the page: the document server's editor (ONLYOFFICE, ADR-0037), on the nightly's full stack.
   * Its insides are its own markup, which we cannot change, so axe leaves them out and the keyboard pass stops at it.
   * The frame element is ours and stays checked: it has a title (`frame-title`). E10 T1, nightly 47677833515.
   */
  embedded?: string
}

/** The document server's editor frame, as its script names it (`document-editing.spec.ts` finds it the same way). */
export const EDITOR_FRAME = 'iframe[name="frameEditor"]'

export interface OtherRoute {
  /** A layout (it frames other routes and has no page) or a redirect (it sends the visitor to another route). */
  kind: 'layout' | 'redirect'
  file: string
  path: string
  note: string
}

export type Route = PageRoute | OtherRoute

const E04 = 'E04 T14 (home.spec, inbox.spec)'
const E05 = 'E05 T20 (memo-page.spec)'
const E06 = 'E06 T10 (finding-account.spec)'
const E07 = 'E07 T12 (admin-pages.spec)'
const E08 = 'E08 T5 (platform.spec)'
const E09 = 'E09 T13 (committee-pages.spec)'

/** The first of [items] that [has], or an error naming [what] (the demo seed has every one of these). */
function first<T>(items: T[], what: string, has: (item: T) => boolean = () => true): T {
  const found = items.find(has)
  if (!found) throw new Error(`the demo has no ${what}`)
  return found
}

const listOf = <T>(page: T[] | { items: T[] }): T[] => (Array.isArray(page) ? page : page.items)

async function committee(api: Api, code: string): Promise<string> {
  const forums = await api.get<{ id: string; code: string }[] | { items: { id: string; code: string }[] }>('/forums')
  return first(listOf(forums), `committee ${code}`, (f) => f.code === code).id
}

/** The Management Credit Committee's held "Monthly credit review" (the demo's, Phase 4 E08). */
async function heldMeeting(api: Api): Promise<string> {
  const mcc = await committee(api, 'MCC')
  const held = await api.get<{ items: { id: string; title?: string | null }[] }>(
    `/forums/${mcc}/meetings?status=MINUTES_APPROVED&status=HELD`,
  )
  return (held.items.find((m) => m.title === 'Monthly credit review') ?? first(held.items, 'held MCC meeting')).id
}

/** One of Demo User's own memos: a draft, else one sent. */
async function aMemo(api: Api): Promise<string> {
  const drafts = await api.get<{ items: { id: string }[] }>('/memos?box=drafts&limit=1')
  const sent = drafts.items.length ? drafts : await api.get<{ items: { id: string }[] }>('/memos?box=sent&limit=1')
  return first(sent.items, 'memo of Demo User').id
}

/**
 * A memo of Demo User's with a document, for the document page: one sent, which always has one (a draft may have none
 * yet, and the page then has only its way back and its state).
 */
async function aMemoWithDocument(api: Api): Promise<string> {
  const sent = await api.get<{ items: { id: string }[] }>('/memos?box=sent&limit=1')
  return sent.items[0]?.id ?? (await aMemo(api))
}

/**
 * An import batch: the newest, or, on a stack where none was ever made, a new one abandoned at once (an open batch
 * would count against the organisation's five).
 */
async function aBatch(api: Api): Promise<string> {
  const list = await api.get<{ batches: { id: string }[] }>('/admin/imports?limit=1')
  if (list.batches[0]) return list.batches[0].id
  const made = await api.post<{ id: string }>('/admin/imports', {
    name: `E2E sweep ${String(Date.now())}`,
    sourceCode: 'SWEEP',
    timeZone: 'UTC',
  })
  await api.post(`/admin/imports/${made.id}/abandon`, { reason: 'Made by the app sweep only to be looked at' })
  return made.id
}

const fixed = (address: string) => () => Promise.resolve(address)

export const ROUTES: Route[] = [
  // Frames.
  { kind: 'layout', file: '__root.tsx', path: '/', note: 'The root: the not-found page and the shell around it.' },
  { kind: 'layout', file: '_auth.tsx', path: '/', note: 'The sign-in frame.' },
  { kind: 'layout', file: '_shell.tsx', path: '/', note: 'The app shell: the sidebar, the top bar and the page.' },
  { kind: 'layout', file: '_shell/_signedIn.tsx', path: '/', note: 'Sends a visitor who is not signed in to sign-in.' },
  { kind: 'layout', file: 'platform.tsx', path: '/platform', note: 'The operator console’s catalogue and not-found.' },
  { kind: 'layout', file: 'platform/_operator.tsx', path: '/platform', note: 'The console’s bar, signed in.' },
  {
    kind: 'layout',
    file: '_shell/_signedIn/analytics.committees.tsx',
    path: '/analytics/committees',
    note: 'The committee analytics’ crumb.',
  },
  {
    kind: 'layout',
    file: '_shell/_signedIn/analytics.committees.$forumId.tsx',
    path: '/analytics/committees/$forumId',
    note: 'A committee’s analytics crumb.',
  },
  {
    kind: 'layout',
    file: '_shell/_signedIn/analytics.committees.$forumId.attendance.tsx',
    path: '/analytics/committees/$forumId/attendance',
    note: 'The attendance crumb.',
  },
  {
    kind: 'redirect',
    file: '_shell/_signedIn/analytics.committees.$forumId.attendance.index.tsx',
    path: '/analytics/committees/$forumId/attendance',
    note: 'Opens the committee’s analytics, where attendance is the first tab.',
  },
  {
    kind: 'redirect',
    file: '_shell/_signedIn/analytics.index.tsx',
    path: '/analytics',
    note: 'Opens /analytics/committees, the only analytics there are.',
  },

  // Signed out.
  { kind: 'page', file: '_auth/login.tsx', path: '/login', who: 'anonymous', keyboard: E06 },
  { kind: 'page', file: '_auth/reset-password.tsx', path: '/reset-password', who: 'anonymous', keyboard: E06 },
  { kind: 'page', file: '_auth/confirm-email.tsx', path: '/confirm-email', who: 'anonymous' },
  {
    kind: 'page',
    file: '_auth/invitation.tsx',
    path: '/invitation',
    who: 'anonymous',
    keyboard: E06,
    note: 'Without a link: an invitation’s lookups are limited to 10 an hour per address (E06 T10).',
  },
  {
    kind: 'page',
    file: '_auth/connect-app.tsx',
    path: '/connect-app',
    who: 'user',
    note: 'Without an app’s request in the address, so it says to start again in the app; phone-connect.spec has the whole way.',
  },
  {
    kind: 'page',
    file: '_auth/login_.enrol-mfa.tsx',
    path: '/login/enrol-mfa',
    who: 'user',
    note: 'Signed in, as a new authenticator from a complete session, with the start answered by the sweep: a real start would replace Demo User’s pending setup key.',
  },
  {
    kind: 'page',
    file: '_shell/patterns.tsx',
    path: '/patterns',
    who: 'anonymous',
    keyboard: 'E02 (patterns.spec, primitives.spec): the gallery, in the e2e build only, each part by keyboard',
  },

  // Work.
  { kind: 'page', file: '_shell/_signedIn/index.tsx', path: '/', who: 'user', keyboard: E04 },
  { kind: 'page', file: '_shell/_signedIn/actions.index.tsx', path: '/actions', who: 'user', keyboard: E04 },
  { kind: 'page', file: '_shell/_signedIn/inbox.tsx', path: '/inbox', who: 'user', keyboard: E04 },
  { kind: 'page', file: '_shell/_signedIn/memos.new.tsx', path: '/memos/new', who: 'user', keyboard: E05 },
  {
    kind: 'page',
    file: '_shell/_signedIn/memos.$memoId.tsx',
    path: '/memos/$memoId',
    who: 'user',
    keyboard: E05,
    example: async (api) => `/memos/${await aMemo(api)}`,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/memos.$memoId_.document.tsx',
    path: '/memos/$memoId/document',
    who: 'user',
    example: async (api) => `/memos/${await aMemoWithDocument(api)}/document?mode=view`,
    note: 'Reading: the PR stack has no document server, so no PDF is made and the page offers the download only.',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/memos.$memoId_.signatures.tsx',
    path: '/memos/$memoId/signatures',
    who: 'user',
    keyboard:
      'Feature updates, signatures (smoke/signatures/memo-signatures.spec): a place is put and moved with the keyboard',
    example: async (api) => `/memos/${await aMemoWithDocument(api)}/signatures`,
  },
  { kind: 'page', file: '_shell/_signedIn/search.tsx', path: '/search', who: 'user', keyboard: E06 },
  { kind: 'page', file: '_shell/_signedIn/search_.saved.tsx', path: '/search/saved', who: 'user', keyboard: E06 },
  { kind: 'page', file: '_shell/_signedIn/notifications.tsx', path: '/notifications', who: 'user', keyboard: E06 },
  {
    kind: 'page',
    file: '_shell/_signedIn/me.notifications.tsx',
    path: '/me/notifications',
    who: 'user',
    keyboard: E06,
  },
  { kind: 'page', file: '_shell/_signedIn/me.security.tsx', path: '/me/security', who: 'user', keyboard: E06 },
  // Simple view's places (Phase 5 E08 T4): Demo Board Member is in Simple view by default.
  ...(
    [
      ['director.books.tsx', '/director/books'],
      ['director.votes.tsx', '/director/votes'],
      ['director.actions.tsx', '/director/actions'],
      ['director.account.tsx', '/director/account'],
    ] as const
  ).map(([file, path]): PageRoute => ({
    kind: 'page',
    file: `_shell/_signedIn/${file}`,
    path,
    who: 'boardMember',
    keyboard: 'Phase 5 E08 T4 (director/e08-t4-places.spec)',
  })),
  {
    kind: 'page',
    file: '_shell/_signedIn/dashboards.approvals.tsx',
    path: '/dashboards/approvals',
    who: 'headCredit',
    keyboard: E06,
  },
  { kind: 'page', file: '_shell/_signedIn/org.tsx', path: '/org', who: 'tenantAdmin', keyboard: E06 },
  {
    kind: 'page',
    file: '_shell/_signedIn/org_.positions.$positionId.tsx',
    path: '/org/positions/$positionId',
    who: 'tenantAdmin',
    keyboard: E06,
    example: async (api) => {
      const units = await api.get<{ id: string; name: string }[]>('/org/units')
      const unit = units.find((u) => u.name === 'Credit Division') ?? first(units, 'unit')
      const positions = await api.get<{ position: { id: string } }[]>(`/org/units/${unit.id}/positions`)
      return `/org/positions/${first(positions, 'position').position.id}`
    },
  },

  // Committees.
  { kind: 'page', file: '_shell/_signedIn/committees.index.tsx', path: '/committees', who: 'secretary', keyboard: E09 },
  {
    kind: 'page',
    file: '_shell/_signedIn/committees.$forumId.tsx',
    path: '/committees/$forumId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => `/committees/${await committee(api, 'MCC')}`,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/committees.$forumId_.submissions.$submissionId.tsx',
    path: '/committees/$forumId/submissions/$submissionId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => {
      const mcc = await committee(api, 'MCC')
      const papers = await api.get<{ id: string }[]>(`/forums/${mcc}/submissions`)
      return `/committees/${mcc}/submissions/${first(papers, 'paper sent to MCC').id}`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/committees.$forumId_.meetings.new.tsx',
    path: '/committees/$forumId/meetings/new',
    who: 'secretary',
    keyboard: E09,
    // Schedule a meeting, a page of its own (owner feedback 2026-12-19).
    example: async (api) => `/committees/${await committee(api, 'MCC')}/meetings/new`,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/meetings.new.tsx',
    path: '/meetings/new',
    who: 'user',
    // Schedule a meeting without a committee (ADR-0085): everyone may.
  },
  {
    kind: 'redirect',
    file: '_shell/_signedIn/me.committees.tsx',
    path: '/me/committees',
    note: 'The old My committees: opens Committees on Mine (2026-12-15).',
  },
  { kind: 'page', file: '_shell/_signedIn/me.meetings.tsx', path: '/me/meetings', who: 'secretary', keyboard: E09 },
  {
    kind: 'page',
    file: '_shell/_signedIn/meetings.$meetingId.tsx',
    path: '/meetings/$meetingId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => `/meetings/${await heldMeeting(api)}`,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/meetings.$meetingId_.agenda.tsx',
    path: '/meetings/$meetingId/agenda',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => {
      const mcc = await committee(api, 'MCC')
      const upcoming = await api.get<{ items: { id: string }[] }>(
        `/forums/${mcc}/meetings?status=DRAFT&status=SCHEDULED`,
      )
      return `/meetings/${first(upcoming.items, 'upcoming MCC meeting').id}/agenda`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/meetings.$meetingId_.minutes.tsx',
    path: '/meetings/$meetingId/minutes',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => `/meetings/${await heldMeeting(api)}/minutes`,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/meetings.$meetingId_.minutes_.edit.tsx',
    path: '/meetings/$meetingId/minutes/edit',
    who: 'secretary',
    example: async (api) => `/meetings/${await heldMeeting(api)}/minutes/edit`,
    note: 'The held meeting’s minutes are approved, so the editor reads them; without a document server it says so.',
    embedded: EDITOR_FRAME,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/meetings.$meetingId_.action-report.tsx',
    path: '/meetings/$meetingId/action-report',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => {
      const brc = await committee(api, 'BRC')
      const meetings = await api.get<{ items: { id: string; title?: string | null }[] }>(`/forums/${brc}/meetings`)
      const review = first(meetings.items, 'Quarterly risk review', (m) => m.title === 'Quarterly risk review')
      return `/meetings/${review.id}/action-report`
    },
  },
  { kind: 'page', file: '_shell/_signedIn/decisions.tsx', path: '/decisions', who: 'secretary', keyboard: E09 },
  {
    kind: 'page',
    file: '_shell/_signedIn/resolutions.$resolutionId.tsx',
    path: '/resolutions/$resolutionId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => {
      const register = await api.get<{ entries: { id: string }[] }>(
        `/forums/${await committee(api, 'MCC')}/resolutions`,
      )
      return `/resolutions/${first(register.entries, 'MCC resolution').id}`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/actions.$actionId.tsx',
    path: '/actions/$actionId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => {
      const actions = await api.get<{ items: { id: string }[] }>(`/forums/${await committee(api, 'BRC')}/actions`)
      return `/actions/${first(actions.items, 'BRC action').id}`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/analytics.committees.index.tsx',
    path: '/analytics/committees',
    who: 'secretary',
    keyboard: E09,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/analytics.committees.$forumId.index.tsx',
    path: '/analytics/committees/$forumId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => `/analytics/committees/${await committee(api, 'MCC')}`,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/analytics.committees.$forumId.attendance.$userId.tsx',
    path: '/analytics/committees/$forumId/attendance/$userId',
    who: 'secretary',
    keyboard: E09,
    example: async (api) => {
      const mcc = await committee(api, 'MCC')
      const members = await api.get<{ person?: { id: string } | null; role: string }[]>(`/forums/${mcc}/members`)
      const member = first(members, 'MCC member', (m) => m.role === 'MEMBER' && Boolean(m.person))
      return `/analytics/committees/${mcc}/attendance/${member.person?.id ?? ''}`
    },
  },
  { kind: 'page', file: '_shell/_signedIn/declarations.tsx', path: '/declarations', who: 'tenantAdmin', keyboard: E09 },

  // Administration.
  { kind: 'page', file: '_shell/_signedIn/admin.index.tsx', path: '/admin', who: 'tenantAdmin', keyboard: E07 },
  { kind: 'page', file: '_shell/_signedIn/admin.users.tsx', path: '/admin/users', who: 'tenantAdmin', keyboard: E07 },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.users_.$userId.tsx',
    path: '/admin/users/$userId',
    who: 'tenantAdmin',
    example: async (api) => {
      const users = await api.get<{ items: { id: string; displayName: string }[] }>('/admin/users?q=Demo%20User')
      return `/admin/users/${first(users.items, 'Demo User', (u) => u.displayName === 'Demo User').id}`
    },
  },
  { kind: 'page', file: '_shell/_signedIn/admin.roles.tsx', path: '/admin/roles', who: 'tenantAdmin' },
  { kind: 'page', file: '_shell/_signedIn/admin.roles_.new.tsx', path: '/admin/roles/new', who: 'tenantAdmin' },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.roles_.$roleId.tsx',
    path: '/admin/roles/$roleId',
    who: 'tenantAdmin',
    example: async (api) => {
      const roles = await api.get<{ id: string; builtIn?: string }[]>('/authz/roles')
      return `/admin/roles/${first(roles, 'built-in role', (r) => r.builtIn === 'org_admin').id}`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.classifications.tsx',
    path: '/admin/classifications',
    who: 'tenantAdmin',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.memo-types.index.tsx',
    path: '/admin/memo-types',
    who: 'tenantAdmin',
    keyboard: E07,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.memo-types.$typeId.tsx',
    path: '/admin/memo-types/$typeId',
    who: 'tenantAdmin',
    keyboard: E07,
    example: async (api) => {
      const types = await api.get<{ id: string; name: string }[]>('/admin/memo-types')
      return `/admin/memo-types/${first(types, 'Credit proposal', (t) => t.name === 'Credit proposal').id}`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.memo-numbering.tsx',
    path: '/admin/memo-numbering',
    who: 'tenantAdmin',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.distribution-lists.tsx',
    path: '/admin/distribution-lists',
    who: 'tenantAdmin',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.committee-types.index.tsx',
    path: '/admin/committee-types',
    who: 'tenantAdmin',
    keyboard: E09,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.committee-types.$typeId.tsx',
    path: '/admin/committee-types/$typeId',
    who: 'tenantAdmin',
    keyboard: E09,
    example: async (api) => {
      const types = await api.get<{ id: string }[]>('/admin/forum-types')
      return `/admin/committee-types/${first(types, 'committee type').id}`
    },
  },
  { kind: 'page', file: '_shell/_signedIn/admin.workflows.index.tsx', path: '/admin/workflows', who: 'tenantAdmin' },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.workflows.$key.tsx',
    path: '/admin/workflows/$key',
    who: 'tenantAdmin',
    example: async (api) => {
      const all = await api.get<{ key: string; name: string }[] | { items: { key: string; name: string }[] }>(
        '/admin/workflow-definitions',
      )
      return `/admin/workflows/${first(listOf(all), 'Credit facility', (d) => d.name === 'Credit facility').key}`
    },
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.workflow.doa.tsx',
    path: '/admin/workflow/doa',
    who: 'tenantAdmin',
    keyboard: E07,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.workflow.queues.tsx',
    path: '/admin/workflow/queues',
    who: 'tenantAdmin',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.workflow.substitutions.tsx',
    path: '/admin/workflow/substitutions',
    who: 'tenantAdmin',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.workflow.calendar.tsx',
    path: '/admin/workflow/calendar',
    who: 'tenantAdmin',
    keyboard: E07,
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.workflow.tasks.tsx',
    path: '/admin/workflow/tasks',
    who: 'tenantAdmin',
  },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.security.tsx',
    path: '/admin/security',
    who: 'tenantAdmin',
    keyboard: E07,
  },
  { kind: 'page', file: '_shell/_signedIn/admin.email.tsx', path: '/admin/email', who: 'tenantAdmin' },
  { kind: 'page', file: '_shell/_signedIn/admin.branding.tsx', path: '/admin/branding', who: 'tenantAdmin' },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.language.tsx',
    path: '/admin/language',
    who: 'tenantAdmin',
    keyboard: E07,
  },
  { kind: 'page', file: '_shell/_signedIn/admin.audit.tsx', path: '/admin/audit', who: 'tenantAdmin', keyboard: E07 },
  { kind: 'page', file: '_shell/_signedIn/admin.imports.index.tsx', path: '/admin/imports', who: 'tenantAdmin' },
  {
    kind: 'page',
    file: '_shell/_signedIn/admin.imports.$batchId.tsx',
    path: '/admin/imports/$batchId',
    who: 'tenantAdmin',
    example: async (api) => `/admin/imports/${await aBatch(api)}`,
  },

  // The operator console, on its own host.
  { kind: 'page', file: 'platform/login.tsx', path: '/platform/login', who: 'visitor', keyboard: E08 },
  {
    kind: 'page',
    file: 'platform/enrol.tsx',
    path: '/platform/enrol',
    who: 'visitor',
    note: 'Without a link token: the page says the link has expired and asks nothing of the server.',
  },
  { kind: 'page', file: 'platform/_operator/index.tsx', path: '/platform', who: 'operator', keyboard: E08 },
  { kind: 'page', file: 'platform/_operator/audit.tsx', path: '/platform/audit', who: 'operator', keyboard: E08 },
  // The status per service, on the console only since the ADR-0016 amendment (2026-12-12); smoke/health.spec.ts.
  { kind: 'page', file: 'platform/_operator/status.tsx', path: '/platform/status', who: 'operator' },
  {
    kind: 'page',
    file: 'platform/_operator/tenants.new.tsx',
    path: '/platform/tenants/new',
    who: 'operator',
    keyboard: E08,
  },
  {
    kind: 'page',
    file: 'platform/_operator/tenants.$tenantId.tsx',
    path: '/platform/tenants/$tenantId',
    who: 'operator',
    keyboard: E08,
    example: async (api) => {
      const page = await api.get<{ items: { id: string; status: string }[] }>('/platform/tenants?status=ACTIVE')
      return `/platform/tenants/${first(page.items, 'active organisation').id}`
    },
  },
]

export const PAGES = ROUTES.filter((r): r is PageRoute => r.kind === 'page')

/** The address the sweep opens [route] at: its own path, or the example found through [api]. */
export function addressOf(route: PageRoute, api: Api): Promise<string> {
  return (route.example ?? fixed(route.path))(api)
}
