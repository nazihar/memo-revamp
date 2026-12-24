import type { Page, Route } from '@playwright/test'
import { expect, test } from '../fixtures'
import { networkSettled } from '../settled'

/**
 * Visual regression (nightly) of the operator console (redesign E08 T5, design §10): the sign-in at both steps, the
 * invitation link's two steps, Organisations (All, No administrator, empty), New organisation, an organisation with
 * the Suspend dialog, and Platform audit; light/dark × LTR/RTL on a desktop and on a phone. The platform API is mocked
 * with fixed data and every other call answers 404, so the console's "asks only the platform API" holds here too.
 * Baselines are rendered on Linux in the Playwright container (web/e2e/README.md).
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const
type Variant = (typeof variants)[number]
/**
 * The words of the buttons the spec presses (`platform.tenant.suspend`, `platform.tenant.actions`), in each locale: the
 * baselines' container copies only `e2e/`, not the catalogues.
 */
const WORDS = {
  en: { suspend: 'Suspend', actions: 'Actions for Rupsha Cooperative' },
  ar: { suspend: 'تعليق', actions: 'إجراءات Rupsha Cooperative' },
} as const
const phoneVariants = [variants[0], variants[3]]

const NOW = '2026-12-05T10:00:05Z'
const tenantAddress = 'https://{slug}.memo.example'
const operator = { id: 'op-1', email: 'owner@memo.example', displayName: 'Nadia Karim' }

const tenant = (
  id: string,
  slug: string,
  name: string,
  extra: { status?: 'ACTIVE' | 'SUSPENDED'; hasAdmin?: boolean; createdAt: string; statusChangedAt?: string },
) => ({
  id,
  slug,
  name,
  status: extra.status ?? 'ACTIVE',
  version: 2,
  createdAt: extra.createdAt,
  ...(extra.statusChangedAt ? { statusChangedAt: extra.statusChangedAt } : {}),
  hasAdmin: extra.hasAdmin ?? true,
  address: `https://${slug}.memo.example`,
})
const tenants = [
  tenant('t-1', 'jamuna-savings', 'Jamuna Savings', { createdAt: '2026-09-02T08:00:00Z' }),
  tenant('t-2', 'meghna-leasing', 'Meghna Leasing', {
    status: 'SUSPENDED',
    createdAt: '2026-08-14T08:00:00Z',
    statusChangedAt: '2026-11-20T09:30:00Z',
  }),
  tenant('t-3', 'padma-microfinance', 'Padma Microfinance', { hasAdmin: false, createdAt: '2026-12-01T11:00:00Z' }),
  tenant('t-4', 'rupsha-cooperative', 'Rupsha Cooperative', { createdAt: '2026-07-21T08:00:00Z' }),
]

const audit = [
  {
    seq: 6,
    occurredAt: '2026-12-05T09:42:00Z',
    actorType: 'PLATFORM_OPERATOR',
    actorId: 'op-1',
    actorName: 'Nadia Karim',
    actorEmail: 'owner@memo.example',
    action: 'tenant.created',
    objectType: 'tenant',
    objectId: 't-3',
    objectLabel: 'Padma Microfinance',
  },
  {
    seq: 5,
    occurredAt: '2026-12-05T09:40:00Z',
    actorType: 'PLATFORM_OPERATOR',
    actorId: 'op-1',
    actorName: 'Nadia Karim',
    actorEmail: 'owner@memo.example',
    action: 'platform.operator.signed_in',
    objectType: 'platform.session',
    objectId: '5f0c2a9e-1d7b-4c3e-9a61-2b8d4e7f0a13',
  },
  {
    seq: 4,
    occurredAt: '2026-12-04T16:05:00Z',
    actorType: 'ANONYMOUS',
    action: 'platform.operator.sign_in_failed',
    objectType: 'platform.session',
    objectId: '9b3e6d21-4a8f-4f0b-8c2d-7e1a5b9c3d40',
  },
  {
    seq: 3,
    occurredAt: '2026-12-03T12:15:00Z',
    actorType: 'PLATFORM_OPERATOR',
    actorId: 'op-2',
    actorName: 'Imran Hossain',
    actorEmail: 'imran@memo.example',
    action: 'tenant.suspended',
    objectType: 'tenant',
    objectId: 't-2',
    objectLabel: 'Meghna Leasing',
  },
  {
    seq: 2,
    occurredAt: '2026-12-01T07:00:00Z',
    actorType: 'SYSTEM',
    action: 'platform.operator.invited',
    objectType: 'platform.operator',
    objectId: 'op-2',
    objectLabel: 'imran@memo.example',
  },
]

/** A QR-like square of fixed modules: the image's look matters here, not that a phone can read it. */
const qrSvg = (() => {
  const cells: string[] = []
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++) {
      const finder = (cx: number, cy: number) =>
        x >= cx &&
        x < cx + 7 &&
        y >= cy &&
        y < cy + 7 &&
        !(x > cx && x < cx + 6 && y > cy && y < cy + 6 && !(x > cx + 1 && x < cx + 5 && y > cy + 1 && y < cy + 5))
      const on = finder(0, 0) || finder(14, 0) || finder(0, 14) || (x > 7 && y > 7 && (x * 7 + y * 13) % 5 < 2)
      if (on) cells.push(`<rect x="${String(x + 2)}" y="${String(y + 2)}" width="1" height="1"/>`)
    }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25"><rect width="25" height="25" fill="#fff"/><g fill="#000">${cells.join('')}</g></svg>`
})()

interface Mock {
  session?: 'ANONYMOUS' | 'MFA_REQUIRED' | 'AUTHENTICATED'
  tenants?: typeof tenants
}

/** The look, the clock and the platform API as [mock] says; anything else answers 404. */
async function setUp(page: Page, variant: Variant, mock: Mock = {}) {
  await page.addInitScript(
    ({ theme, locale }) => {
      localStorage.setItem('memo.theme', theme)
      localStorage.setItem('memo.locale', locale)
    },
    { theme: variant.theme, locale: variant.locale },
  )
  await page.clock.setFixedTime(new Date(NOW))
  let state: string = mock.session ?? 'AUTHENTICATED'
  const list = mock.tenants ?? tenants
  await page.route('**/api/v1/**', (route: Route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\/v1/, '')
    const method = route.request().method()
    const json = (body: unknown) => route.fulfill({ json: body })
    if (path === '/health') return json({ status: 'UP' })
    if (path === '/platform/auth/csrf')
      return route.fulfill({ status: 204, headers: { 'set-cookie': 'XSRF-TOKEN=visual; Path=/' } })
    if (path === '/platform/auth/session')
      return json({ state, tenantAddress, ...(state === 'ANONYMOUS' ? {} : { operator }) })
    if (path === '/platform/auth/enrolment/lookup')
      return json({ displayName: 'Nadia Karim', email: 'o***@memo.example' })
    if (path === '/platform/auth/enrolment/accept') {
      state = 'MFA_ENROLMENT_REQUIRED'
      return json({ state, operator, tenantAddress })
    }
    if (path === '/platform/auth/mfa/enrolment')
      return json({ secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/memo', qrSvg })
    if (path === '/platform/tenants' && method === 'GET') {
      const items = url.searchParams.get('hasAdmin') === 'false' ? list.filter((t) => !t.hasAdmin) : list
      return json({ items })
    }
    const one = /^\/platform\/tenants\/([^/]+)$/.exec(path)
    const found = one ? list.find((t) => t.id === one[1]) : undefined
    if (found) return json(found)
    if (path === '/platform/audit') return json({ items: audit })
    return route.fulfill({ status: 404, json: { status: 404, title: 'Not Found' } })
  })
}

const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true })

/** A page of the console, opened and settled (no spinner, fonts loaded), then compared. */
async function capture(page: Page, visit: (path: string) => Promise<void>, path: string, ready: () => Promise<void>) {
  await visit(path)
  await ready()
  await networkSettled(page)
}

for (const [where, viewport, looks] of [
  ['desktop', { width: 1280, height: 800 }, variants],
  ['phone', { width: 390, height: 844 }, phoneVariants],
] as const) {
  test.describe(where, () => {
    test.use({ viewport })
    const prefix = where === 'phone' ? 'phone-' : ''

    for (const variant of looks) {
      const name = `${prefix}${variant.name}`

      test(`sign-in — ${name}`, async ({ app, page }) => {
        await setUp(page, variant, { session: 'ANONYMOUS' })
        await capture(page, app.visit, '/platform/login', () =>
          expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
        )
        await shot(page, `signin-${name}`)
      })

      test(`the link's setup — ${name}`, async ({ app, page }) => {
        await setUp(page, variant, { session: 'ANONYMOUS' })
        await capture(page, app.visit, '/platform/enrol#visual-link-token-0123456789', () =>
          expect(page.locator('input[type="password"]')).toBeVisible(),
        )
        await page.locator('input[type="password"]').fill('amber orchard compass seventeen')
        await page.locator('form button[type="submit"]').click()
        await expect(page.locator('img[src^="data:image/svg+xml"]')).toBeVisible()
        await networkSettled(page)
        await shot(page, `enrol-setup-${name}`)
      })

      test(`Organisations — ${name}`, async ({ app, page }) => {
        await setUp(page, variant)
        await capture(page, app.visit, '/platform', () =>
          expect(page.getByText('Rupsha Cooperative', { exact: true }).first()).toBeVisible(),
        )
        await shot(page, `tenants-${name}`)
      })

      test(`New organisation — ${name}`, async ({ app, page }) => {
        await setUp(page, variant)
        await capture(page, app.visit, '/platform/tenants/new', () =>
          expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
        )
        await shot(page, `new-tenant-${name}`)
      })

      test(`an organisation with the Suspend dialog — ${name}`, async ({ app, page }) => {
        await setUp(page, variant)
        await capture(page, app.visit, '/platform/tenants/t-4', () =>
          expect(page.getByRole('heading', { level: 1, name: 'Rupsha Cooperative' })).toBeVisible(),
        )
        await shot(page, `tenant-${name}`)
        const { suspend, actions } = WORDS[variant.locale]
        if (where === 'phone') {
          await page.getByRole('button', { name: actions }).click()
          await page.getByRole('dialog', { name: actions }).getByRole('button', { name: suspend }).click()
        } else {
          await page.getByRole('main').getByRole('button', { name: suspend, exact: true }).click()
        }
        await expect(page.getByRole('dialog').locator('input')).toBeVisible()
        await app.checkA11y()
        await shot(page, `tenant-suspend-${name}`)
      })

      test(`Platform audit — ${name}`, async ({ app, page }) => {
        await setUp(page, variant)
        await capture(page, app.visit, '/platform/audit', () =>
          expect(page.getByText('Padma Microfinance').first()).toBeVisible(),
        )
        await shot(page, `audit-${name}`)
      })
    }

    // One look only: the states that differ from the pages above in a part of the page.
    const variant = variants[0]
    const name = `${prefix}${variant.name}`

    test(`sign-in, the code step — ${name}`, async ({ app, page }) => {
      await setUp(page, variant, { session: 'MFA_REQUIRED' })
      await capture(page, app.visit, '/platform/login', () =>
        expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
      )
      await shot(page, `signin-code-${name}`)
    })

    test(`the link's password step — ${name}`, async ({ app, page }) => {
      await setUp(page, variant, { session: 'ANONYMOUS' })
      await capture(page, app.visit, '/platform/enrol#visual-link-token-0123456789', () =>
        expect(page.locator('input[type="password"]')).toBeVisible(),
      )
      await shot(page, `enrol-password-${name}`)
    })

    test(`Organisations, No administrator — ${name}`, async ({ app, page }) => {
      await setUp(page, variant)
      await capture(page, app.visit, '/platform?tab=no-admin', () =>
        expect(page.getByText('Padma Microfinance', { exact: true }).first()).toBeVisible(),
      )
      await shot(page, `tenants-no-admin-${name}`)
    })

    test(`Organisations, none yet — ${name}`, async ({ app, page }) => {
      await setUp(page, variant, { tenants: [] })
      await capture(page, app.visit, '/platform', () => expect(page.getByText('No organisations yet.')).toBeVisible())
      await shot(page, `tenants-empty-${name}`)
    })
  })
}
