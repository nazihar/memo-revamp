import { expect, type Page } from '@playwright/test'

/**
 * The keyboard and reflow pass of the redesign's closes (E05 T20, E04 T14): the looks each page is checked in, the
 * sideways scroll (WCAG 1.4.10), and the focus stops through a page's own content with their outlines (WCAG 2.4.7) and
 * nothing covering them (WCAG 2.4.11). 400 % zoom of a 1280 px window is a 320 × 256 CSS px viewport.
 */
export const LOOKS = [
  { name: 'light', theme: 'light', locale: 'en' },
  { name: 'dark', theme: 'dark', locale: 'en' },
  { name: 'Arabic', theme: 'light', locale: 'ar' },
] as const

/** Opens the app in [theme] and [locale] (the preferences' keys), before the first visit. */
export async function lookOf(page: Page, theme: string, locale: string) {
  await page.addInitScript(
    (look) => {
      localStorage.setItem('memo.theme', look.theme)
      localStorage.setItem('memo.locale', look.locale)
    },
    { theme, locale },
  )
}

/**
 * The width the page is laid out in: the window's, less a scrollbar that takes room. Chromium runs here without one;
 * WebKit keeps the 10 px bar, also under a dialog, so what fills the screen ends there.
 */
export const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.clientWidth)

/** How far the page scrolls sideways (it must not, at any width: WCAG 1.4.10). */
export const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/**
 * The focused element: its name and role, where it sits, whether its focus outline shows, whether any of it is on
 * screen, and what covers the middle of its visible part, if anything (the sticky top bar, the phone's decision bar).
 */
export const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || el === document.body) return null
    // A field whose box also holds chips (the people to invite) shows its outline round the whole box.
    const chipsBox = el instanceof HTMLInputElement ? el.closest('[data-slot="chips-box"]') : null
    const style = getComputedStyle(chipsBox ?? el)
    const box = el.getBoundingClientRect()
    const top = Math.max(box.top, 0)
    const bottom = Math.min(box.bottom, window.innerHeight)
    const left = Math.max(box.left, 0)
    const right = Math.min(box.right, window.innerWidth)
    const onScreen = bottom > top && right > left
    // A link inside a sentence can be in pieces: wrapped, or split by the bidirectional order (an English unit name
    // ending in digits inside an Arabic sentence, on dev's data, E10 T5). Its box then spans its neighbours, and the
    // box's middle can fall on the next link. The middle of its largest piece on screen is what is checked.
    const piece = Array.from(el.getClientRects())
      .map((r) => ({
        top: Math.max(r.top, 0),
        bottom: Math.min(r.bottom, window.innerHeight),
        left: Math.max(r.left, 0),
        right: Math.min(r.right, window.innerWidth),
      }))
      .filter((r) => r.bottom > r.top && r.right > r.left)
      .reduce<{ top: number; bottom: number; left: number; right: number } | undefined>(
        (largest, r) =>
          !largest ||
          (r.right - r.left) * (r.bottom - r.top) > (largest.right - largest.left) * (largest.bottom - largest.top)
            ? r
            : largest,
        undefined,
      ) ?? { top, bottom, left, right }
    const over = onScreen
      ? document.elementFromPoint((piece.left + piece.right) / 2, (piece.top + piece.bottom) / 2)
      : null
    // The accessible name, roughly: aria-label, aria-labelledby, a field's <label>, then the text.
    const labelledBy = (el.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim()
    // A Select's trigger is a button labelled by its field's <label for> (redesign E07 T12).
    const label =
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLButtonElement
        ? Array.from(el.labels ?? [], (l) => l.textContent)
            .join(' ')
            .trim()
        : ''
    return {
      name: (el.getAttribute('aria-label') ?? (labelledBy || label || el.textContent)).trim(),
      role: el.getAttribute('role') ?? el.tagName.toLowerCase(),
      where: el.closest('aside') ? 'aside' : el.closest('main') ? 'main' : 'frame',
      // A link that stretches over its whole row draws the outline there, on its ::after (item 37).
      outline: [style, getComputedStyle(el, '::after')].some(
        (s) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
      ),
      onScreen,
      coveredBy: over && !el.contains(over) && !over.contains(el) ? over.tagName.toLowerCase() : '',
    }
  })

export type Stop = NonNullable<Awaited<ReturnType<typeof focused>>>

/**
 * Waits until the focused element stays put for three frames (at most half a second): WebKit scrolls a newly focused
 * element into view after the key press has returned, so read at once it can still be below the window.
 */
export const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const started = performance.now()
        let last = Number.NaN
        let still = 0
        const check = () => {
          const top = document.activeElement?.getBoundingClientRect().top ?? 0
          still = top === last ? still + 1 : 0
          last = top
          if (still >= 3 || performance.now() - started > 500) resolve()
          else requestAnimationFrame(check)
        }
        requestAnimationFrame(check)
      }),
  )

/**
 * Tab from the skip link through the page's own content (main), up to [max] stops, or until the focus reaches [until]
 * (a third-party frame whose stops are not ours: the document server's editor, E10 T1).
 */
export async function stopsInMain(page: Page, max = 60, until?: string): Promise<Stop[]> {
  await page.locator('a[href="#main"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    await settled(page)
    const inUntil = async () =>
      !!until && (await page.evaluate((selector) => document.activeElement?.matches(selector) ?? false, until))
    if (await inUntil()) break
    const stop = await focused(page)
    // Asked again: the document server's editor takes the focus into its frame when it has loaded, which can fall
    // between the two reads (E10 T5, the memo's document in Arabic).
    if (!stop || stop.where === 'frame' || (await inUntil())) break
    stops.push(stop)
  }
  return stops
}

/**
 * Each stop is named, shows its outline, is on screen and is not covered. At least [min] stops: an empty list (the
 * Inbox's Watching with nothing watched) leaves only New memo, the tab and the panel.
 */
export function expectVisibleFocus(stops: Stop[], min = 4) {
  expect(stops.length).toBeGreaterThanOrEqual(min)
  for (const stop of stops) {
    expect(stop.name, `a ${stop.role} without a name`).not.toBe('')
    expect(stop.outline, `focus outline on ${stop.name}`).toBe(true)
    expect(stop.onScreen, `${stop.name} on screen`).toBe(true)
    expect(stop.coveredBy, `${stop.name} not covered`).toBe('')
  }
}

/**
 * Every stop of the page from its start, until the focus leaves the page or comes back round, up to [max] (redesign
 * E10 T2): for the frames without a skip link, the sign-in frame and the console's sign-in pages, whose first stops are
 * the frame's own language and theme menus.
 */
export async function stopsFromTop(page: Page, max = 60): Promise<Stop[]> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo(0, 0)
  })
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    await settled(page)
    const round = await page.evaluate(() => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body) return true
      if (el.dataset.e2eStop) return true
      el.dataset.e2eStop = '1'
      return false
    })
    if (round) break
    const stop = await focused(page)
    if (!stop) break
    stops.push(stop)
  }
  return stops
}
