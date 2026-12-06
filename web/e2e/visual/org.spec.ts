import type { Page } from '@playwright/test'
import type { OrgHistoryPage, OrgPositionDetail } from '../../src/api/generated/types.gen'
import { expect, test } from '../fixtures'

/**
 * Visual regression (nightly) of the org directory: tree, unit path, the unit's labelled values, Add position and its
 * ⋯ menu, positions and sub-units, light/dark × LTR/RTL; a position with its facts (Held by, Reports to as a link, the
 * unit's path), its holders over time and the change history in words; and the organisation on a phone, drilled down
 * without a tree (redesign E06 T8, re-rendered at T10). The API is mocked with fixed data; baselines are rendered on
 * Linux in the Playwright container (web/e2e/README.md).
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const

const unit = (id: string, code: string, name: string, parentId?: string) => ({
  id,
  legalEntityId: 'e1',
  ...(parentId ? { parentId } : {}),
  code,
  name,
  validFrom: '2026-01-01',
  version: 0,
})
const units = [
  unit('bod', 'BOD', 'Board of Directors'),
  unit('ceo', 'CEO', 'Office of the Managing Director', 'bod'),
  unit('crd', 'CRD', 'Credit Division', 'ceo'),
  unit('ops', 'OPS', 'Operations Division', 'ceo'),
  unit('fin', 'FIN', 'Finance Division', 'ceo'),
]
const position = (id: string, title: string, head: boolean) => ({
  id,
  unitId: 'crd',
  title,
  head,
  validFrom: '2026-01-01',
  version: 0,
})

/** Credit Division's Head of Credit: held since January, reporting to the Managing Director, with a past holder. */
const positionDetail: OrgPositionDetail = {
  position: { ...position('p1', 'Head of Credit', true), code: 'CRD-H' },
  unit: units[2]!,
  unitPath: [units[0]!, units[1]!],
  assignments: [
    {
      id: 'a2',
      person: { id: 'u1', displayName: 'Farhana Rahman', email: 'farhana.rahman@demo.example' },
      positionId: 'p1',
      status: 'ACTIVE',
      validFrom: '2026-01-01',
      version: 0,
    },
    {
      id: 'a1',
      person: { id: 'u3', displayName: 'Rezaul Karim', email: 'rezaul.karim@demo.example' },
      positionId: 'p1',
      status: 'ACTIVE',
      validFrom: '2025-03-01',
      validTo: '2025-12-31',
      version: 1,
    },
  ],
  reportingLines: [
    {
      id: 'l1',
      positionId: 'p1',
      reportsTo: { ...position('p0', 'Managing Director', true), unitId: 'ceo' },
      status: 'ACTIVE',
      validFrom: '2026-01-01',
      version: 0,
    },
  ],
  canManage: true,
  today: '2026-10-14',
}

const history: OrgHistoryPage = {
  items: [
    {
      occurredAt: '2026-01-01T09:00:00Z',
      action: 'org.assignment.created',
      actor: 'Demo Org Admin',
      objectType: 'org.assignment',
      objectId: 'a2',
      after: { validFrom: '2026-01-01', status: 'ACTIVE' },
    },
    {
      occurredAt: '2025-12-20T09:00:00Z',
      action: 'org.assignment.ended',
      actor: 'Demo Org Admin',
      objectType: 'org.assignment',
      objectId: 'a1',
      before: { validFrom: '2025-03-01', validTo: null, status: 'ACTIVE' },
      after: { validFrom: '2025-03-01', validTo: '2025-12-31', status: 'ACTIVE' },
    },
    {
      occurredAt: '2025-11-02T09:00:00Z',
      action: 'org.position.updated',
      actor: 'Demo Org Admin',
      objectType: 'org.position',
      objectId: 'p1',
      before: { title: 'Credit Head' },
      after: { title: 'Head of Credit' },
    },
  ],
}

async function setUp(page: Page, theme: string, locale: string) {
  await page.addInitScript(
    ({ theme, locale }) => {
      localStorage.setItem('memo.theme', theme)
      localStorage.setItem('memo.locale', locale)
    },
    { theme, locale },
  )
  await page.clock.setFixedTime(new Date('2026-10-14T10:00:05Z'))
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        state: 'AUTHENTICATED',
        organisation: 'Demo Organization',
        user: { id: 'u0', email: 'orgadmin@demo.example', displayName: 'Demo Org Admin', tenantAdmin: false },
      },
    }),
  )
  await page.route('**/api/v1/me/access', (route) =>
    route.fulfill({
      json: {
        permissions: [
          { key: 'directory.read', tenantWide: true, scopeUnitIds: [] },
          { key: 'org.manage', tenantWide: true, scopeUnitIds: [] },
        ],
        clearance: { rank: 0, name: 'Public' },
      },
    }),
  )
  await page.route('**/api/v1/org/legal-entities', (route) =>
    route.fulfill({ json: [{ id: 'e1', name: 'Demo Bank PLC', validFrom: '2026-01-01', version: 0 }] }),
  )
  await page.route('**/api/v1/org/units?*', (route) => route.fulfill({ json: units }))
  await page.route('**/api/v1/org/units', (route) => route.fulfill({ json: units }))
  await page.route('**/api/v1/org/units/crd', (route) =>
    route.fulfill({ json: { unit: units[2], path: [units[0], units[1]], canManage: true } }),
  )
  await page.route('**/api/v1/org/units/crd/positions', (route) =>
    route.fulfill({
      json: [
        {
          position: position('p1', 'Head of Credit', true),
          holder: { id: 'u1', displayName: 'Farhana Rahman', email: 'farhana.rahman@demo.example' },
          holderSince: '2026-01-01',
        },
        { position: position('p2', 'Credit Analyst', false) },
        {
          position: position('p3', 'Relationship Manager', false),
          holder: { id: 'u2', displayName: 'Tanvir Ahmed', email: 'tanvir.ahmed@demo.example' },
          holderSince: '2026-03-15',
        },
      ],
    }),
  )
  await page.route('**/api/v1/org/positions/p1', (route) => route.fulfill({ json: positionDetail }))
  await page.route('**/api/v1/org/history/position/p1/page*', (route) => route.fulfill({ json: history }))
}

for (const variant of variants) {
  test(`org directory — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/org?unit=crd')
    await expect(page.getByRole('table', { name: /.+/ }).getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`${variant.name}.png`, { fullPage: true })
  })
}

for (const variant of [variants[0], variants[3]]) {
  test(`position with its history — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/org/positions/p1')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.getByRole('button', { name: /^(Change history|سجل التغييرات)$/ }).click()
    await expect(page.getByText('Demo Org Admin').first()).toBeVisible()
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`position-${variant.name}.png`, { fullPage: true })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`org directory on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale)
      await app.visit('/org?unit=crd')
      await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible()
      await expect(page).toHaveScreenshot(`phone-${variant.name}.png`, { fullPage: true })
    })
  }
})
