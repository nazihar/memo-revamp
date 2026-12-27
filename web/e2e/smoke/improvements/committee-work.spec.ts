import type { Locator, Page } from '@playwright/test'
import { creditMemoToCommittee, triageMenu } from '../../cycle'
import { expect, test, type App } from '../../fixtures'
import { expectVisibleFocus, sideways, stopsInMain } from '../../focus'
import { committeeId, MeetingApi } from '../../meetings'
import { chooseLanguage } from '../../preferences'
import { pageAs } from '../../roles'

/**
 * E11 T7, "Your committee work" on Home (`design.md §5`, IMPROVEMENTS 58): the demo's company secretary, secretary of
 * every demo committee, sees the card under Needs your decision. A credit proposal waits for the Management Credit
 * Committee's triage; its line leads to the committee's Papers tab, and after the paper is accepted Home counts
 * one fewer. The card is checked with axe and the CSP fixture at 1440 and 390 px in English and Arabic, by keyboard and
 * at 400 % zoom. A member and the chair get no card.
 */

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

/** Home's card, found by its heading's id: its name is the organisation's word for committees, in either language. */
const card = (page: Page): Locator => page.locator('section[aria-labelledby="home-work"]')

interface Work {
  committees: { forum: { id: string; code: string }; counts: { triage: number } }[]
}

/** Opens Home and answers the papers waiting for the Management Credit Committee's triage, as Home was told. */
async function homeTriage(page: Page, mcc: string): Promise<number> {
  const answer = page.waitForResponse((r) => r.url().endsWith('/api/v1/me/committee-work') && r.ok())
  await page.goto('/')
  const work = (await (await answer).json()) as Work
  return work.committees.find((c) => c.forum.id === mcc)?.counts.triage ?? 0
}

/** The ids of the papers waiting for [mcc]'s triage, as the API lists them to the secretary. */
async function queued(api: MeetingApi, mcc: string): Promise<Set<string>> {
  const papers = await api.get<{ id: string; status: string }[]>(`/forums/${mcc}/submissions`)
  return new Set(papers.filter((p) => p.status === 'QUEUED').map((p) => p.id))
}

/** The triage line's words in English. */
const triageWords = (count: number) => `${String(count)} ${count === 1 ? 'paper' : 'papers'} waiting for triage`

/** [check] then axe at 1440 and 390 px, in English and then in Arabic (switched in the account menu, and back after). */
async function everyLook(page: Page, app: App, check: (arabic: boolean) => Promise<void>): Promise<void> {
  for (const arabic of [false, true]) {
    if (arabic) {
      await chooseLanguage(page, 'العربية')
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    }
    for (const size of WIDTHS) {
      await page.setViewportSize(size)
      await check(arabic)
      await app.checkA11y()
    }
  }
  await chooseLanguage(page, 'English')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
}

test.describe('Your committee work, as the committee secretary', () => {
  test.use({ role: 'secretary' })

  test('follows the triage line to the Papers tab, and Home counts one fewer after the paper is accepted', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')
    const subject = `E2E committee work ${String(Date.now())}`
    const initiator = await pageAs(browser, 'user')
    await creditMemoToCommittee(initiator, browser, { subject, customer: 'Karnaphuli Jute Mills', amount: 15_000_000 })
    await initiator.context().close()

    const before = await queued(api, mcc)
    const waiting = await homeTriage(page, mcc)
    expect(waiting).toBeGreaterThanOrEqual(1)
    await app.checkA11y()

    const main = page.getByRole('main')
    const work = card(page)
    const mccLines = work.getByRole('list', { name: 'Management Credit Committee' })
    // The triage line: its name is the count and the words, with no next meeting under them.
    const line = mccLines.locator(`a[href="/committees/${mcc}?tab=submissions"]`)
    await everyLook(page, app, async (arabic) => {
      await expect(work.getByRole('heading', { level: 2 })).toHaveText(
        arabic ? 'عملك في أمانة سر لجنة' : 'Your committee work',
      )
      // Under Needs your decision. The headings are read again until they settle: after the window changes, Home
      // can still be moving its cards between the desktop and phone layouts.
      const needs = arabic ? 'بانتظار قرارك' : 'Needs your decision'
      await expect(main.getByRole('heading', { level: 2, name: needs, exact: true })).toBeVisible()
      await expect
        .poll(async () => {
          const titles = await main.getByRole('heading', { level: 2 }).allTextContents()
          const at = titles.indexOf(needs)
          return at >= 0 ? titles[at + 1] : undefined
        })
        .toBe(arabic ? 'عملك في أمانة سر لجنة' : 'Your committee work')
      await expect(line).toBeVisible()
      // In Arabic the count is in the locale's digits, so the line's words are read in English only.
      if (!arabic) await expect(line).toHaveAccessibleName(triageWords(waiting))
      // The secretary has no unit to oversee: no Your unit card, no Dashboard.
      await expect(main.locator('section[aria-labelledby="home-unit"]')).toHaveCount(0)
      await expect(page.locator('a[href^="/dashboards/approvals"]')).toHaveCount(0)
    })

    // By keyboard: the line opens the committee on its Papers tab, where the paper is accepted from its row's
    // Triage menu (a desktop table: phones show cards).
    await page.setViewportSize(WIDTHS[0])
    // The page may lay itself out again after the resize and take the focus with it (PR #408 CI): focus until it holds.
    await expect(async () => {
      await line.focus()
      await expect(line).toBeFocused({ timeout: 1_000 })
    }).toPass({ timeout: 10_000 })
    await line.press('Enter')
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`/committees/${mcc}?tab=submissions`)
    await expect(page.getByRole('tab', { name: /^Papers/ })).toHaveAttribute('aria-selected', 'true')
    await app.checkA11y()
    const triage = triageMenu(page, subject)
    await triage.focus()
    await triage.press('Enter')
    await page.getByRole('menuitem', { name: 'Accept', exact: true }).press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Accept the paper' })
    await dialog.getByRole('button', { name: 'Accept', exact: true }).press('Enter')
    await expect(page.getByText('Paper accepted.')).toBeVisible()
    await expect(triage).toHaveCount(0)

    // Home reads the work again: the accepted paper is no longer counted. Other journeys on the stack may queue papers
    // for the committee meanwhile; those are allowed for.
    const now = await homeTriage(page, mcc)
    const added = [...(await queued(api, mcc))].filter((id) => !before.has(id)).length
    expect(now).toBeLessThanOrEqual(waiting - 1 + added)
    if (now > 0) {
      await expect(line).toHaveAccessibleName(triageWords(now))
    } else {
      await expect(line).toHaveCount(0)
    }
    await app.checkA11y()
  })

  for (const locale of ['English', 'العربية'] as const) {
    test(`by keyboard and at 400 % zoom (${locale}): each stop named, outlined and uncovered, nothing sideways`, async ({
      app,
      page,
    }) => {
      test.setTimeout(180_000)
      // Not in English: Firefox and WebKit abort a page opened again while it still loads (nightly, 2026-12-26 and 27).
      if (locale !== 'English') {
        await app.visit('/')
        await chooseLanguage(page, locale)
      }
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 320, height: 256 },
      ]) {
        await page.setViewportSize(viewport)
        await app.visit('/')
        // The demo's committees always have work for their secretary (actions to verify, papers, agendas).
        await expect(card(page).getByRole('list').first()).toBeVisible()
        expect(await sideways(page), 'Home scrolls sideways').toBe(0)
        const stops = await stopsInMain(page, 120)
        const lines = await card(page).getByRole('link').count()
        expect(lines).toBeGreaterThan(0)
        expectVisibleFocus(stops, lines)
        expect(await sideways(page), 'Home scrolls sideways once tabbed through').toBe(0)
      }
      if (locale !== 'English') {
        // The menu inside the account menu covers its own choices at 400 % zoom in Firefox.
        await page.setViewportSize({ width: 1280, height: 800 })
        await chooseLanguage(page, 'English')
      }
    })
  }
})

for (const [who, role] of [
  ['a member', 'headFinance'],
  ['the chair', 'director'],
] as const) {
  test.describe(`no committee work for ${who} of the Management Credit Committee`, () => {
    test.use({ role })

    test('Home has no Your committee work card', async ({ app, page }) => {
      const answer = page.waitForResponse((r) => r.url().endsWith('/api/v1/me/committee-work') && r.ok())
      await app.visit('/')
      expect(((await (await answer).json()) as Work).committees).toEqual([])
      await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible()
      await expect(card(page)).toHaveCount(0)
    })
  })
}
