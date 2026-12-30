import type { Page } from '@playwright/test'
import type {
  ApprovalsDashboard,
  Invitation,
  Me,
  MfaEnrolment,
  MySession,
  MySignature,
  NotificationPage,
  PreferenceView,
  Session,
  TeamPage,
} from '../../src/api/generated/types.gen'
import { expect, test } from '../fixtures'
import { networkSettled } from '../settled'

/**
 * Visual regression (nightly) of E06's account pages (redesign E06 §10, re-rendered at T10): Notifications with its day
 * groups, second lines and unread rows; Notification settings with Security locked and the radios for Memos you follow;
 * the Approvals dashboard for a unit (moved here from `inbox.spec.ts`), with its tables shown; sign-in's signin, code,
 * codes and invite screens; My security with its devices. Desktop in light and dark × LTR and RTL; phones in light ×
 * LTR and RTL. The API is mocked with fixed data typed by the generated client and the clock is fixed (a Tuesday), so
 * the day groups, relative times and the period are stable.
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const
type Variant = (typeof variants)[number]

test.use({ timezoneId: 'UTC' })

const NOW = '2026-11-10T10:00:05Z'

const signedIn: Session = {
  state: 'AUTHENTICATED',
  organisation: 'Demo Organization',
  user: { id: 'p1', email: 'head.credit@demo.example', displayName: 'Demo Head of Credit', tenantAdmin: false },
}

const me: Me = {
  id: 'p1',
  displayName: 'Demo Head of Credit',
  email: 'head.credit@demo.example',
  mfaEnrolled: true,
  tenantAdmin: false,
}

/** Every day group: today, yesterday, earlier this week and older; unread rows first in each. */
const notifications: NotificationPage = {
  items: [
    {
      id: 'n1',
      kind: 'TASK_ASSIGNED',
      category: 'WORKFLOW',
      params: { reference: 'M-2026-00042' },
      link: '/memos/m42',
      context: { subject: 'Office lease extension', step: 'Approve · step 1' },
      createdAt: '2026-11-10T09:12:00Z',
      read: false,
    },
    {
      id: 'n2',
      kind: 'MEMO_MENTIONED',
      category: 'WORKFLOW',
      params: { reference: 'M-2026-00031' },
      link: '/memos/m31',
      context: { excerpt: 'Please check the generator quotes before Thursday.', excerptBy: 'Demo Credit Officer' },
      createdAt: '2026-11-10T08:40:00Z',
      read: false,
    },
    {
      id: 'n3',
      kind: 'TASK_OVERDUE',
      category: 'WORKFLOW',
      params: { reference: 'M-2026-00027' },
      link: '/memos/m27',
      context: { subject: 'Vendor contract renewal', dueAt: '2026-11-08T16:00:00Z' },
      createdAt: '2026-11-09T16:00:00Z',
      read: false,
    },
    {
      id: 'n4',
      kind: 'MEETING_INVITATION',
      category: 'CALENDAR',
      params: { committee: 'Credit Committee', date: '2026-11-17' },
      link: '/meetings/mt1',
      context: { meeting: 'Credit Committee', startsAt: '2026-11-17T04:00:00Z', timeZone: 'UTC' },
      createdAt: '2026-11-09T11:30:00Z',
      read: true,
    },
    {
      id: 'n5',
      kind: 'MEMO_WATCHED',
      category: 'WATCHING',
      params: { reference: 'M-2026-00019', count: '3', reason: 'MANUAL' },
      link: '/memos/m19',
      context: { subject: 'Branch network expansion plan' },
      createdAt: '2026-11-06T07:00:00Z',
      read: true,
    },
    {
      id: 'n6',
      kind: 'SIGN_IN_ALERT',
      category: 'SECURITY',
      params: { device: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' },
      link: '/me/security',
      createdAt: '2026-11-05T06:20:00Z',
      read: true,
    },
    {
      id: 'n7',
      kind: 'ROLE_GRANTED',
      category: 'ADMINISTRATION',
      params: { role: 'Approver' },
      context: { unit: 'Credit Division' },
      createdAt: '2026-10-28T10:00:00Z',
      read: true,
    },
  ],
}

const preferences: PreferenceView[] = ['WORKFLOW', 'WATCHING', 'CALENDAR', 'ADMINISTRATION', 'SECURITY'].flatMap(
  (category) =>
    ['IN_APP', 'EMAIL', 'PUSH'].map((channel) => ({
      category,
      channel,
      enabled: !(category === 'ADMINISTRATION' && channel === 'EMAIL'),
      mandatory: category === 'SECURITY',
    })),
)

const weeks = Array.from({ length: 12 }, (_, i) => ({
  week: new Date(Date.UTC(2026, 7, 24 + i * 7)).toISOString().slice(0, 10),
  created: [6, 9, 7, 11, 8, 10, 12, 9, 7, 13, 10, 8][i] ?? 0,
  completed: [5, 7, 8, 9, 9, 8, 10, 11, 8, 10, 12, 9][i] ?? 0,
}))

const dashboard: ApprovalsDashboard = {
  scope: 'unit:u1',
  unit: { id: 'u1', name: 'Credit Division' },
  from: '2026-08-24',
  to: '2026-11-10',
  pendingByAge: [
    { bucket: '0-2', count: 41 },
    { bucket: '3-5', count: 18 },
    { bucket: '6-10', count: 6 },
    { bucket: '10+', count: 2 },
  ],
  overdue: 7,
  pendingByPerson: [
    { person: { id: 'p1', name: 'Demo Head of Credit' }, pending: 9, overdue: 2 },
    { person: { id: 'p2', name: 'Demo Credit Officer' }, pending: 6, overdue: 3 },
    { person: { id: 'p3', name: 'Demo Credit Analyst' }, pending: 4, overdue: 0 },
  ],
  cycleTimes: [
    { type: { id: 't2', name: 'Credit proposal' }, decided: 12, medianDays: 3.2, p90Days: 9.5 },
    { type: { id: 't1', name: 'General memo' }, decided: 30, medianDays: 1.4, p90Days: 4 },
  ],
  throughput: weeks,
}

/** The team view's probe: the units the head oversees (the dashboard's scopes). */
const team: TeamPage = {
  items: [],
  nextCursor: null,
  total: 0,
  overdue: 0,
  units: [
    { id: 'u1', name: 'Credit Division' },
    { id: 'u2', name: 'Credit Administration' },
  ],
}

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const sessions: MySession[] = [
  {
    id: 's-this',
    current: true,
    userAgent: CHROME,
    ipAddress: '10.0.0.7',
    signedInAt: '2026-11-02T08:00:00Z',
    lastActiveAt: '2026-11-10T09:59:30Z',
  },
  {
    id: 's-phone',
    current: false,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    ipAddress: '10.0.0.9',
    signedInAt: '2026-10-20T08:00:00Z',
    lastActiveAt: '2026-11-09T19:40:00Z',
  },
  {
    id: 's-laptop',
    current: false,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
    ipAddress: '10.0.4.21',
    signedInAt: '2026-10-01T08:00:00Z',
    lastActiveAt: '2026-11-03T12:15:00Z',
  },
]

/** A made-up key and QR code (any SVG will do: the page shows it as an image). */
const enrolment: MfaEnrolment = {
  otpauthUri: 'otpauth://totp/memo:head.credit@demo.example?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
  secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
  qrSvg:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 5h2v1H6zM5 7h1v1H5z"/></svg>',
}
const recoveryCodes = [
  'K7M2Q-9XW4D',
  'P3RT8-LZ6VB',
  'H9CJ2-MN5QX',
  'W4FD7-YT2KP',
  'B8ZQ3-RL9MC',
  'N6XV2-QW8JD',
  'T2KP9-FH4ZM',
  'D5MW8-CX3RN',
  'Q7LB4-JT6VY',
  'R3HN6-ZK2WP',
]

const invitation: Invitation = {
  displayName: 'Farhana Rahman',
  email: 'f***@demo.example',
  organisation: 'Demo Organization',
}

/** A saved signature (feature update 11), drawn here so that its picture never changes. */
const signature: MySignature = {
  id: 's1',
  name: 'Demo Head of Credit',
  position: 'Head of Credit',
  addedAt: '2026-11-02T09:00:00Z',
}
const signaturePicture =
  '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="120" fill="none" stroke="#1b2a6b" stroke-width="5">' +
  '<path d="M20 90C60 10 80 10 70 90S120 20 150 70 190 90 210 50 260 90 290 60 350 80 400 40"/></svg>'

/** The look and the clock, and the reads every page shares; [session] says who is there (signed in by default). */
async function setUp(page: Page, variant: Pick<Variant, 'theme' | 'locale'>, session: Session = signedIn) {
  await page.addInitScript(
    ({ t, l }) => {
      localStorage.setItem('memo.theme', t)
      localStorage.setItem('memo.locale', l)
    },
    { t: variant.theme, l: variant.locale },
  )
  await page.clock.setFixedTime(new Date(NOW))
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: session }))
  await page.route('**/api/v1/auth/password-rules', (route) =>
    route.fulfill({ json: { minLength: 12, maxLength: 128 } }),
  )
  if (session.state !== 'AUTHENTICATED') return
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
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: me }))
  await page.route('**/api/v1/inbox/summary', (route) =>
    route.fulfill({
      json: { tasks: 4, overdue: 1, dueThisWeek: 1, inReview: 2, returned: 1, weekEndsAt: '2026-11-13T00:00:00Z' },
    }),
  )
  await page.route('**/api/v1/inbox/team?*', (route) => route.fulfill({ json: team }))
  await page.route('**/api/v1/me/notifications/unread-count', (route) => route.fulfill({ json: { count: 3 } }))
  await page.route('**/api/v1/me/notifications?*', (route) => route.fulfill({ json: notifications }))
  await page.route('**/api/v1/me/notification-preferences', (route) => route.fulfill({ json: preferences }))
  await page.route('**/api/v1/me/watch-settings', (route) =>
    route.fulfill({ json: { autoWatch: true, email: 'DIGEST' } }),
  )
  await page.route('**/api/v1/dashboards/approvals?*', (route) => route.fulfill({ json: dashboard }))
  await page.route('**/api/v1/me/sessions', (route) => route.fulfill({ json: sessions }))
  await page.route('**/api/v1/me/app-devices', (route) => route.fulfill({ json: appDevices }))
  await page.route('**/api/v1/me/app-devices/connect-code', (route) => route.fulfill({ json: connectCode }))
  await page.route('**/api/v1/me/signature', (route) => route.fulfill({ json: signature }))
  await page.route('**/api/v1/me/signature/picture?*', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: signaturePicture }),
  )
}

/** Connected phones (Phase 6 E01), and a code of the right shape that says nothing. */
const appDevices = [
  {
    id: 'd1',
    name: 'Demo’s iPhone',
    platform: 'IOS',
    connectedAt: '2026-11-02T04:00:00Z',
    lastUsedAt: '2026-11-08T09:20:00Z',
  },
  {
    id: 'd2',
    name: 'Galaxy Tab',
    platform: 'ANDROID',
    connectedAt: '2026-10-28T04:00:00Z',
    lastUsedAt: '2026-11-01T12:20:00Z',
  },
]
const connectCode = {
  address: 'https://demo.memo.example',
  qrSvg:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h3v3h-3zM5 1h3v3h-3zM1 5h3v3h-3zM6 6h1v1h-1z"/></svg>',
}

const SHOW_AS_TABLES = /^(Show as tables|عرض كجداول)$/

/** The page's main heading, once the page's reads have come. */
const heading = (page: Page) => page.getByRole('heading', { level: 1 })

async function notificationsShown(page: Page) {
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(7)
}

async function settingsShown(page: Page) {
  await expect(page.getByRole('main').getByRole('switch')).toHaveCount(15)
}

/** The four questions of Memo reports, with their bars. */
async function dashboardShown(page: Page) {
  await expect(page.getByRole('figure')).toHaveCount(4)
}

async function securityShown(page: Page) {
  await expect(page.getByRole('main').getByText('10.0.4.21')).toBeVisible()
}

for (const variant of variants) {
  test(`notifications — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant)
    await app.visit('/notifications')
    await notificationsShown(page)
    await expect(page).toHaveScreenshot(`notifications-${variant.name}.png`, { fullPage: true })
  })

  test(`notification settings — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant)
    await app.visit('/me/notifications')
    await settingsShown(page)
    await expect(page).toHaveScreenshot(`settings-${variant.name}.png`, { fullPage: true })
  })

  test(`approvals dashboard — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant)
    await app.visit('/dashboards/approvals?scope=unit%3Au1')
    await dashboardShown(page)
    await expect(page).toHaveScreenshot(`dashboard-${variant.name}.png`, { fullPage: true, timeout: 15_000 })
  })

  test(`my security — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant)
    await app.visit('/me/security')
    await securityShown(page)
    await expect(page).toHaveScreenshot(`security-${variant.name}.png`, { fullPage: true })
  })

  test(`sign in — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant, { state: 'ANONYMOUS', organisation: 'Demo Organization' })
    await app.visit('/login')
    await expect(page.getByRole('textbox').first()).toBeVisible()
    await expect(page).toHaveScreenshot(`signin-${variant.name}.png`, { fullPage: true })
  })
}

for (const variant of [variants[0], variants[3]]) {
  test(`dashboard tables shown — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant)
    await app.visit('/dashboards/approvals?scope=unit%3Au1')
    await dashboardShown(page)
    const toggle = page.getByRole('button', { name: SHOW_AS_TABLES })
    await toggle.click()
    await expect(page.getByRole('table')).toHaveCount(4)
    // The pointer off the button, and every figure's layout settled, so two shots in a row match.
    await page.mouse.move(0, 0)
    await expect(toggle).toHaveCount(0)
    await networkSettled(page)
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`dashboard-tables-${variant.name}.png`, { fullPage: true, timeout: 15_000 })
  })

  test(`sign in, the code from the app — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant, { state: 'MFA_REQUIRED', organisation: 'Demo Organization' })
    await app.visit('/login')
    await expect(heading(page)).toBeVisible()
    await expect(page.getByRole('main').getByRole('group').getByRole('textbox').first()).toBeVisible()
    await expect(page).toHaveScreenshot(`signin-code-${variant.name}.png`, { fullPage: true })
  })

  test(`sign in, the recovery codes — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant, { state: 'MFA_ENROLMENT_REQUIRED', organisation: 'Demo Organization' })
    await page.route('**/api/v1/auth/mfa/enrolment', (route) => route.fulfill({ json: enrolment }))
    await page.route('**/api/v1/auth/mfa/enrolment/confirm', (route) =>
      route.fulfill({ json: { recoveryCodes, session: signedIn } }),
    )
    await app.visit('/login/enrol-mfa')
    await expect(page.getByRole('img').first()).toBeVisible()
    await page.getByRole('main').getByRole('group').getByRole('textbox').first().click()
    await page.keyboard.type('123456')
    await page.locator('form').getByRole('button').last().click()
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(10)
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`signin-codes-${variant.name}.png`, { fullPage: true })
  })

  test(`an invitation — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant, { state: 'ANONYMOUS', organisation: 'Demo Organization' })
    await page.route('**/api/v1/auth/invitations/lookup', (route) => route.fulfill({ json: invitation }))
    await app.visit('/invitation#inv-1')
    await expect(page.getByText(/f\*\*\*@demo\.example/)).toBeVisible()
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`invite-${variant.name}.png`, { fullPage: true })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`notifications on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant)
      await app.visit('/notifications')
      await notificationsShown(page)
      await expect(page).toHaveScreenshot(`phone-notifications-${variant.name}.png`, { fullPage: true })
    })

    test(`notification settings on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant)
      await app.visit('/me/notifications')
      await settingsShown(page)
      await expect(page).toHaveScreenshot(`phone-settings-${variant.name}.png`, { fullPage: true })
    })

    test(`dashboard on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant)
      await app.visit('/dashboards/approvals?scope=unit%3Au1')
      await dashboardShown(page)
      await expect(page).toHaveScreenshot(`phone-dashboard-${variant.name}.png`, { fullPage: true, timeout: 15_000 })
    })

    test(`my security on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant)
      await app.visit('/me/security')
      await securityShown(page)
      await expect(page).toHaveScreenshot(`phone-security-${variant.name}.png`, { fullPage: true })
    })

    test(`sign in on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant, { state: 'ANONYMOUS', organisation: 'Demo Organization' })
      await app.visit('/login')
      await expect(page.getByRole('textbox').first()).toBeVisible()
      await expect(page).toHaveScreenshot(`phone-signin-${variant.name}.png`, { fullPage: true })
    })
  }
})
