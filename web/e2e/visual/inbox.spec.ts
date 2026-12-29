import type { Page } from '@playwright/test'
import type {
  InboxPage,
  InboxSummary,
  MemoListQuery,
  MyMemoItem,
  MyMemoPage,
  TeamPage,
} from '../../src/api/generated/types.gen'
import { expect, test } from '../fixtures'

/**
 * Visual regression (nightly) of the Inbox (redesign E04, design §4): Waiting for you with its columns, due tones, an unread
 * row, a shared and a claimed task and a restricted one; the Team tab of a unit head (overdue first, the line above the
 * table, the filter buttons), its selection, bulk bar and reassign dialog; Ongoing (your part, where it is, the bell)
 * and Ended (2026-12-14), light and dark × LTR and RTL; Waiting for you shows a memo sent back above the tasks. On a phone: Waiting for you as cards with Filters and the sort,
 * and the Team cards in Select mode with the bulk bar at the bottom. The API is mocked with fixed data typed by the
 * generated client; the clock is fixed, so the due times are stable. Re-rendered at E04 T14; the Approvals dashboard's
 * shots moved to `account.spec.ts` at E06 T10.
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const

const credit = { id: 'mt2', name: 'Credit proposal' }
const general = { id: 'mt1', name: 'General memo' }

/** My tasks (`POST /inbox/tasks/query`): due first, as the server sorts them. */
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
      shared: true,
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
      claimedBy: { id: 'p1', name: 'Demo Head of Credit' },
      assignedAt: '2026-11-09T09:00:00Z',
      dueAt: '2026-11-20T16:00:00Z',
      round: 1,
      shared: true,
      watching: false,
      unread: false,
    },
    {
      taskId: 'k4',
      kind: 'CLARIFY',
      action: 'ANSWER',
      stepName: null,
      memo: { id: 'm9', reference: null, subject: null, restricted: true, type: null },
      from: null,
      assignedAt: '2026-11-09T12:00:00Z',
      dueAt: null,
      round: 1,
      shared: false,
      watching: false,
      unread: false,
    },
  ],
  nextCursor: null,
  total: 4,
  dueSoonBefore: '2026-11-12T23:59:59Z',
}

const summary: InboxSummary = {
  tasks: 4,
  overdue: 1,
  dueThisWeek: 1,
  inReview: 2,
  returned: 1,
  weekEndsAt: '2026-11-13T00:00:00Z',
}

const team: TeamPage = {
  items: [
    {
      taskId: 't2',
      memo: { id: 'm31', reference: 'M-2026-00031', subject: 'Branch generator replacement', restricted: false },
      holder: { id: 'p2', name: 'Demo Credit Officer' },
      unit: { id: 'u1', name: 'Credit Division' },
      stepName: 'Approve · step 2',
      assignedAt: '2026-11-02T09:00:00Z',
      dueAt: '2026-11-08T16:00:00Z',
      overdue: true,
      ageWorkingDays: 6,
    },
    {
      taskId: 't1',
      memo: { id: 'm42', reference: 'M-2026-00042', subject: 'Office lease extension', restricted: false },
      holder: { id: 'p1', name: 'Demo Head of Credit' },
      unit: { id: 'u1', name: 'Credit Division' },
      stepName: 'Approve · step 1',
      assignedAt: '2026-11-07T09:00:00Z',
      dueAt: '2026-11-10T16:00:00Z',
      overdue: false,
      ageWorkingDays: 1,
    },
    {
      taskId: 't3',
      memo: { id: 'm9', reference: null, subject: null, restricted: true },
      holder: { id: 'p3', name: 'Demo Credit Analyst' },
      unit: { id: 'u2', name: 'Credit Administration' },
      stepName: 'Opinion',
      assignedAt: '2026-11-09T09:00:00Z',
      dueAt: '2026-11-12T16:00:00Z',
      overdue: false,
      ageWorkingDays: 0,
    },
  ],
  nextCursor: null,
  total: 3,
  overdue: 1,
  units: [
    { id: 'u1', name: 'Credit Division' },
    { id: 'u2', name: 'Credit Administration' },
  ],
}

/** A row of the Inbox's memo lists (`POST /inbox/memos/query`), with what most rows share. */
const memo = (over: Partial<MyMemoItem> & Pick<MyMemoItem, 'id' | 'subject'>): MyMemoItem => ({
  reference: null,
  type: credit,
  status: 'IN_REVIEW',
  round: 1,
  part: 'APPROVER',
  waiting: false,
  mentioned: false,
  holders: [],
  updatedAt: '2026-11-09T08:00:00Z',
  watching: false,
  authored: false,
  unread: false,
  ...over,
})

/** Ongoing: one waiting for the reader, one they approved and watch, one of theirs with a committee. */
const ongoing: MyMemoPage = {
  items: [
    memo({
      id: 'm42',
      reference: 'M-2026-00042',
      subject: 'Office lease extension',
      waiting: true,
      stepName: 'Approve',
      holders: [{ id: 'p1', name: 'Demo Head of Credit' }],
      initiator: { id: 'p9', name: 'Meghna Rahman' },
      unread: true,
    }),
    memo({
      id: 'v1',
      reference: 'M-2026-00019',
      subject: 'Credit policy update for SME lending',
      lastAction: 'APPROVE',
      lastActionAt: '2026-11-08T09:00:00Z',
      stepName: 'Decide',
      holders: [{ id: 'p4', name: 'Demo Director' }],
      updatedAt: '2026-11-08T09:00:00Z',
      watching: true,
    }),
    memo({
      id: 'v2',
      reference: 'M-2026-00039',
      subject: 'Annual credit risk appetite statement',
      type: general,
      part: 'INITIATOR',
      withForum: 'Management Credit Committee',
      updatedAt: '2026-11-04T09:00:00Z',
      watching: true,
      authored: true,
    }),
  ],
  nextCursor: null,
  total: 3,
}

/** Ended: approved, rejected and withdrawn, each with the reader's part. */
const ended: MyMemoPage = {
  items: [
    memo({
      id: 'e1',
      reference: 'M-2026-00031',
      subject: 'Office lease extension',
      status: 'APPROVED',
      lastAction: 'APPROVE',
      lastActionAt: '2026-11-07T09:00:00Z',
      endedAt: '2026-11-08T09:00:00Z',
      watching: true,
    }),
    memo({
      id: 'e2',
      reference: 'M-2026-00027',
      subject: 'Branch generator replacement',
      status: 'REJECTED',
      part: 'OPINION',
      lastAction: 'OPINION',
      lastActionAt: '2026-11-02T09:00:00Z',
      endedAt: '2026-11-05T09:00:00Z',
    }),
    memo({
      id: 'e3',
      reference: null,
      subject: 'Branch rent review 2027',
      type: general,
      status: 'WITHDRAWN',
      part: 'INITIATOR',
      endedAt: '2026-11-01T09:00:00Z',
      watching: true,
      authored: true,
    }),
  ],
  nextCursor: null,
  total: 3,
}

/** Sent back to the reader, above Waiting for you's tasks. */
const returned: MyMemoPage = {
  items: [
    memo({
      id: 'r1',
      subject: 'Branch network risk review, Q3',
      reference: 'M-2026-00044',
      round: 2,
      status: 'RETURNED',
      part: 'INITIATOR',
      updatedAt: '2026-11-09T10:00:00Z',
      returned: {
        at: '2026-11-09T10:00:00Z',
        by: { id: 'p4', name: 'Demo Director' },
        remark: 'Add the Sylhet figures.',
      },
      watching: true,
      authored: true,
    }),
  ],
  nextCursor: null,
  total: 1,
}

/** The memo lists by the view the body asks for. */
const memoLists: Record<string, MyMemoPage> = {
  ONGOING: ongoing,
  ENDED: ended,
  RETURNED: returned,
  DRAFTS: { items: [], nextCursor: null, total: 0 },
}

/** The bulk bar, in English or Arabic. */
const BULK = /^(Bulk actions|إجراءات جماعية)$/

async function setUp(page: Page, theme: string, locale: string) {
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
  await page.route('**/api/v1/inbox/tasks/query?*', (route) => route.fulfill({ json: tasks }))
  await page.route('**/api/v1/inbox/tasks/query', (route) => route.fulfill({ json: tasks }))
  // The Team tab shows once its probe (`GET /inbox/team?limit=1`) answers; the tab's list is the POST.
  await page.route('**/api/v1/inbox/team?*', (route) => route.fulfill({ json: team }))
  await page.route('**/api/v1/inbox/team/query', (route) => route.fulfill({ json: team }))
  await page.route('**/api/v1/inbox/memos/query', (route) => {
    const body = route.request().postDataJSON() as MemoListQuery
    return route.fulfill({ json: memoLists[body.view] })
  })
}

/** The tab's panel, once its rows (table rows, or cards on a phone) have come. */
async function rowsShown(page: Page, subject = 'Office lease extension') {
  await expect(page.getByRole('tabpanel').getByRole('link', { name: subject }).first()).toBeVisible()
}

for (const variant of variants) {
  test(`my tasks — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox')
    await rowsShown(page)
    // The header, the four tasks and the memo sent back to the reader (a row of Waiting for you, 2026-12-15).
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(6)
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`tasks-${variant.name}.png`, { fullPage: true })
  })

  test(`team view — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox?tab=team')
    await rowsShown(page)
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`team-${variant.name}.png`, { fullPage: true })
  })
}

for (const variant of [variants[0], variants[2]]) {
  test(`team view with a selection and the reassign dialog — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox?tab=team')
    await rowsShown(page)
    const table = page.getByRole('tabpanel').getByRole('table')
    await table.getByRole('checkbox').nth(1).check()
    await table.getByRole('checkbox').nth(3).check()
    const bar = page.getByRole('toolbar', { name: BULK })
    await expect(bar).toBeVisible()
    await expect(page).toHaveScreenshot(`team-selected-${variant.name}.png`, { fullPage: true })
    await bar.getByRole('button', { name: /^(Reassign|إعادة الإسناد)$/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`team-reassign-${variant.name}.png`)
  })

  test(`ongoing — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox?tab=progress')
    await rowsShown(page)
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`ongoing-${variant.name}.png`, { fullPage: true })
  })

  test(`ended — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox?tab=done')
    await rowsShown(page)
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`ended-${variant.name}.png`, { fullPage: true })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`my tasks on a phone, cards with Filters and the sort — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale)
      await app.visit('/inbox')
      await rowsShown(page)
      // The memo sent back above the four tasks (2026-12-14).
      await expect(page.getByRole('tabpanel').getByRole('listitem')).toHaveCount(5)
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`phone-tasks-${variant.name}.png`, { fullPage: true })
    })

    test(`team view on a phone, the bulk bar at the bottom — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale)
      await app.visit('/inbox?tab=team')
      await rowsShown(page)
      await page
        .getByRole('tabpanel')
        .getByRole('button', { name: /^(Select|تحديد)$/ })
        .click()
      await page.getByRole('tabpanel').getByRole('listitem').first().getByRole('checkbox').check()
      await expect(page.getByRole('toolbar', { name: BULK })).toBeVisible()
      // The pills' row may be left part-way along by the clicks (Team is the last pill); the shot starts it at its start.
      await page
        .getByRole('tablist')
        .first()
        .evaluate((row) => {
          row.scrollLeft = 0
        })
      await expect(page).toHaveScreenshot(`phone-team-${variant.name}.png`)
    })
  }
})
