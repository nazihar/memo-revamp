import { expect, type Page } from '@playwright/test'
import { MeetingApi } from './meetings'

/**
 * Director mode in e2e (Phase 5 E08): the person's choice is kept on the server, so a spec sets the one it starts from
 * and puts `AUTO` back when it ends, for the next spec signed in as the same person.
 */
export async function chooseDirectorMode(page: Page, choice: 'AUTO' | 'ON' | 'OFF'): Promise<void> {
  await new MeetingApi(page).send('/me/director-mode', { choice }, { method: 'PUT' })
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
export async function scrollsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
}

export async function expectDirectorFrame(page: Page): Promise<void> {
  await expect(places(page)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'director')
}
