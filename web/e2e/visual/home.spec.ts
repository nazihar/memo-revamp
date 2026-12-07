import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { homeCardsShown, mockHome, mockSecretary } from '../home-mocks'

/**
 * Visual regression (nightly) of Home (redesign E04 T10 and T11, design §3; the Home and HomePhone boards) for a unit
 * head on a committee: the date and the greeting, At a glance, Needs your decision, My meetings and My committees,
 * Your memos with a returned memo's remark, Your unit, Notifications and Saved searches, and the sidebar's Inbox badge,
 * light and dark × LTR and RTL at 1280 px; and on a phone, one column in the HomePhone order. The API is mocked with
 * fixed data typed by the generated client; the clock is fixed, so the greeting, the dates and the due words are
 * stable.
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const

for (const variant of variants) {
  test(`home — ${variant.name}`, async ({ app, page }) => {
    await mockHome(page, variant.theme, variant.locale)
    await app.visit('/')
    await homeCardsShown(page)
    await expect(page.getByRole('main').getByText('Credit Division').first()).toBeVisible()
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`home-${variant.name}.png`, { fullPage: true })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`home on a phone, one column in the HomePhone order — ${variant.name}`, async ({ app, page }) => {
      await mockHome(page, variant.theme, variant.locale)
      await app.visit('/')
      await homeCardsShown(page)
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`phone-home-${variant.name}.png`, { fullPage: true })
    })
  }
})

/**
 * E11 T9: Home for the committee secretary (E11 T7, IMPROVEMENTS 58): Your committee work under Needs your decision,
 * with the Management Credit Committee's next meeting and its lines (a paper to triage, an agenda to publish, two actions
 * to verify, a draft action), and no Your unit card; in the four looks and on a phone.
 */
async function committeeWorkShown(page: Page) {
  await homeCardsShown(page)
  // The card loads lazily: its triage line links to the committee's Submissions tab, in either language.
  await expect(page.getByRole('main').locator('a[href*="tab=submissions"]')).toBeVisible()
}

for (const variant of variants) {
  test(`home for the committee secretary — ${variant.name}`, async ({ app, page }) => {
    await mockHome(page, variant.theme, variant.locale)
    await mockSecretary(page)
    await app.visit('/')
    await committeeWorkShown(page)
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`secretary-${variant.name}.png`, { fullPage: true })
  })
}

test.describe('the secretary on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`home for the committee secretary on a phone — ${variant.name}`, async ({ app, page }) => {
      await mockHome(page, variant.theme, variant.locale)
      await mockSecretary(page)
      await app.visit('/')
      await committeeWorkShown(page)
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`phone-secretary-${variant.name}.png`, { fullPage: true })
    })
  }
})
