import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type Page } from '@playwright/test'
import { keepSession, sessionsSaved, storageStateFor, type Role } from './roles'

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

/** axe on [page] as every check runs it: WCAG 2.2 AA, leaving elements left out. */
export function axeOn(page: Page): AxeBuilder {
  return new AxeBuilder({ page }).withTags(AXE_TAGS).exclude(LEAVING)
}

/**
 * Whether an axe result is inside a frame: its target starts with the frame's selector. The app makes no frame of its
 * own; the only ones are the document server's editor (ONLYOFFICE, ADR-0037), whose toolbar and panels are its markup,
 * not ours. Where the document server runs (the nightly, dev), axe found its tab lists, list items, menu buttons and
 * fields without the parts or names it wants (E10 T5): the vendor's to fix, so they are left out. The frame element
 * itself is the page's, and stays checked: the page names it by its heading (`openDocEditor`). Leaving the frame's
 * content out through axe's context did not hold on dev for the editor in edit mode, so the results are filtered.
 */
export const inEditorFrame = (node: { target: unknown[] }) => node.target.length > 1

export async function assertNoA11yViolations(page: Page): Promise<void> {
  // Let enter/exit animations settle: axe measures contrast on what is rendered, and a half-faded menu reports
  // false contrast failures (observed in CI).
  // Infinite animations (loading skeletons) never finish and are ignored. Base UI marks a popup that has just mounted
  // with data-starting-style before its transition starts: wait for that too.
  // Fonts first: a font used for the first time (Geist Mono, by the key in My security's new-authenticator dialog) loads
  // then and swaps in, and a centred dialog that changes height moves while axe reads it (E10 T1: WebKit, its muted text
  // measured against the key's background).
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForFunction(
    () =>
      document.querySelector('[data-starting-style]') === null &&
      document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
  )
  const results = await axeOn(page).analyze()
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ ...v, nodes: v.nodes.filter((n) => !inEditorFrame(n)) }))
    .filter((v) => v.nodes.length > 0)
  expect(
    serious.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    'axe serious/critical violations',
  ).toEqual([])
}

export const test = base.extend<Fixtures>({
  role: ['anonymous', { option: true }],

  // Role → this worker slot's session of that role, from a real sign-in (Phase 0 Q5; roles.ts).
  storageState: async ({ role }, use) => {
    await use(await storageStateFor(role))
  },

  // A step-up in the test moves the role's session to a new id; it is saved for the slot's next test.
  context: async ({ context, role }, use) => {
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
        await page.waitForLoadState('networkidle')
        await assertNoA11yViolations(page)
      },
      checkA11y: () => assertNoA11yViolations(page),
    })
  },
})

export { expect }
