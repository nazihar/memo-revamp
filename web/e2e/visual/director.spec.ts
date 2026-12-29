import type { Page } from '@playwright/test'
import type {
  ActionSummary,
  DirectorMode,
  InboxPage,
  MeetingResponse,
  MeetingSummaryResponse,
  MyActionsResponse,
  MyBookResponse,
  MySignaturesPage,
  MyVotesResponse,
} from '../../src/api/generated/types.gen'
import { expect, test } from '../fixtures'
import { mockHome } from '../home-mocks'

/**
 * Visual regression (nightly) of Simple view (Phase 5 E08 T6; boards D1 and D2): the director frame and director
 * Home for a board member, "Waiting for you" with a circulation to vote on, a memo to approve, minutes to sign, an invitation to answer
 * and an overdue action, and "Your next meetings" with the book line; light and dark LTR and light RTL at 1280 px, and
 * on a phone. The API is mocked on top of Home's answers ([mockHome]: the clock fixed at 2026-11-10, 10:00 UTC) with
 * fixed data typed by the generated client; the intro card is put away.
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
] as const

const meeting = (over: Partial<MeetingSummaryResponse>): MeetingSummaryResponse => ({
  id: 'b1',
  forumId: 'f2',
  forumCode: 'BRC',
  forumName: 'Board Risk Committee',
  kind: 'ORDINARY',
  label: 'BRC 4/2026',
  status: 'SCHEDULED',
  relation: 'MEMBER',
  timeZone: 'Asia/Dhaka',
  startsAt: '2026-11-19T04:00:00Z',
  endsAt: '2026-11-19T06:00:00Z',
  localStartsAt: '2026-11-19T10:00:00',
  localEndsAt: '2026-11-19T12:00:00',
  mode: 'IN_PERSON',
  location: 'Board Room, Level 12',
  agendaRevision: 2,
  rsvp: { canAnswer: true, stale: false, alternateAttends: false, capacity: 'MEMBER' },
  ...over,
})

const meetings: MeetingSummaryResponse[] = [
  meeting({}),
  meeting({
    id: 'b2',
    forumId: 'f3',
    forumCode: 'BRD',
    forumName: 'Board of Directors',
    label: 'BRD 11/2026',
    startsAt: '2026-11-26T04:00:00Z',
    endsAt: '2026-11-26T07:00:00Z',
    localStartsAt: '2026-11-26T10:00:00',
    localEndsAt: '2026-11-26T13:00:00',
    rsvp: { canAnswer: true, answer: 'IN_PERSON', stale: false, alternateAttends: false, capacity: 'MEMBER' },
  }),
]

const circulation: MeetingResponse = {
  ...meeting({
    id: 'c1',
    kind: 'CIRCULATION',
    form: 'CIRCULAR_RESOLUTION',
    label: 'BRC C2/2026',
    title: 'Risk appetite statement',
    rsvp: null,
    endsAt: '2026-11-13T11:00:00Z',
  }),
  canManage: false,
  classificationId: 'k1',
  guests: [],
  typeVersion: 1,
  version: 3,
}

const votes: MyVotesResponse = {
  items: [
    {
      voteId: 'v1',
      meetingId: 'c1',
      itemId: 'i1',
      forumId: 'f2',
      kind: 'CIRCULATION',
      form: 'CIRCULAR_RESOLUTION',
      openedAt: '2026-11-09T05:00:00Z',
      deadlineAt: '2026-11-13T11:00:00Z',
    },
  ],
}

const signatures: MySignaturesPage = {
  items: [
    {
      meetingId: 'h1',
      openedAt: '2026-11-08T05:00:00Z',
      requestId: 'r1',
      role: 'CHAIR',
      slotId: 's1',
      subject: { id: 'x1', kind: 'MINUTES_RECORD', label: 'BRC 3/2026' },
    },
  ],
}

const memos: InboxPage = {
  items: [
    {
      taskId: 't1',
      action: 'APPROVE',
      assignedAt: '2026-11-09T05:00:00Z',
      dueAt: '2026-11-12T11:00:00Z',
      kind: 'DECIDE',
      memo: { id: 'memo1', reference: 'CR-41/2026', restricted: false, subject: 'Term loan for Karnaphuli Shipping' },
      round: 1,
      shared: false,
      unread: true,
      watching: false,
    },
  ],
  total: 1,
}

const overdue: ActionSummary = {
  id: 'a1',
  committee: 'Board Audit Committee',
  forumId: 'f4',
  dueRevisions: 0,
  priority: 'NORMAL',
  rag: { colour: 'RED', word: 'OVERDUE' },
  reference: 'BAC A1/2026',
  sourceKind: 'DIRECT',
  sourceLabel: "Chair's instruction between meetings",
  status: 'OPEN',
  title: "Agree with the external auditor the points of this year's management letter",
  version: 1,
  dueDate: '2026-11-06',
}

const book: MyBookResponse = {
  state: 'READY',
  copy: { copyId: 'cp1', revision: 2, pages: 64, issuedAt: '2026-11-05T06:00:00Z', current: true, items: [] },
  versions: [],
  policy: { members: 'READ_ONLY', idleMinutes: 15 },
}

/** Director Home's answers, on top of [mockHome]'s (a later route wins). */
async function mockDirector(page: Page, theme: string, locale: string) {
  await mockHome(page, theme, locale)
  await page.addInitScript(() => {
    localStorage.setItem('memo.directorIntro', 'seen')
  })
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        state: 'AUTHENTICATED',
        organisation: 'Demo Organization',
        today: '2026-11-10',
        user: { id: 'p5', email: 'board.member@demo.example', displayName: 'Demo Board Member', tenantAdmin: false },
      },
    }),
  )
  await page.route('**/api/v1/me/access', (route) =>
    route.fulfill({ json: { permissions: [], clearance: { rank: 1, name: 'Internal' } } }),
  )
  const mode: DirectorMode = { choice: 'AUTO', on: true, available: true, byDefault: true }
  await page.route('**/api/v1/me/director-mode', (route) => route.fulfill({ json: mode }))
  await page.route('**/api/v1/me/meetings', (route) => route.fulfill({ json: meetings }))
  await page.route('**/api/v1/me/meetings?*', (route) => route.fulfill({ json: meetings }))
  await page.route('**/api/v1/me/votes', (route) => route.fulfill({ json: votes }))
  await page.route('**/api/v1/inbox/tasks/query', (route) => route.fulfill({ json: memos }))
  await page.route('**/api/v1/meetings/c1', (route) => route.fulfill({ json: circulation }))
  await page.route('**/api/v1/me/signatures?*', (route) => route.fulfill({ json: signatures }))
  const actions: MyActionsResponse = {
    tab: 'MINE',
    items: [overdue],
    counts: { mine: 1, toVerify: 0, contributing: 0 },
    keys: [],
    markedDone: {},
    parts: {},
    total: 1,
    nextCursor: null,
  }
  await page.route('**/api/v1/me/actions?*', (route) => route.fulfill({ json: actions }))
  await page.route('**/api/v1/meetings/*/book/mine', (route) => route.fulfill({ json: book }))
}

async function homeShown(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'director')
  await expect(page.getByRole('navigation').filter({ has: page.locator('a[href="/director/books"]') })).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).not.toHaveCount(0)
  await expect(page.getByRole('main').getByText('BRC C2/2026').first()).toBeVisible()
  await expect(
    page
      .getByRole('main')
      .getByText(/Karnaphuli Shipping/)
      .first(),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('BRD 11/2026').first()).toBeVisible()
  await expect(page.getByRole('main').getByRole('progressbar')).toHaveCount(0)
}

for (const variant of variants) {
  test(`director Home — ${variant.name}`, async ({ app, page }) => {
    await mockDirector(page, variant.theme, variant.locale)
    await app.visit('/')
    await homeShown(page)
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`director-home-${variant.name}.png`, { fullPage: true })
    // The accessibility tree of Home's main column, the automated stand-in for a screen reader's reading (E10 T4, Q3).
    if (variant.name === 'light-ltr')
      await expect(page.locator('main')).toMatchAriaSnapshot({ name: 'director-home.aria.yml' })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('director Home on a phone, with the places bar — light-ltr', async ({ app, page }) => {
    await mockDirector(page, 'light', 'en')
    await app.visit('/')
    await homeShown(page)
    await app.checkA11y()
    await expect(page).toHaveScreenshot('phone-director-home-light-ltr.png', { fullPage: true })
  })
})
