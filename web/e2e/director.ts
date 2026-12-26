import { expect, type Browser, type Page } from '@playwright/test'
import { committeeId, MeetingApi, type Draft } from './meetings'
import { pageAs } from './roles'

/**
 * Director mode in e2e (Phase 5 E08): the person's choice is kept on the server, for every page they have open. Only the
 * spec of the switch itself (`e08-t3-frame.spec`) sets it, and puts `AUTO` back; the others use [showInDirectorMode].
 */
export async function chooseDirectorMode(page: Page, choice: 'AUTO' | 'ON' | 'OFF'): Promise<void> {
  await new MeetingApi(page).send('/me/director-mode', { choice }, { method: 'PUT' })
}

/**
 * [page] shows director mode as if the person had chosen it, without choosing it on the server. The mode only decides how
 * the web shows the app (ADR-0082). A choice on the server reached a journey of the same person running beside this one,
 * whose Home then opened in the director frame (PR #419: Demo Director, `committee-work.spec`). Call it before a visit.
 */
export async function showInDirectorMode(page: Page): Promise<void> {
  await page.route('**/api/v1/me/director-mode', (route) =>
    route.fulfill({ json: { choice: 'ON', on: true, available: true, byDefault: true } }),
  )
}

/** The places of the director frame. */
export const places = (page: Page) => page.getByRole('navigation', { name: 'Places' })

/**
 * The frame's size promise (E08 T3 acceptance, design §6): at the director scale every visible control in [scope] is at
 * least 48 px high (the touch sizes on the 18 px root are 49.5) and the reading text at least 18 px. Answers what
 * misses, so a failure names it.
 */
export async function undersized(page: Page, scope = 'body'): Promise<string[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector)
    if (!root) return [`no ${selector}`]
    const misses: string[] = []
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40)}"`
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect()
      const style = getComputedStyle(e)
      return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && !e.closest('.sr-only')
    }
    for (const e of root.querySelectorAll(
      'a[href], button, [role="button"], [role="tab"], [role="radio"], input, select',
    )) {
      if (!visible(e)) continue
      // A link inside a sentence is as tall as its line; it is text, not a control (WCAG 2.5.8's inline exception).
      if (e.tagName === 'A' && getComputedStyle(e).display === 'inline') continue
      const box = e.closest('label') ?? e
      const height = box.getBoundingClientRect().height
      if (height < 48) misses.push(`${name(e)}: ${height.toFixed(1)} px high`)
    }
    // The reading text: the page's own size, and every heading and paragraph not set as a caption (the type scale's
    // smaller steps, text-xs, text-meta and text-sm, are for second lines and notes).
    const body = parseFloat(getComputedStyle(document.body).fontSize)
    if (body < 18) misses.push(`body text ${String(body)} px`)
    for (const e of root.querySelectorAll('main h1, main h2, main h3, main p')) {
      if (!visible(e) || !e.textContent.trim()) continue
      if (/\btext-(xs|meta|sm)\b/.test(e.className)) continue
      const size = parseFloat(getComputedStyle(e).fontSize)
      if (size < 18) misses.push(`${name(e)}: text ${String(size)} px`)
    }
    return misses
  }, scope)
}

/** Whether the page scrolls sideways (WCAG 1.4.10 at 320 px). */
async function scrollsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
}

/**
 * Nothing scrolls sideways once the page is laid out. The app re-renders some parts when the width changes, so a single
 * reading right after `setViewportSize` can still see the wider layout (measured: 4 ms after the resize).
 */
export async function expectNoSidewaysScroll(page: Page, what: string): Promise<void> {
  await expect.poll(() => scrollsSideways(page), { message: `${what} scrolls sideways` }).toBe(false)
}

export async function expectDirectorFrame(page: Page): Promise<void> {
  await expect(places(page)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'director')
}

interface Meeting {
  id: string
  version: number
}

/** A local date [days] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhakaDay(days: number): string {
  return new Date(Date.now() + (6 * 60 + days * 24 * 60) * 60_000).toISOString().slice(0, 10)
}

/** Circulates a circular resolution of the Board Risk Committee with one item and its motion, as the secretary; answers its id. */
export async function circulateForBrc(browser: Browser, title: string): Promise<string> {
  const secretary = await pageAs(browser, 'secretary')
  try {
    const api = new MeetingApi(secretary)
    const brc = await committeeId(api, 'BRC')
    const created = await api.send<Meeting>(`/forums/${brc}/meetings`, {
      kind: 'CIRCULATION',
      form: 'CIRCULAR_RESOLUTION',
      title,
      deadline: `${dhakaDay(3)}T17:00:00`,
    })
    let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For resolution') ?? draft.sections[0]
    if (!section) throw new Error('no section')
    const resolution = `Risk appetite statement ${title}`
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/items`,
      { kind: 'ITEM', sectionId: section.id, title: resolution, purpose: 'DECISION', minutes: 10 },
      { version: draft.version },
    )
    const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === resolution)?.id
    if (!itemId) throw new Error('no item')
    await api.send<Draft>(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'By email' },
      { version: draft.version },
    )
    await api.send(`/meetings/${created.id}/items/${itemId}/votes`, {
      motionText: 'That the committee approves the revised risk appetite statement.',
      carriedOutcome: 'APPROVED',
    })
    const current = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/circulate`, {}, { version: current.version })
    return created.id
  } finally {
    await secretary.context().close()
  }
}
