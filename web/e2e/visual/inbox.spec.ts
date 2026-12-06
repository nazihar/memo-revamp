import type { Page } from '@playwright/test'
import type { BoxPage, InboxPage, InboxSummary, TeamPage, WatchingPage } from '../../src/api/generated/types.gen'
import { expect, test } from '../fixtures'

/**
 * Visual regression (nightly) of the Inbox (redesign E04, design §4): My tasks with its columns, due tones, an unread
 * row, a shared and a claimed task and a restricted one; the Team tab of a unit head (overdue first, the line above the
 * table, the filter buttons), its selection, bulk bar and reassign dialog; Watching with status and why; and Sent as a
 * table with its status filter, light and dark × LTR and RTL. On a phone: My tasks as cards with Filters and the sort,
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

const summary: InboxSummary = { tasks: 4, overdue: 1, dueThisWeek: 1, inReview: 2, returned: 1 }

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

const watching: WatchingPage = {
  items: [
    {
      memoId: 'm42',
      reference: 'M-2026-00042',
      subject: 'Office lease extension',
      reason: 'INITIATED',
      since: '2026-11-09T08:00:00Z',
      status: 'IN_REVIEW',
      unread: true,
    },
    {
      memoId: 'm31',
      reference: 'M-2026-00031',
      subject: 'Branch generator replacement',
      reason: 'ACTED',
      since: '2026-11-05T08:00:00Z',
      status: 'RETURNED',
      unread: false,
    },
    {
      memoId: 'm7',
      reference: null,
      subject: 'Branch rent review 2027',
      reason: 'MANUAL',
      since: '2026-11-01T08:00:00Z',
      status: 'APPROVED',
      unread: false,
    },
  ],
  nextCursor: null,
  total: 3,
}

/** Sent (`GET /memos?box=sent`): one returned with its remark, one in review, one with a committee. */
const sent: BoxPage = {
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
        remark: 'Add the Sylhet figures.',
      },
    },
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
  nextCursor: null,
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
  await page.route('**/api/v1/inbox/team?*', (route) => route.fulfill({ json: team }))
  await page.route('**/api/v1/inbox/watching?*', (route) => route.fulfill({ json: watching }))
  await page.route('**/api/v1/memos?*', (route) => route.fulfill({ json: sent }))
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
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(5)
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
    await bar.getByRole('button', { name: /^(Reassign…|إعادة الإسناد…)$/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`team-reassign-${variant.name}.png`)
  })

  test(`watching — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox?tab=watching')
    await rowsShown(page)
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`watching-${variant.name}.png`, { fullPage: true })
  })

  test(`sent — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox?tab=sent')
    await rowsShown(page, 'Credit policy update for SME lending')
    await expect(page.getByRole('tabpanel').getByRole('table').getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`sent-${variant.name}.png`, { fullPage: true })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`my tasks on a phone, cards with Filters and the sort — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale)
      await app.visit('/inbox')
      await rowsShown(page)
      await expect(page.getByRole('tabpanel').getByRole('listitem')).toHaveCount(4)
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
