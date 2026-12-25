import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { keepSession, sessionsSaved, storageStateFor, type Role } from './roles'
import { networkSettled, trackRequests } from './settled'

/**
 * WebKit (Playwright 1.64's build) reports CSP violations for its own internals: an inline style in the shadow tree of
 * every native `<select>`, and a style element when a modal `<dialog>` opens. The events target the document or the
 * `<select>` itself (which carries no style attribute of ours). Our code is the same in every browser, and Chromium and
 * Firefox still catch any inline style of ours; a violation on one of our elements is still reported in WebKit too.
 */
const WEBKIT_INTERNAL = [
  /^Content-Security-Policy violation: style-src-(attr|elem) inline \(browser internal\)$/,
  /^Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive/,
]

/** WCAG 2.2 AA tag set used for every page visit (TESTING_STRATEGY §4). */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

export interface App {
  /** Navigates, waits for the app to settle and fails on serious/critical axe violations. */
  visit: (path: string) => Promise<void>
  /** Runs axe on the current state (e.g. after opening a menu). */
  checkA11y: () => Promise<void>
}

interface Fixtures {
  role: Role
  app: App
  /** CSP violations reported by the browser during the test; asserted empty automatically. */
  cspViolations: string[]
}

/**
 * What Base UI marks as leaving: every popup of the kit (dialog, drawer, popover, select, combobox, menu, tooltip,
 * toast) carries `data-ending-style` from the moment it starts to close until it is gone. A leaving element is not
 * part of the state being checked, and axe reads it half-faded: the toast at `meeting-agenda.spec.ts:152` ("Paper
 * accepted.") was read as #bbbbbb on white in #377's shard 3, its trace showing `data-ending-style` on it. A popup
 * that stays never carries it, so it is checked (`smoke/app-sweep.spec.ts`, "a settled toast is checked").
 */
export const LEAVING = '[data-ending-style]'

/**
 * Base UI's focus guards: empty, aria-hidden spans with tabindex 0 beside an open popup's trigger and around the popup,
 * which pass focus on as they get it (they close the popup or move into it), so focus never rests on one. axe accepts an
 * aria-hidden tabbable element only when it sees a DOM `onfocus` property (React's handlers are not one) or a modal open,
 * and it finds the modal by sampling five points of the viewport for a large fixed element: an open menu's backdrop has
 * a hole cut around its trigger, and when the page is scrolled so that the trigger sits on a sample point, axe sees no
 * modal and reports the guards as aria-hidden-focus (list-kit, PR #404: the sort trigger at (1120, 90) of 1280 × 720,
 * the top-right sample point, in two runs). Left out of every check; they hold no content.
 */
export const FOCUS_GUARDS = '[data-base-ui-focus-guard]'

/**
 * The icon-only buttons' own tooltip (`ui/icon-tips.tsx`): it comes 400 ms after the focus or the pointer lands, so it
 * could fade in between the settling below and axe reading the page (nightly 51671987646: the calendar's focused day).
 * It is aria-hidden and repeats the button's name; the same tooltip, settled, is checked in the gallery's Primitives.
 */
export const ICON_TIP = '[data-icon-tip-popup]'

/** What axe leaves out besides leaving elements: a selector, or a frame's selector followed by one inside it. */
export type LeaveOut = Parameters<AxeBuilder['exclude']>[0]

/**
 * What is inside a third-party frame (the document server's editor, E10 T1): its own markup, which we cannot change. The
 * frame element itself stays checked (it is ours: its title, `frame-title`). Its `body`, not `html`: axe 4.13 does not
 * leave out a frame's root element (checked in `smoke/axe-frames.spec.ts`).
 */
export const insideFrame = (frame: string): LeaveOut => ({ fromFrames: [frame, 'body'] })

/**
 * The axe that `@axe-core/playwright` brings (axe-core 4.13), with one fix from axe-core 4.14 (#5422, "handle exponents
 * in color strings"). Firefox writes a colour mixed in oklab with float noise as an exponent: `bg-muted/50` is
 * `oklab(0.970151 2.98023e-8 0 / 0.5)`. axe 4.13 cannot read that, and when it meets it behind some text it skips the
 * colour contrast rule for the whole page, reporting nothing (E10 T1: nightly 47683403376, `/patterns`, where the sweep's
 * "a settled toast is checked" found no text checked at all). The numbers are written out in full before axe reads them,
 * so contrast is checked in Firefox as in the other browsers (`smoke/axe-colours.spec.ts`). Take this out when
 * `@axe-core/playwright` moves to axe-core 4.14, which reads them itself.
 */
function readExponents(): void {
  type Parse = (this: unknown, colour: string) => unknown
  const color = (
    window as unknown as { axe?: { commons: { color: { Color: { prototype: { parseString: Parse } } } } } }
  ).axe?.commons.color.Color
  if (!color) return
  const parse = color.prototype.parseString
  color.prototype.parseString = function (colour) {
    return parse.call(
      this,
      colour.replace(/[-+]?(?:\d+\.?\d*|\.\d+)e[-+]?\d+/gi, (n) => Number(n).toFixed(12)),
    )
  }
}
const AXE_SOURCE = `${readFileSync(
  createRequire(createRequire(import.meta.url).resolve('@axe-core/playwright')).resolve('axe-core/axe.min.js'),
  'utf8',
)}
;(${readExponents.toString()})();`

/** axe on [page] as every check runs it: WCAG 2.2 AA, leaving elements and focus guards left out, and [leaveOut]. */
export function axeOn(page: Page, leaveOut: LeaveOut[] = []): AxeBuilder {
  const builder = new AxeBuilder({ page, axeSource: AXE_SOURCE })
    .withTags(AXE_TAGS)
    .exclude(LEAVING)
    .exclude(FOCUS_GUARDS)
    .exclude(ICON_TIP)
  for (const selector of leaveOut) builder.exclude(selector)
  return builder
}

export async function assertNoA11yViolations(page: Page, leaveOut: LeaveOut[] = []): Promise<void> {
  // Let enter/exit animations settle: axe measures contrast on what is rendered, and a half-faded menu reports
  // false contrast failures (observed in CI).
  // Infinite animations (loading skeletons) never finish and are ignored. Base UI marks a popup that has just mounted
  // with data-starting-style before its transition starts: wait for that too.
  // Fonts first: a font used for the first time (Geist Mono, by the key in My security's new-authenticator dialog) loads
  // then and swaps in, and a centred dialog that changes height moves while axe reads it (E10 T1: WebKit, its muted text
  // measured against the key's background).
  // Content marked aria-busy is being replaced: a list kept from the last search while the next loads is dimmed
  // (`opacity-60`), and axe read its muted text as too faint (#380, committee-cycle's export over the register, the
  // previous search's 50 rows still on screen). Every aria-busy in the app ends when its request answers.
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  // Popups at full strength, three frames in a row: WebKit can start a fade some frames after the mark has gone, and a
  // dialog caught in between was read half faded (nightly 51653301133).
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const calm = () =>
          document.querySelector('[data-starting-style]') === null &&
          document.querySelector('[aria-busy="true"]') === null &&
          document
            .getAnimations()
            .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity) &&
          Array.from(
            document.querySelectorAll(
              '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="tooltip-content"]',
            ),
          )
            .filter((popup) => !popup.closest('[data-ending-style]'))
            .every((popup) => getComputedStyle(popup).opacity === '1')
        const started = performance.now()
        let frames = 0
        const look = () => {
          frames = calm() ? frames + 1 : 0
          if (frames === 3) resolve()
          else if (performance.now() - started > 30_000) reject(new Error('the page did not settle within 30 s'))
          else requestAnimationFrame(look)
        }
        look()
      }),
  )
  const results = await axeOn(page, leaveOut).analyze()
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    serious.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    'axe serious/critical violations',
  ).toEqual([])
}

export const test = base.extend<Fixtures>({
  role: ['anonymous', { option: true }],

  // Role → this worker slot's session of that role, from a real sign-in (Phase 0 Q5; roles.ts). Its own time limit:
  // a second sign-in of one person waits for the server's next 30-second step (auth.ts, `withOrderedTotp`), which with
  // the lock can take longer than a short test's 30 s (E11 T9, against dev).
  storageState: [
    async ({ role }, use) => {
      await use(await storageStateFor(role))
    },
    { scope: 'test', timeout: 120_000 },
  ],

  // A step-up in the test moves the role's session to a new id; it is saved for the slot's next test. Each page's
  // requests are counted from its start, so a visit can wait for them without the live stream (settled.ts).
  context: async ({ context, role }, use) => {
    context.on('page', trackRequests)
    if (role !== 'anonymous') keepSession(context, role)
    await use(context)
    await sessionsSaved()
  },

  cspViolations: [
    async ({ page, browserName }, use) => {
      const violations: string[] = []
      page.on('console', (msg) => {
        const text = msg.text()
        if (!/Content[- ]Security[- ]Policy/i.test(text)) return
        if (browserName === 'webkit' && WEBKIT_INTERNAL.some((pattern) => pattern.test(text))) return
        violations.push(text)
      })
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          // WebKit reports styles of a native <select>'s own shadow tree on the document or on the <select> itself.
          const internal =
            e.target === document || (e.target instanceof HTMLSelectElement && !e.target.hasAttribute('style'))
          const element = e.target instanceof Element ? ` (${e.target.outerHTML.slice(0, 80)})` : ''
          const where = internal ? ' (browser internal)' : element
          console.error(`Content-Security-Policy violation: ${e.violatedDirective} ${e.blockedURI}${where}`)
        })
      })
      await use(violations)
      expect(violations, 'CSP violations').toEqual([])
    },
    { auto: true },
  ],

  app: async ({ page }, use) => {
    await use({
      visit: async (path) => {
        await page.goto(path)
        await networkSettled(page)
        await assertNoA11yViolations(page)
      },
      checkA11y: () => assertNoA11yViolations(page),
    })
  },
})

export { expect }
