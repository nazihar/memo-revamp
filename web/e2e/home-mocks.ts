import { expect, type Page } from '@playwright/test'
import type {
  ApprovalsDashboard,
  BoxPage,
  CommitteeWorkResponse,
  InboxPage,
  InboxSummary,
  MeetingSummaryResponse,
  MyForumResponse,
  NotificationPage,
  SavedSearchView,
  TeamPage,
} from '../src/api/generated/types.gen'

/**
 * Home's API answers, mocked with fixed data typed by the generated client, for a unit head on a committee: the visual
 * spec (`visual/home.spec.ts`) and the first page's script count (`budget/first-page.spec.ts`) share them.
 */
const general = { id: 'mt1', name: 'General memo' }
const credit = { id: 'mt2', name: 'Credit proposal' }

/** Needs your decision: the first tasks, due first. */
const tasks: InboxPage = {
  items: [
    {
      taskId: 'k1',
      kind: 'DECIDE',
      action: 'APPROVE',
      stepName: 'Approve · step 2',
      memo: {
        id: 'm31',
        reference: 'M-2026-00031',
        subject: 'Branch generator replacement',
        restricted: false,
        type: general,
      },
      from: { id: 'p2', name: 'Demo Credit Officer' },
      assignedAt: '2026-11-02T09:00:00Z',
      dueAt: '2026-11-08T16:00:00Z',
      round: 1,
      shared: false,
      watching: true,
      unread: true,
    },
    {
      taskId: 'k2',
      kind: 'DECIDE',
      action: 'RECOMMEND',
      stepName: 'Risk review',
      memo: {
        id: 'm42',
        reference: 'M-2026-00042',
        subject: 'Office lease extension',
        restricted: false,
        type: credit,
      },
      from: { id: 'p3', name: 'Demo Credit Analyst' },
      assignedAt: '2026-11-07T09:00:00Z',
      dueAt: '2026-11-11T16:00:00Z',
      round: 2,
      shared: false,
      watching: false,
      unread: false,
    },
    {
      taskId: 'k3',
      kind: 'OPINION',
      action: 'GIVE_OPINION',
      stepName: null,
      memo: {
        id: 'm55',
        reference: 'M-2026-00055',
        subject: 'Vendor onboarding for the card switch',
        restricted: false,
        type: general,
      },
      from: { id: 'p4', name: 'Demo Director' },
      assignedAt: '2026-11-09T09:00:00Z',
      dueAt: '2026-11-20T16:00:00Z',
      round: 1,
      shared: false,
      watching: false,
      unread: false,
    },
  ],
  nextCursor: 'next',
  total: 8,
  dueSoonBefore: '2026-11-12T23:59:59Z',
}

const summary: InboxSummary = { tasks: 8, overdue: 2, dueThisWeek: 3, inReview: 2, returned: 1 }

/** The person's own figures by age (`scope=me`), for At a glance's age line. */
const mine: ApprovalsDashboard = {
  scope: 'me',
  from: '2026-08-24',
  to: '2026-11-10',
  overdue: 2,
  pendingByAge: [
    { bucket: '0-2', count: 4 },
    { bucket: '3-5', count: 2 },
    { bucket: '6-10', count: 2 },
    { bucket: '10+', count: 0 },
  ],
  pendingByPerson: [],
  cycleTimes: [],
  throughput: [],
}

/** Your unit's figures. */
const unit: ApprovalsDashboard = {
  scope: 'unit:u1',
  unit: { id: 'u1', name: 'Credit Division' },
  from: '2026-08-24',
  to: '2026-11-10',
  overdue: 7,
  pendingByAge: [
    { bucket: '0-2', count: 14 },
    { bucket: '3-5', count: 11 },
    { bucket: '6-10', count: 8 },
    { bucket: '10+', count: 5 },
  ],
  pendingByPerson: [
    { person: { id: 'p2', name: 'Demo Credit Officer' }, overdue: 3, pending: 9 },
    { person: { id: 'p3', name: 'Demo Credit Analyst' }, overdue: 3, pending: 6 },
    { person: { id: 'p5', name: 'Demo Relationship Manager' }, overdue: 1, pending: 12 },
  ],
  cycleTimes: [],
  throughput: [],
}

/** The team view's probe: a head of the Credit Division. */
const team: TeamPage = { items: [], units: [{ id: 'u1', name: 'Credit Division' }] }

/** Your memos' three reads: returned, in review, drafts. */
const boxes: Record<string, BoxPage> = {
  RETURNED: {
    items: [
      {
        id: 'r1',
        subject: 'Branch network risk review, Q3',
        reference: 'M-2026-00044',
        round: 2,
        status: 'RETURNED',
        holders: [],
        updatedAt: '2026-11-09T10:00:00Z',
        returned: {
          at: '2026-11-09T10:00:00Z',
          by: { id: 'p4', name: 'Demo Director' },
          remark: 'Add the Sylhet branch figures.',
        },
      },
    ],
  },
  IN_REVIEW: {
    items: [
      {
        id: 'v1',
        subject: 'Credit policy update for SME lending',
        reference: 'M-2026-00019',
        round: 1,
        status: 'IN_REVIEW',
        holders: [{ id: 'p4', name: 'Demo Director' }],
        updatedAt: '2026-11-08T09:00:00Z',
      },
      {
        id: 'v2',
        subject: 'Annual credit risk appetite statement',
        reference: 'M-2026-00039',
        round: 1,
        status: 'IN_REVIEW',
        holders: [],
        withForum: 'Management Credit Committee',
        updatedAt: '2026-11-04T09:00:00Z',
      },
    ],
  },
  drafts: {
    items: [
      {
        id: 'd1',
        subject: 'Credit committee calendar 2027',
        reference: null,
        round: 1,
        status: 'DRAFT',
        holders: [],
        updatedAt: '2026-11-05T12:00:00Z',
      },
    ],
  },
}

const notifications: NotificationPage = {
  items: [
    {
      id: 'n1',
      category: 'ADMINISTRATION',
      kind: 'ROLE_GRANTED',
      params: { role: 'Auditor' },
      link: null,
      read: false,
      createdAt: '2026-11-10T08:00:00Z',
    },
    {
      id: 'n2',
      category: 'SECURITY',
      kind: 'SIGN_IN_ALERT',
      params: { device: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0' },
      link: null,
      read: true,
      createdAt: '2026-11-01T09:00:00Z',
    },
  ],
}

const saved: SavedSearchView[] = [
  {
    id: 's1',
    name: 'Meghna Agro — everything',
    version: 1,
    createdAt: '2026-11-01T09:00:00Z',
    updatedAt: '2026-11-01T09:00:00Z',
    criteria: { q: 'Meghna', types: [], statuses: [], units: [], sources: [], origins: [], sort: 'RELEVANCE' },
    labels: { types: [], units: [] },
  },
]

const seat: MyForumResponse = {
  forumId: 'f1',
  name: 'Management Credit Committee',
  code: 'MCC',
  status: 'ACTIVE',
  role: 'MEMBER',
  voting: true,
  attributes: [],
  state: 'IN_OFFICE',
  startsOn: '2024-01-01',
  termNumber: 1,
  canOpen: true,
}

const meeting: MeetingSummaryResponse = {
  id: 'g1',
  forumId: 'f1',
  forumName: 'Management Credit Committee',
  forumCode: 'MCC',
  kind: 'ORDINARY',
  label: 'MCC 12/2026',
  startsAt: '2026-11-12T04:00:00Z',
  endsAt: '2026-11-12T06:00:00Z',
  localStartsAt: '2026-11-12T10:00:00',
  localEndsAt: '2026-11-12T12:00:00',
  timeZone: 'Asia/Dhaka',
  mode: 'IN_PERSON',
  location: 'Board room, 9th floor',
  status: 'SCHEDULED',
  relation: 'MEMBER',
  rsvp: null,
}

/** Home's answers, with the theme and locale chosen and the clock fixed (2026-11-10, 10:00 UTC). */
export async function mockHome(page: Page, theme: string, locale: string) {
  await page.addInitScript(
    ({ t, l }) => {
      localStorage.setItem('memo.theme', t)
      localStorage.setItem('memo.locale', l)
    },
    { t: theme, l: locale },
  )
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:05Z'))
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        state: 'AUTHENTICATED',
        organisation: 'Demo Organization',
        today: '2026-11-10',
        user: { id: 'p1', email: 'head.credit@demo.example', displayName: 'Demo Head of Credit', tenantAdmin: false },
      },
    }),
  )
  await page.route('**/api/v1/me/access', (route) =>
    route.fulfill({
      json: {
        permissions: [
          { key: 'directory.read', tenantWide: true, scopeUnitIds: [] },
          { key: 'memo.create', tenantWide: true, scopeUnitIds: [] },
        ],
        clearance: { rank: 1, name: 'Internal' },
      },
    }),
  )
  await page.route('**/api/v1/inbox/summary', (route) => route.fulfill({ json: summary }))
  await page.route('**/api/v1/inbox/tasks/query', (route) => route.fulfill({ json: tasks }))
  await page.route('**/api/v1/inbox/team?*', (route) => route.fulfill({ json: team }))
  await page.route('**/api/v1/memos?*', (route) => {
    const url = new URL(route.request().url())
    const key = url.searchParams.get('status') ?? url.searchParams.get('box') ?? ''
    return route.fulfill({ json: boxes[key] ?? { items: [] } })
  })
  await page.route('**/api/v1/dashboards/approvals?*', (route) =>
    route.fulfill({ json: new URL(route.request().url()).searchParams.get('scope') === 'me' ? mine : unit }),
  )
  await page.route('**/api/v1/me/notifications?*', (route) => route.fulfill({ json: notifications }))
  await page.route('**/api/v1/saved-searches', (route) => route.fulfill({ json: saved }))
  await page.route('**/api/v1/saved-searches?*', (route) => route.fulfill({ json: saved }))
  await page.route('**/api/v1/me/forums', (route) => route.fulfill({ json: [seat] }))
  await page.route('**/api/v1/me/meetings', (route) => route.fulfill({ json: [meeting] }))
  // Votes waiting for you (Phase 5 E05 T9): none, so the card and its code stay away.
  await page.route('**/api/v1/me/votes', (route) => route.fulfill({ json: { items: [] } }))
  // To review (Phase 5 E09 T7): no review room, so the card and its code stay away.
  await page.route('**/api/v1/me/review-rooms', (route) => route.fulfill({ json: { rooms: [] } }))
  // Director mode (Phase 5 E08): off for this person, so the full frame and Home, and no director code.
  await page.route('**/api/v1/me/director-mode', (route) =>
    route.fulfill({ json: { choice: 'AUTO', on: false, available: true, byDefault: false } }),
  )
}

/**
 * The secretary's committee work (E11 T2's `GET /me/committee-work`): the Management Credit Committee with its next
 * meeting, a paper to triage, an agenda to publish, two actions to verify and a draft action to send.
 */
export const committeeWork: CommitteeWorkResponse = {
  committees: [
    {
      forum: { id: 'f1', name: 'Management Credit Committee', code: 'MCC' },
      nextMeeting: { id: 'g1', startsAt: '2026-11-12T04:00:00Z', timeZone: 'Asia/Dhaka' },
      counts: {
        triage: 1,
        unpublishedAgenda: 1,
        suggestionsToAnswer: 0,
        invitationsUndelivered: 0,
        actionsToVerify: 2,
        lateAwaitingChair: 0,
        draftActions: 1,
        minutesToCirculate: 0,
      },
    },
  ],
}

/**
 * Home for the committee secretary (E11 T7 and T9), on top of [mockHome]'s answers (a later route wins): the company
 * secretary, who oversees no unit (no Your unit card), holds the Management Credit Committee's secretary seat and has
 * its work waiting (Your committee work, under Needs your decision).
 */
export async function mockSecretary(page: Page) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        state: 'AUTHENTICATED',
        organisation: 'Demo Organization',
        today: '2026-11-10',
        user: { id: 'p9', email: 'secretary@demo.example', displayName: 'Demo Company Secretary', tenantAdmin: false },
      },
    }),
  )
  const none: TeamPage = { items: [], units: [] }
  await page.route('**/api/v1/inbox/team?*', (route) => route.fulfill({ json: none }))
  const secretary: MyForumResponse = { ...seat, role: 'SECRETARY', voting: false }
  await page.route('**/api/v1/me/forums', (route) => route.fulfill({ json: [secretary] }))
  await page.route('**/api/v1/me/meetings', (route) => route.fulfill({ json: [{ ...meeting, relation: 'OFFICER' }] }))
  await page.route('**/api/v1/me/committee-work', (route) => route.fulfill({ json: committeeWork }))
}

/** Home, once every card has its data. */
export async function homeCardsShown(page: Page) {
  await expect(
    page
      .getByRole('main')
      .getByRole('link', { name: /Branch generator replacement/ })
      .first(),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('Add the Sylhet branch figures.')).toBeVisible()
  await expect(page.getByRole('main').getByText('Management Credit Committee').first()).toBeVisible()
}
