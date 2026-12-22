import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { phase5, setUpPhase5, variants } from './phase5'

/**
 * Visual regression (nightly) of voting in a meeting (Phase 5 E05; E10 T4, C14), on the capture's Management Credit
 * Committee meeting in progress with an open-ballot vote open on its item (`phase5.ts`): the vote card on the chair's
 * meeting page (Demo Director, who has not voted, his choices shown), and the secretary's vote panel in the Decisions tab; light/dark ×
 * LTR/RTL and the card on a phone. An ARIA snapshot of the card stands in for a screen reader's reading of it (E10 Q3).
 */
const MOTION = 'That the committee approves the liquidity plan for 2027.'
const ITEM = 'Liquidity plan'
const words = (locale: string) =>
  locale === 'ar'
    ? { yourVote: 'صوتك', voteHere: 'صوّت هنا', decisions: 'القرارات', agenda: 'جدول الأعمال' }
    : { yourVote: 'Your vote', voteHere: 'Vote here', decisions: 'Decisions', agenda: 'Agenda' }

/**
 * The chair's card on the meeting page: in the room he presents, so the card offers Vote here, and pressing it shows the
 * choices (Your vote).
 */
async function voteCard(page: Page, w: ReturnType<typeof words>): Promise<Locator> {
  const card = page
    .getByRole('region')
    .filter({ hasText: MOTION })
    .filter({ has: page.getByRole('heading', { level: 3 }) })
    .last()
  await card.getByRole('button', { name: w.voteHere }).click()
  await expect(card.getByRole('group', { name: w.yourVote })).toBeVisible()
  return card
}

for (const variant of variants) {
  test(`the chair's vote card — ${variant.name}`, async ({ app, page }) => {
    await setUpPhase5(page, 'director', variant.theme, variant.locale)
    await app.visit(`/meetings/${phase5.meetingId}?tab=agenda`)
    const card = await voteCard(page, words(variant.locale))
    await expect(card).toHaveScreenshot(`card-${variant.name}.png`)
    if (variant.name === 'light-ltr') await expect(card).toMatchAriaSnapshot({ name: 'vote-card.aria.yml' })
  })

  test(`the secretary's vote panel — ${variant.name}`, async ({ app, page }) => {
    await setUpPhase5(page, 'secretary', variant.theme, variant.locale)
    await app.visit(`/meetings/${phase5.meetingId}?tab=decisions`)
    const w = words(variant.locale)
    await page.getByRole('tab', { name: w.decisions }).click()
    await page.getByRole('navigation', { name: w.agenda }).getByRole('button', { name: ITEM }).click()
    const panel = page.getByRole('region').filter({ hasText: MOTION }).last()
    await expect(panel).toBeVisible()
    await expect(panel).toHaveScreenshot(`panel-${variant.name}.png`)
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test(`the chair's vote card — light-ltr`, async ({ app, page }) => {
    await setUpPhase5(page, 'director', 'light', 'en')
    await app.visit(`/meetings/${phase5.meetingId}?tab=agenda`)
    const card = await voteCard(page, words('en'))
    await expect(card).toHaveScreenshot('card-phone-light-ltr.png')
  })
})
