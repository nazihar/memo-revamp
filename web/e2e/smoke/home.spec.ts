import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { expectVisibleFocus, LOOKS, lookOf, sideways, stopsInMain } from '../focus'
import { homeCardsShown, mockHome, mockMeetingNow, mockMeetingSoon, mockQuiet } from '../home-mocks'
import { chooseLanguage, chooseTheme } from '../preferences'

/**
 * Home (feature updates round 2, item 37): the greeting, the figures, Waiting for you, Coming up, Your memos in progress
 * and Go to, on the demo's own data (whatever it holds today), at 1280 and 390 px; the meeting box and the quiet day on
 * fixed answers. Every visit runs axe and the CSP fixture, in light, dark and Arabic.
 */

const main = (page: Page) => page.getByRole('main')
const figures = (page: Page) => main(page).getByRole('list', { name: 'Your figures' })
const waiting = (page: Page) => main(page).getByRole('region', { name: 'Waiting for you' })
const rows = (page: Page) => waiting(page).getByRole('list', { name: 'Waiting for you' }).getByRole('listitem')

/** The count in the figure's name: "Waiting for you 16 2 overdue", once it has one. */
async function counted(page: Page, label: string): Promise<number> {
  const value = figures(page).getByRole('link', { name: label }).locator('[id$="-v"]')
  await expect(value).toHaveText(/^\d+$/)
  return Number(await value.textContent())
}

test.describe('Home as the demo approver', () => {
  test.use({ role: 'user' })

  test.describe('1280 px', () => {
    test.use({ viewport: { width: 1280, height: 900 } })

    test('the greeting, the four figures and the sections, in light, dark and Arabic', async ({ app, page }) => {
      await app.visit('/')
      await expect(
        page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Demo$/ }),
      ).toBeVisible()
      // The comma after the weekday is optional: WebKit on Linux formats with the system's ICU, which may leave it out.
      await expect(
        page.getByText(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? \d{1,2} \w+ \d{4}$/),
      ).toBeVisible()
      await expect(main(page).getByRole('link', { name: 'New memo' })).toHaveAttribute('href', '/memos/new')
      const four = figures(page).getByRole('link')
      await expect(four).toHaveCount(4)
      await expect(four.nth(0)).toHaveAccessibleName(/^Waiting for you \d+ (Nothing|\d+) overdue$/)
      await expect(four.nth(1)).toHaveAccessibleName(
        /^Your memos in progress \d+ (Longest wait: (since today|\d+ days?)|Nothing in review)$/,
      )
      await expect(four.nth(2)).toHaveAccessibleName(/^Meetings this week \d+ (Next: .+|None planned)$/)
      // The demo approver oversees no unit.
      await expect(four.nth(3)).toHaveAccessibleName(
        /^Decisions usually take (Under a day|\d+ days?|–) (Memos you’re part of, last 12 weeks|No decisions in the last 12 weeks)$/,
      )
      const goTo = main(page).getByRole('navigation', { name: 'Go to' })
      await expect(goTo.getByRole('link', { name: /^Your drafts/ })).toHaveAttribute('href', '/inbox?tab=drafts')
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()

      await chooseTheme(page, 'Dark')
      await expect(page.locator('html')).toHaveClass(/dark/)
      await app.checkA11y()

      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expect(page.getByRole('heading', { level: 1, name: /، Demo$/ })).toBeVisible()
      await expect(main(page).getByRole('region', { name: 'بانتظارك' })).toBeVisible()
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })

    test('the figure and the list agree; Show all opens the rest; a line opens where it is done', async ({
      app,
      page,
    }) => {
      await app.visit('/')
      const count = await counted(page, 'Waiting for you')
      test.skip(count === 0, 'nothing waits for the demo approver today')
      await expect(rows(page)).toHaveCount(Math.min(count, 6))
      await figures(page)
        .getByRole('link', { name: /^Waiting for you/ })
        .click()
      await expect(page).toHaveURL(/#home-waiting$/)
      await expect(rows(page)).toHaveCount(await counted(page, 'Waiting for you'))
      await app.checkA11y()
      await rows(page).getByRole('link').first().click()
      await expect(page).toHaveURL((url) => url.pathname !== '/')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    })

    test('the other figures and Go to open their lists', async ({ app, page }) => {
      await app.visit('/')
      await figures(page)
        .getByRole('link', { name: /^Your memos in progress/ })
        .click()
      await expect(page).toHaveURL(/\/inbox\?tab=progress&part=wrote&status=review$/)
      await expect(page.getByRole('tab', { name: 'Ongoing', selected: true })).toBeVisible()
      await page.goBack()
      await figures(page)
        .getByRole('link', { name: /^Meetings this week/ })
        .click()
      await expect(page.getByRole('heading', { level: 1, name: 'Meetings' })).toBeVisible()
      await page.goBack()
      await main(page).getByRole('link', { name: 'Saved searches' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Saved searches' })).toBeVisible()
      await app.checkA11y()
    })

    test('the sidebar’s Memos badge counts the memos that wait; collapsed, its dot and tooltip say the same', async ({
      app,
      page,
    }) => {
      const answer = page.waitForResponse((r) => r.url().endsWith('/api/v1/inbox/summary') && r.ok())
      await app.visit('/')
      const summary = (await (await answer).json()) as { tasks: number; returned: number }
      const count = summary.tasks + summary.returned
      const name = count === 0 ? 'Memos' : `Memos, ${String(count)} waiting for you`
      const nav = page.getByRole('navigation', { name: 'Main navigation' })
      const memos = nav.getByRole('link', { name: /^Memos/ })
      await expect(memos).toHaveAccessibleName(name)
      await page.getByRole('button', { name: 'Toggle navigation' }).click()
      await expect(nav).toHaveAttribute('data-collapsible', 'icon')
      await expect(memos).toHaveAccessibleName(name)
      await expect(memos.locator('[data-slot="sidebar-menu-dot"]')).toBeVisible({ visible: count > 0 })
      // The collapsed sidebar's tooltips are a chunk of their own: point again until it has loaded.
      const tip = page.locator('[data-slot="tooltip-content"]')
      await expect(async () => {
        await nav.getByRole('link', { name: 'Home' }).hover()
        await memos.hover()
        await expect(tip).toHaveText(name, { timeout: 2000 })
      }).toPass()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Toggle navigation' }).click()
      await expect(nav).not.toHaveAttribute('data-collapsible', 'icon')
    })
  })

  test('on a phone: New memo at the top, the list, then the figures two by two', async ({ app, page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit('/')
    await expect(main(page).getByRole('link', { name: 'New memo' })).toBeVisible()
    await counted(page, 'Waiting for you')
    const four = figures(page).getByRole('link')
    const [list, first, second, third] = await Promise.all([
      waiting(page).boundingBox(),
      ...[0, 1, 2].map((i) => four.nth(i).boundingBox()),
    ])
    expect(first?.y ?? 0).toBeGreaterThan((list?.y ?? 0) + (list?.height ?? 0))
    expect(Math.round(first?.y ?? 0)).toBe(Math.round(second?.y ?? -1))
    expect(third?.y ?? 0).toBeGreaterThan(first?.y ?? 0)
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()
  })
})

test.describe('Home as a unit head', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 900 } })

  test('the fourth figure is what is overdue in the team, and opens the unit’s report', async ({ app, page }) => {
    await app.visit('/')
    const team = figures(page).getByRole('link', { name: /^Overdue in your team \d+ .+$/ })
    await expect(team).toHaveAttribute('href', /^\/dashboards\/approvals\?scope=unit%3A[\w-]+$/)
    await team.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Memo reports' })).toBeVisible()
    await expect(page.getByText(/^Showing: (?!Me,)/)).toBeVisible()
  })
})

/** Fixed answers and a fixed clock, over the signed-in demo approver: what the demo's own data cannot promise. */
test.describe('Home on fixed days', () => {
  test.use({ role: 'user', timezoneId: 'Asia/Dhaka' })

  for (const width of [1280, 390]) {
    test(`a meeting under way stands first, with the item it is on, at ${String(width)} px`, async ({ app, page }) => {
      await page.setViewportSize({ width, height: 900 })
      await mockHome(page, 'light', 'en')
      await mockMeetingNow(page)
      await app.visit('/')
      await homeCardsShown(page)
      const box = main(page).getByRole('region', { name: 'Management Credit Committee', exact: true })
      await expect(box).toContainText('Happening now')
      await expect(box).toContainText(/Started at .+\. Now on item 3: Credit line renewal for Meghna Agro/)
      await expect(box.getByRole('link', { name: 'Join the meeting' })).toHaveAttribute('href', '/meetings/g0')
      const [top, list] = await Promise.all([box.boundingBox(), waiting(page).boundingBox()])
      expect(top?.y ?? 0).toBeLessThan(list?.y ?? 0)
      expect(await sideways(page)).toBe(0)
      await app.checkA11y()
    })
  }

  test('shortly before a meeting the box counts down and opens the papers', async ({ app, page }) => {
    await mockHome(page, 'light', 'en')
    await mockMeetingSoon(page)
    await app.visit('/')
    const box = main(page).getByRole('region', { name: 'Management Credit Committee', exact: true })
    await expect(box).toContainText('Starts in 15 minutes')
    await expect(box).toContainText('Board room, 9th floor')
    await expect(box.getByRole('link', { name: 'Open the papers' })).toHaveAttribute('href', '/meetings/g1')
    await app.checkA11y()
  })

  test('on a quiet day it says so, and leaves the empty sections out', async ({ app, page }) => {
    await mockHome(page, 'light', 'en')
    await mockQuiet(page)
    await app.visit('/')
    await expect(waiting(page)).toContainText('Nothing is waiting for you.')
    await expect(main(page).getByRole('region', { name: 'Your memos in progress' })).toBeVisible()
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([
      'Waiting for you',
      'Your memos in progress',
      'Go to',
    ])
    await app.checkA11y()
  })
})

/**
 * Home at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe and the CSP fixture; the keyboard order through
 * it in English and Arabic; and 400 % zoom (320 × 256 CSS px, WCAG 1.4.10). Each focused control must show its outline
 * and not sit under the top bar (WCAG 2.4.7, 2.4.11).
 */
const homeWords = {
  en: { newMemo: 'New memo', waiting: 'Waiting for you', saved: 'Saved searches' },
  ar: { newMemo: 'مذكرة جديدة', waiting: 'بانتظارك', saved: 'عمليات البحث المحفوظة' },
}

test.describe('Home at every width', () => {
  test.use({ role: 'headCredit' })

  for (const width of [390, 800, 1280, 1440]) {
    for (const look of LOOKS) {
      test(`${String(width)} px, ${look.name}`, async ({ app, page }) => {
        await page.setViewportSize({ width, height: 900 })
        await lookOf(page, look.theme, look.locale)
        await app.visit('/')
        const w = homeWords[look.locale]
        await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
        if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(main(page).getByRole('region', { name: w.waiting, exact: true })).toBeVisible()
        await expect(main(page).getByRole('link', { name: w.saved })).toBeVisible()
        expect(await sideways(page)).toBe(0)
      })
    }
  }
})

test.describe('Home by keyboard', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 900 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`New memo first, then the page’s order down to Saved searches, each with its outline (${locale})`, async ({
      app,
      page,
    }) => {
      const w = homeWords[locale]
      await lookOf(page, 'light', locale)
      await app.visit('/')
      const stops = await stopsInMain(page)
      expectVisibleFocus(stops)
      expect(stops[0]?.name).toBe(w.newMemo)
      expect(stops.some((s) => s.name === w.saved)).toBe(true)
    })
  }
})

test.describe('Home at 400 % zoom', () => {
  test.use({ role: 'headCredit', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`Home reflows to 320 px, each control focusable in view (${locale})`, async ({ app, page }) => {
      await lookOf(page, 'light', locale)
      await app.visit('/')
      expect(await sideways(page)).toBe(0)
      expectVisibleFocus(await stopsInMain(page))
      expect(await sideways(page)).toBe(0)
    })
  }
})
