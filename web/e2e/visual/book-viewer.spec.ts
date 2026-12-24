import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { phase5, setUpPhase5, variants } from './phase5'

/**
 * Visual regression (nightly) of a member's board book (Phase 5 E03, E04, E07 L4; E10 T4, C14): the card "Your board
 * book" on a member's meeting page (Demo Head of Finance; the chair has the officers' panel instead), and Demo
 * Director's copy in the viewer while the meeting is in progress (the book follows
 * it: "Now Item n"), with his note on page 2 open; light/dark × LTR/RTL and on a phone. The answers are the capture's
 * (`phase5.ts`); the pages are a generated PDF of the copy's page count, read in ranges. ARIA snapshots of the viewer,
 * the note card and the follow announcement stand in for a screen reader's reading of them (E10 Q3).
 */
const EN = { card: 'Your board book', open: 'Open the book', now: /^Now/, pages: 'Pages' }
const AR = { card: 'كتابك للمجلس', open: 'فتح الكتاب', now: /^الآن/, pages: 'الصفحات' }

async function viewerOf(page: Page) {
  // Opening a copy, drawing its pages and waiting for the view to rest outlasts 30 s when the suite runs in parallel.
  test.slow()
  const viewer = page.getByRole('dialog').first()
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  // A page drawn: its canvas is in place.
  await expect(viewer.locator('canvas').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('main').getByRole('progressbar')).toHaveCount(0)
  // The book has gone where it goes (the item in progress, or the page asked for) and stays: nothing scrolls between two
  // looks half a second apart.
  const scrolled = () =>
    viewer.evaluate((root) =>
      [root, ...root.querySelectorAll('*')]
        .filter((el) => el.scrollHeight > el.clientHeight)
        .map((el) => `${String(el.scrollTop)},${String(el.scrollLeft)}`)
        .join(' '),
    )
  let last = ''
  await expect
    .poll(
      async () => {
        const now = await scrolled()
        const same = now === last
        last = now
        return same
      },
      { timeout: 15_000, intervals: [500] },
    )
    .toBe(true)
  return viewer
}

/**
 * The viewer fills the window: the page's screenshot with its pages masked as one box (PDF.js draws them; a mask per
 * canvas would paint over the toolbar where a page scrolls under it).
 */
async function viewerShot(page: Page, viewer: Locator, name: string, pages: string) {
  await expect(page).toHaveScreenshot(name, { mask: [viewer.getByRole('region', { name: pages })], timeout: 15_000 })
}

for (const variant of variants) {
  const words = variant.locale === 'ar' ? AR : EN
  test(`the board book card — ${variant.name}`, async ({ app, page }) => {
    await setUpPhase5(page, 'member', variant.theme, variant.locale)
    await app.visit(`/meetings/${phase5.meetingId}?tab=agenda`)
    const card = page.getByRole('region', { name: words.card })
    await expect(card.getByRole('button', { name: words.open })).toBeVisible()
    await expect(card).toHaveScreenshot(`card-${variant.name}.png`)
  })

  test(`the viewer following the meeting — ${variant.name}`, async ({ app, page }) => {
    await setUpPhase5(page, 'director', variant.theme, variant.locale)
    await app.visit(`/meetings/${phase5.meetingId}?copy=mine`)
    const viewer = await viewerOf(page)
    await expect(viewer.getByRole('button', { name: words.now })).toBeVisible()
    await viewerShot(page, viewer, `viewer-${variant.name}.png`, words.pages)
    if (variant.name === 'light-ltr') {
      await expect(viewer.getByRole('button', { name: words.now })).toMatchAriaSnapshot({ name: 'follow.aria.yml' })
      // The viewer's controls (the template leaves out the pages, which PDF.js fills as they come into view).
      await expect(viewer).toMatchAriaSnapshot({ name: 'viewer.aria.yml' })
    }
  })
}

test('the note card on page 2 — light-ltr', async ({ app, page }) => {
  await setUpPhase5(page, 'director', 'light', 'en')
  await app.visit(`/meetings/${phase5.meetingId}?copy=mine&page=2`)
  const viewer = await viewerOf(page)
  await viewer.getByRole('button', { name: /^Your note on page 2: / }).click()
  const card = viewer.getByRole('dialog', { name: 'Your note · page 2' })
  await expect(card).toBeVisible()
  await expect(card).toHaveScreenshot('note-light-ltr.png')
  await expect(card).toMatchAriaSnapshot({ name: 'note.aria.yml' })
})

// The section is taller than the suite's 800-pixel window: a taller one shows it whole, clear of the sticky top bar.
test.describe('the committee type', () => {
  test.use({ viewport: { width: 1280, height: 1600 } })

  for (const variant of variants) {
    test(`the committee type's Board book section — ${variant.name}`, async ({ app, page }) => {
      await setUpPhase5(page, 'tenantAdmin', variant.theme, variant.locale)
      await app.visit(`/admin/committee-types/${phase5.typeId}?version=${String(phase5.typeVersion)}`)
      const ar = variant.locale === 'ar'
      await page.getByRole('tab', { name: ar ? 'الاجتماعات' : 'Meetings', exact: true }).click()
      const section = page.getByRole('group', { name: ar ? 'كتاب المجلس' : 'Board book' })
      await expect(section).toBeVisible()
      await expect(section).toHaveScreenshot(`type-${variant.name}.png`)
    })
  }
})

test.describe('tablet held upright', () => {
  test.use({ viewport: { width: 820, height: 1180 } })

  test('the viewer following the meeting, the notes open — light-ltr', async ({ app, page }) => {
    await setUpPhase5(page, 'director', 'light', 'en')
    await app.visit(`/meetings/${phase5.meetingId}?copy=mine`)
    const viewer = await viewerOf(page)
    await viewer.getByRole('button', { name: 'Notes', exact: true }).click()
    await expect(viewer.getByRole('region', { name: 'Notes' }).getByText('Page 2', { exact: true })).toBeVisible()
    await viewerShot(page, viewer, 'viewer-tablet-light-ltr.png', EN.pages)
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the viewer following the meeting — light-ltr', async ({ app, page }) => {
    await setUpPhase5(page, 'director', 'light', 'en')
    await app.visit(`/meetings/${phase5.meetingId}?copy=mine`)
    const viewer = await viewerOf(page)
    await viewerShot(page, viewer, 'viewer-phone-light-ltr.png', EN.pages)
  })
})
