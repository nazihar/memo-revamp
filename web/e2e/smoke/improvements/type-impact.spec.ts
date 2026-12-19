import type { Browser, Locator, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../../auth'
import { assertNoA11yViolations, expect, test, type App } from '../../fixtures'
import { expectVisibleFocus, sideways, stopsInMain } from '../../focus'
import { MeetingApi } from '../../meetings'
import { chooseLanguage } from '../../preferences'
import { pageAs } from '../../roles'

/**
 * E11 T8, who a committee type's draft affects (`design.md §5`, IMPROVEMENTS 33 and 56, NOTES 15). The administrator
 * drafts a raised quorum for the Management committee type, which the Management Credit Committee uses: the version
 * panel says the impact with its warning, and See the impact opens Who this affects on the Changes tab. The second
 * administrator sees the same impact before deciding: they send the raised quorum back, and approve, with a step-up,
 * the draft put back to the published quorum, so no later meeting of the demo's committees loses its quorum. The list
 * has a Committees column, and the type's page says Used by. Checked with axe and the CSP fixture at 1440 and 390 px in
 * English and Arabic, by keyboard and at 400 % zoom.
 */

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

/** The Management committee type of the demo (`DemoForums.MANAGEMENT`): MCC, ALCO and ExCo use it. */
const MANAGEMENT = 'MC'
/** A quorum no demo committee can meet: none has twenty voting members. */
const RAISED = 20

interface TypeRow {
  id: string
  code: string
  name: string
  committees: number
  publishedVersion?: number | null
  openVersion?: number | null
  openState?: string
}

interface Impact {
  committees: { committee: { code: string; name: string }; quorate: boolean }[]
  restricted: number
  warnings: number
}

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

/** The version panel's impact line in English, from the answer the page was given. */
function impactLine(impact: Impact): string {
  const n = impact.committees.length + impact.restricted
  const reach = `Impact: ${String(n)} ${n === 1 ? 'committee from its next meeting' : 'committees from their next meeting'}`
  const w = impact.warnings
  return w > 0 ? `${reach} · ${String(w)} ${w === 1 ? 'warning' : 'warnings'}` : reach
}

/** The next answer of the impact read on [page]. */
const nextImpact = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith('/impact') && r.ok())

/** Who this affects, in either language. */
const whoThisAffects = (page: Page, arabic = false): Locator =>
  page.getByRole('region', { name: arabic ? 'من يتأثر بهذا' : 'Who this affects' })

/** The Management Credit Committee's row (a table on desktop, a card on phones) in Who this affects. */
const mccLine = (section: Locator): Locator =>
  section.locator('tr, li').filter({ hasText: 'Management Credit Committee' })

/**
 * The type's version open for change, as a draft of the administrator's: a draft left by an earlier run is reused, one
 * left in review is sent back by the second administrator, and otherwise New draft starts one. Answers its number.
 */
async function draftOf(page: Page, browser: Browser, type: TypeRow): Promise<number> {
  const typeUrl = `/admin/committee-types/${type.id}`
  if (type.openVersion != null && type.openState === 'IN_REVIEW') {
    const reviewer = await pageAs(browser, 'reviewer')
    await new MeetingApi(reviewer).send(
      `/admin/forum-types/${type.id}/versions/${String(type.openVersion)}/send-back`,
      {
        remark: 'Left in review by an earlier run.',
      },
    )
    await reviewer.context().close()
  }
  if (type.openVersion != null) {
    await page.goto(`${typeUrl}?version=${String(type.openVersion)}`)
    await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/ · Draft$/)
    return type.openVersion
  }
  await page.goto(`${typeUrl}?version=${String(type.publishedVersion)}`)
  await page.getByRole('button', { name: 'New draft' }).click()
  await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/ · Draft$/)
  // The address names the new draft once the page has moved to it.
  const shown = () => Number(new URL(page.url()).searchParams.get('version'))
  await expect.poll(shown).not.toBe(type.publishedVersion)
  return shown()
}

/** Sets the draft's "Never fewer than" to [minimum] and saves it; answers the impact read after the save. */
async function saveMinimum(page: Page, minimum: number): Promise<Impact> {
  await page.getByRole('tab', { name: 'Quorum', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Never fewer than' }).fill(String(minimum))
  const impact = nextImpact(page)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
  return (await (await impact).json()) as Impact
}

test.describe('who a committee type’s draft affects (E11 T8)', () => {
  test.use({ role: 'tenantAdmin' })

  test('a raised quorum warns in the version panel and on Changes; the reviewer sees the same impact, sends it back, and approves the draft put right', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(360_000)
    const api = new MeetingApi(page)
    const type = (await api.get<TypeRow[]>('/admin/forum-types')).find((t) => t.code === MANAGEMENT)
    expect(type, 'the Management committee type').toBeDefined()
    const mc = type!
    const used = await api.get<{ committees: { code: string }[]; restricted: number }>(
      `/admin/forum-types/${mc.id}/committees`,
    )
    expect(used.committees.map((c) => c.code)).toContain('MCC')

    // The list's Committees column counts every committee of the type.
    await app.visit('/admin/committee-types')
    await everyLook(page, app, async (arabic) => {
      // Inside a row or card, so not under main: a locator given to `has` is matched inside each row.
      const link = page.getByRole('link', { name: mc.name, exact: true })
      await expect(page.getByRole('main').getByRole('link', { name: mc.name, exact: true })).toBeVisible()
      const width = page.viewportSize()?.width ?? 0
      if (width >= 640) {
        // The list turns from cards into a table some frames after the window widens (and the link is in both): wait
        // for the column itself, in this language, before reading the headers.
        const heading = arabic ? 'لجان' : 'Committees'
        await expect(page.getByRole('columnheader', { name: heading, exact: true })).toBeVisible()
        const headers = await page.getByRole('columnheader').allTextContents()
        const at = headers.indexOf(heading)
        expect(at, 'the Committees column').toBeGreaterThan(0)
        const cell = page
          .getByRole('row')
          .filter({ has: link })
          .getByRole('cell')
          .nth(at - 1)
        if (!arabic) await expect(cell).toHaveText(String(mc.committees))
        else await expect(cell).not.toBeEmpty()
      } else if (!arabic) {
        await expect(page.getByRole('listitem').filter({ has: link })).toContainText(
          `${String(mc.committees)} committees`,
        )
      }
    })

    // A published version says which committees use it.
    await app.visit(`/admin/committee-types/${mc.id}?version=${String(mc.publishedVersion)}`)
    await expect(page.getByText(/^Used by \d+ committees: .*Management Credit Committee/)).toBeVisible()

    // The administrator raises the quorum on a draft: the version panel warns.
    const number = await draftOf(page, browser, mc)
    const draftUrl = `/admin/committee-types/${mc.id}?version=${String(number)}`
    const published = await api.get<{ quorum: { minimum: number } }>(
      `/admin/forum-types/${mc.id}/versions/${String(mc.publishedVersion)}`,
    )
    const raised = await saveMinimum(page, RAISED)
    expect(raised.warnings).toBeGreaterThan(0)
    expect(raised.committees.find((c) => c.committee.code === 'MCC')?.quorate).toBe(false)
    await expect(page.locator('[data-impact-line]')).toContainText(impactLine(raised))
    await expect(page.getByText(/^Used by \d+ committees: .*Management Credit Committee/)).toBeVisible()

    await app.visit(draftUrl)
    await everyLook(page, app, async (arabic) => {
      // See the impact opens Changes with Who this affects, and the focus is on its heading.
      await page.getByRole('button', { name: arabic ? 'عرض الأثر' : 'See the impact' }).click()
      await expect(page.getByRole('tab', { name: arabic ? /^التغييرات/ : /^Changes/ })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      const section = whoThisAffects(page, arabic)
      await expect(section.getByRole('heading', { level: 3 })).toBeFocused()
      await expect(section.getByRole('note')).toBeVisible()
      await expect(mccLine(section)).toContainText(
        arabic ? 'لا يتحقق حتى بحضور جميع الأعضاء المصوّتين' : 'Cannot be met, even with every voting member present',
      )
      await expect(mccLine(section)).toContainText(
        arabic ? /يبقى على القواعد الحالية|لا اجتماع مجدول/ : /Keeps the current rules|None scheduled/,
      )
    })

    // By keyboard and at 400 % zoom, in English and Arabic: every stop named, outlined and uncovered, nothing sideways;
    // See the impact works from the keyboard.
    for (const arabic of [false, true]) {
      if (arabic) await chooseLanguage(page, 'العربية')
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 320, height: 256 },
      ]) {
        await page.setViewportSize(viewport)
        await app.visit(draftUrl)
        await expect(page.locator('[data-impact-line]')).toBeVisible()
        expect(await sideways(page), 'the type page scrolls sideways').toBe(0)
        const stops = await stopsInMain(page, 40)
        expectVisibleFocus(stops)
        const see = page.getByRole('button', { name: arabic ? 'عرض الأثر' : 'See the impact' })
        await see.focus()
        await page.keyboard.press('Enter')
        await expect(whoThisAffects(page, arabic).getByRole('heading', { level: 3 })).toBeFocused()
        expect(await sideways(page), 'Who this affects scrolls sideways').toBe(0)
        const more = await stopsInMain(page, 80)
        expectVisibleFocus(more)
      }
      if (arabic) await chooseLanguage(page, 'English')
    }
    await page.setViewportSize(WIDTHS[0])

    await app.visit(draftUrl)
    await page.getByRole('button', { name: 'Submit for review' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.getByText('Submitted for review.')).toBeVisible()

    // The second administrator opens the version in review on Changes, with the same impact first.
    const reviewer = await pageAs(browser, 'reviewer')
    const theirs = nextImpact(reviewer)
    await reviewer.goto(draftUrl)
    const seen = (await (await theirs).json()) as Impact
    const sameAs = (i: Impact) => ({
      warnings: i.warnings,
      restricted: i.restricted,
      committees: i.committees.map((c) => [c.committee.code, c.quorate]),
    })
    expect(sameAs(seen)).toEqual(sameAs(raised))
    await expect(reviewer.getByRole('tab', { name: /^Changes/ })).toHaveAttribute('aria-selected', 'true')
    await expect(reviewer.locator('[data-impact-line]')).toContainText(impactLine(seen))
    const section = whoThisAffects(reviewer)
    await expect(mccLine(section)).toContainText('Cannot be met, even with every voting member present')
    for (const size of WIDTHS) {
      await reviewer.setViewportSize(size)
      await expect(section.getByRole('note')).toBeVisible()
      await assertNoA11yViolations(reviewer)
    }
    await reviewer.setViewportSize(WIDTHS[0])
    await reviewer.getByRole('button', { name: 'Send back' }).click()
    const back = reviewer.getByRole('dialog', { name: `Send version ${String(number)} back?` })
    await back
      .getByRole('textbox', { name: /Remark/ })
      .fill('No committee could meet a quorum of 20. Keep the published one.')
    await back.getByRole('button', { name: 'Send back' }).click()
    await expect(back).toBeHidden()

    // The administrator puts the quorum back and submits again; the reviewer approves it with a step-up.
    await page.goto(draftUrl)
    const restored = await saveMinimum(page, published.quorum.minimum)
    expect(restored.committees.find((c) => c.committee.code === 'MCC')?.quorate).toBe(true)
    await page.getByRole('button', { name: 'Submit for review' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.getByText('Submitted for review.')).toBeVisible()

    const again = nextImpact(reviewer)
    await reviewer.goto(draftUrl)
    const now = (await (await again).json()) as Impact
    await expect(reviewer.locator('[data-impact-line]')).toContainText(impactLine(now))
    await expect(mccLine(whoThisAffects(reviewer))).toContainText('Can be met with every voting member present')
    await reviewer.getByRole('button', { name: 'Approve and publish' }).click()
    await reviewer
      .getByRole('dialog', { name: `Publish version ${String(number)}?` })
      .getByRole('button', { name: 'Approve and publish' })
      .click()
    const publishedNow = reviewer.getByRole('combobox', { name: 'Version' }).filter({ hasText: /Published/ })
    await confirmIfAsked(reviewer, demoSecret('MEMO_DEMO_TOTP_SECRET'), publishedNow)
    await expect(publishedNow).toHaveText(`Version ${String(number)} · Published`)
    // Published: no impact any more, the committees named from Used by.
    await expect(reviewer.locator('[data-impact-line]')).toHaveCount(0)
    await expect(reviewer.getByText(/^Used by \d+ committees: .*Management Credit Committee/)).toBeVisible()
    await reviewer.context().close()
  })
})
