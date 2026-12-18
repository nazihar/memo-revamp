import type { Browser, Page } from '@playwright/test'
import { as, bigPdf, heldMeetingOfMcc, isPhone } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { expectVisibleFocus, focused, lookOf, LOOKS, sideways, type Stop, stopsInMain } from '../../focus'
import { committeeId, dayFromNow, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

/**
 * E09 T13, the close: every committee page at 390, 800, 1280 and 1440 px in light, dark, Arabic and dark Arabic, each
 * visit under axe and the CSP fixture (`app.visit`) with no sideways scroll (WCAG 1.4.10); then the keyboard order
 * through the pages and the document viewer in English and Arabic, and 400 % zoom (1280 px at 400 % is 320 × 256 CSS
 * px) on the same pages: each focused control named, outlined and not covered (WCAG 2.4.7, 2.4.11). The addresses are
 * the demo's own, found through the API (the Management Credit Committee, its held "Monthly credit review", the Board
 * Risk Committee's "Quarterly risk review" and its actions).
 */
interface Look {
  name: string
  theme: string
  locale: string
}
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html'), where).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html'), where).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 }).first(), where).toBeVisible({ timeout: 20_000 })
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

type Group = 'meetings' | 'registers' | 'admin' | 'member'

/** The pages of [group] for the role that sees them (see `T13_ROLES`), found through the API as that role. */
async function addressesOf(page: Page, group: Group): Promise<string[]> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  switch (group) {
    case 'meetings': {
      const held = await heldMeetingOfMcc(api)
      const brc = await committeeId(api, 'BRC')
      const brcMeetings = await api.get<{ items: { id: string; title?: string | null }[] }>(`/forums/${brc}/meetings`)
      const review = brcMeetings.items.find((m) => m.title === 'Quarterly risk review')
      const upcoming = await api.get<{ items: { id: string }[] }>(
        `/forums/${mcc}/meetings?status=DRAFT&status=SCHEDULED`,
      )
      const papers = await api.get<{ id: string }[]>(`/forums/${mcc}/submissions`)
      return [
        '/committees',
        `/committees/${mcc}`,
        ...(papers[0] ? [`/committees/${mcc}/submissions/${papers[0].id}`] : []),
        '/me/meetings',
        `/meetings/${held}`,
        `/meetings/${held}/minutes`,
        ...(upcoming.items[0] ? [`/meetings/${upcoming.items[0].id}/agenda`] : []),
        ...(review ? [`/meetings/${review.id}/action-report`] : []),
      ]
    }
    case 'registers': {
      const brc = await committeeId(api, 'BRC')
      const resolutions = await api.get<{ entries: { id: string }[] }>(`/forums/${mcc}/resolutions`)
      const actions = await api.get<{ items: { id: string }[] }>(`/forums/${brc}/actions`)
      const members = await api.get<{ person?: { id: string } | null; role: string }[]>(`/forums/${mcc}/members`)
      const member = members.find((m) => m.role === 'MEMBER' && m.person)?.person
      return [
        '/decisions',
        ...(resolutions.entries[0] ? [`/resolutions/${resolutions.entries[0].id}`] : []),
        ...(actions.items[0] ? [`/actions/${actions.items[0].id}`] : []),
        '/analytics/committees',
        `/analytics/committees/${mcc}`,
        `/analytics/committees/${mcc}?tab=decisions`,
        `/analytics/committees/${mcc}?tab=meetings`,
        ...(member ? [`/analytics/committees/${mcc}/attendance/${member.id}`] : []),
      ]
    }
    case 'admin': {
      const types = await api.get<{ id: string; code: string }[]>('/admin/forum-types')
      return ['/admin/committee-types', ...(types[0] ? [`/admin/committee-types/${types[0].id}`] : []), '/declarations']
    }
    case 'member': {
      const held = await heldMeetingOfMcc(api)
      return ['/committees', '/me/meetings', `/meetings/${held}`, `/meetings/${held}/minutes`]
    }
  }
}

const T13_ROLES = {
  meetings: as.secretary,
  registers: as.secretary,
  admin: as.admin,
  member: as.member,
} as const satisfies Record<Group, string>

function everyCommitteePage(width: number, look: Look) {
  test.describe(`${String(width)} px, ${look.name}`, () => {
    for (const group of Object.keys(T13_ROLES) as Group[]) {
      test.describe(group, () => {
        test.use({ role: T13_ROLES[group] })

        test(`the ${group} pages`, async ({ app, page }) => {
          test.setTimeout(240_000)
          await page.setViewportSize({ width, height: isPhone(width) ? 844 : 900 })
          await lookOf(page, look.theme, look.locale)
          for (const address of await addressesOf(page, group)) {
            await app.visit(address)
            await expectLook(page, look, address)
          }
        })
      })
    }
  })
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in light
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1 (each combination takes two to
// three minutes, too long for the PR shards), as E07 T12's administration pages.
test.describe('every committee page, three combinations (T13)', () => {
  const [LIGHT] = LOOKS
  everyCommitteePage(390, LIGHT)
  everyCommitteePage(800, DARK_ARABIC)
  everyCommitteePage(1440, LIGHT)
})

test.describe('every committee page at every width in every look (T13, E2E_FULL_MATRIX=1)', () => {
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [...LOOKS, DARK_ARABIC]) everyCommitteePage(width, look)
  }
})

/** The stops of an open dialog, from its first control: Tab until the focus comes round again, up to [max]. */
async function stopsInDialog(page: Page, max = 12): Promise<Stop[]> {
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    // The modal's focus guards (empty spans at its edges) pass the focus on as they get it: wait for that.
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-base-ui-focus-guard') ?? false))
      .toBe(false)
    const stop = await focused(page)
    if (!stop || stops.some((s) => s.name === stop.name && s.role === stop.role)) break
    stops.push(stop)
  }
  return stops
}

/** A Board Risk Committee meeting four weeks ahead, scheduled with its agenda published and a three-page paper. */
async function meetingWithPaper(browser: Browser, title: string): Promise<string> {
  const secretary = await pageAs(browser, as.secretary)
  const api = new MeetingApi(secretary)
  const brc = await committeeId(api, 'BRC')
  const day = dayFromNow(28)
  const meeting = await api.send<{ id: string }>(`/forums/${brc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: `${day}T10:00:00`,
    endsAt: `${day}T12:00:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Board Room, Level 12',
  })
  let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections.find((s) => s.title === 'For decision')
  if (!section) throw new Error('no For decision section')
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Capital plan', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Capital plan')
  if (!item) throw new Error('no item')
  const file = await api.upload(meeting.id, 'capital-plan.pdf', bigPdf(3, 100))
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
    { fileId: file },
    { version: draft.version },
  )
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  await api.send(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
  await secretary.context().close()
  return meeting.id
}

/** The pages the keyboard and 400 % passes cover: a list, a page with tabs, a register, analytics, a type's editor. */
const KEYBOARD_GROUPS: Group[] = ['meetings', 'registers', 'admin']

const viewerWords = {
  en: { pages: 'Pages', back: 'Back to the agenda' },
  ar: { pages: 'الصفحات', back: 'العودة إلى جدول الأعمال' },
} as const

test.describe('the committee pages by keyboard and at 400 % zoom (T13)', () => {
  for (const locale of ['en', 'ar'] as const) {
    for (const zoom of [false, true]) {
      const viewport = zoom ? { width: 320, height: 256 } : { width: 1280, height: 800 }
      const how = zoom ? 'at 400 % zoom' : 'by keyboard'
      for (const group of KEYBOARD_GROUPS) {
        test.describe(`${group} ${how} (${locale})`, () => {
          test.use({ role: T13_ROLES[group], viewport })

          test(`each stop named, outlined and uncovered${zoom ? '; nothing scrolls sideways' : ''}`, async ({
            app,
            page,
          }) => {
            test.setTimeout(300_000)
            await lookOf(page, 'light', locale)
            for (const address of await addressesOf(page, group)) {
              await app.visit(address)
              if (zoom) expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
              expectVisibleFocus(await stopsInMain(page, 80), 1)
              if (zoom) expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
            }
          })
        })
      }

      test.describe(`the document viewer ${how} (${locale})`, () => {
        test.use({ role: as.chair, viewport })

        test('Back, the zoom and the pages: each stop outlined and in view; the pages fit the width', async ({
          app,
          page,
          browser,
        }) => {
          test.setTimeout(180_000)
          const id = await meetingWithPaper(browser, `E2E viewer T13 ${locale} ${String(zoom)} ${String(Date.now())}`)
          await lookOf(page, 'light', locale)
          await app.visit(`/meetings/${id}`)
          const open = page.getByRole('button', { name: /^capital-plan\.pdf/ })
          await open.focus()
          await open.press('Enter')
          const viewer = page.getByRole('dialog', { name: 'capital-plan.pdf' })
          await expect(viewer.locator('canvas').first()).toBeVisible({ timeout: 30_000 })
          await assertNoA11yViolations(page)
          const words = viewerWords[locale]
          const pages = viewer.getByRole('region', { name: words.pages })
          await expect(pages).toBeFocused()
          expectVisibleFocus(await stopsInDialog(page), 2)
          expect(await sideways(page), 'the viewer scrolls sideways').toBe(0)
          expect(await pages.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
          await expect(viewer.getByRole('button', { name: words.back })).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(viewer).toBeHidden()
          await expect(open).toBeFocused()
        })
      })
    }
  }
})
