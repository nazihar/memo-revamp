import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { homeCardsShown, mockHome, mockMeetingNow, mockMeetingSoon, mockQuiet, mockSecretary } from '../home-mocks'

/**
 * Visual regression (nightly) of Home (feature updates round 2, item 37) for a unit head on a committee: the figures,
 * Waiting for you with a returned memo's remark, Coming up, Your memos in progress and Go to, light and dark × LTR and
 * RTL at 1280 px and on a phone; for the committee secretary, with their committee's work in the list; the box of a
 * meeting under way and of one about to start; and a quiet day. The API is mocked with fixed data typed by the generated
 * client; the clock is fixed, so the greeting, the dates and the due words are stable.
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
    test(`home on a phone, one column — ${variant.name}`, async ({ app, page }) => {
      await mockHome(page, variant.theme, variant.locale)
      await app.visit('/')
      await homeCardsShown(page)
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`phone-home-${variant.name}.png`, { fullPage: true })
    })
  }
})

async function committeeWorkShown(page: Page) {
  await homeCardsShown(page)
  // The triage line links to the committee's Papers tab, in either language.
  await expect(page.getByRole('main').locator('a[href*="tab=submissions"]')).toBeVisible()
}

/** The meeting box and the quiet day, in light and dark. */
for (const variant of variants.slice(0, 2)) {
  for (const [name, answers, seen] of [
    ['meeting-now', mockMeetingNow, 'Now on item 3'],
    ['meeting-soon', mockMeetingSoon, 'Starts in 15 minutes'],
    ['quiet', mockQuiet, 'Nothing is waiting for you.'],
  ] as const) {
    test(`home, ${name} — ${variant.name}`, async ({ app, page }) => {
      await mockHome(page, variant.theme, variant.locale)
      await answers(page)
      await app.visit('/')
      await expect(page.getByRole('main').getByText(seen)).toBeVisible()
      await expect(page.getByRole('main').locator('#home-progress')).toBeVisible()
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`${name}-${variant.name}.png`, { fullPage: true })
    })
  }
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
      // The phone's shorter list: its button comes once every source has answered.
      await expect(page.locator('section[aria-labelledby="home-waiting"]').getByRole('button')).toBeVisible()
      await expect(page.locator('#home-progress')).toBeVisible()
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`phone-secretary-${variant.name}.png`, { fullPage: true })
    })
  }
})
