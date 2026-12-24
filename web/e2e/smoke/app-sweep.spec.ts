import type { Browser, Page } from '@playwright/test'
import { consoleGet, operatorPage, visitorPage, watchCsp } from '../console'
import { assertNoA11yViolations, axeOn, expect, insideFrame, LEAVING, test } from '../fixtures'
import { expectVisibleFocus, lookOf, sideways, stopsFromTop, stopsInMain } from '../focus'
import { addressOf, PAGES, type Api, type PageRoute, type Who } from '../routes'
import { storageStateFor, type Role } from '../roles'
import type { MinutesResponse } from '../../src/api/generated/types.gen'
import { networkSettled, newTrackedPage } from '../settled'

/**
 * The app sweep (redesign E10 T2, exit criterion 3): every page route of `e2e/routes.ts`, opened as the person it is
 * for, at 390 px in light English and at 1440 px in dark Arabic. Each visit runs axe (serious and critical, WCAG 2.2
 * AA) and the CSP fixture, and checks the direction, the theme, one `h1` and no sideways scroll (WCAG 1.4.10).
 *
 * Then the keyboard and 400 % pass (`e2e/focus.ts`) over the pages no epic's close tabbed through (`keyboard` left out
 * in `routes.ts`), in English and Arabic: each stop named, outlined, on screen and uncovered (WCAG 2.4.7, 2.4.11), and
 * at 320 × 256 px nothing scrolls sideways before or after.
 *
 * And the minutes in each state at 320 px: the demo's are approved, so the sweep alone sees one state of five.
 *
 * The tests are split by person (and the administrator's pages in two), so the PR stage's shards can balance them.
 */
interface Look {
  name: string
  width: number
  height: number
  theme: 'light' | 'dark'
  locale: 'en' | 'ar'
}

const LOOKS: Look[] = [
  { name: '390 px, light English', width: 390, height: 844, theme: 'light', locale: 'en' },
  { name: '1440 px, dark Arabic', width: 1440, height: 900, theme: 'dark', locale: 'ar' },
]

/** The API as the person signed in on [page], with the CSRF token and an idempotency key on a POST. */
function apiOf(page: Page): Api {
  const get = async <T>(path: string): Promise<T> => {
    const response = await page.request.get(`/api/v1${path}`)
    expect(response.ok(), `GET ${path}: ${String(response.status())}`).toBe(true)
    return (await response.json()) as T
  }
  const post = async <T>(path: string, body: unknown): Promise<T> => {
    await page.request.get('/api/v1/auth/csrf')
    const token = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? ''
    const response = await page.request.post(`/api/v1${path}`, {
      headers: { 'X-XSRF-TOKEN': decodeURIComponent(token), 'Idempotency-Key': crypto.randomUUID() },
      data: body,
    })
    expect(response.ok(), `POST ${path}: ${String(response.status())} ${await response.text()}`).toBe(true)
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }
  return { get, post }
}

/**
 * The patterns gallery shows a list page's header as the page has it, an `h1`, below its own: it is a gallery of parts
 * in the e2e build, not a page of the app, so it alone has two.
 */
const TWO_H1 = new Set(['/patterns'])

/** The direction, the theme, one level-one heading and no sideways scroll. */
async function expectLook(page: Page, look: Look, where: string, path = '') {
  const html = page.locator('html')
  await expect(html, where).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(html, where).toHaveClass(/\bdark\b/)
  else await expect(html, where).not.toHaveClass(/\bdark\b/)
  await expect(page.getByRole('heading', { level: 1 }).first(), where).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('heading', { level: 1 }), `${where}: one h1`).toHaveCount(TWO_H1.has(path) ? 2 : 1)
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

/**
 * Setting up a new authenticator starts with a call that makes a new pending key (`POST /auth/mfa/enrolment`): the
 * sweep answers it itself, so Demo User's real setup is never touched. The key is 32 characters, as on the link's setup
 * shot whose groups once broke apart (E08 T5).
 */
async function answerEnrolmentStart(page: Page) {
  await page.route('**/api/v1/auth/mfa/enrolment', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          json: {
            otpauthUri: 'otpauth://totp/Memo:user%40demo.example?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Memo',
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"><rect width="21" height="21" fill="#fff"/><rect width="7" height="7" fill="#000"/></svg>',
            secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          },
        })
      : route.fallback(),
  )
}

/**
 * Setting up a new authenticator, as Demo User in a context of its own: the answered start is a POST under
 * `/api/v1/auth/`, after which the role fixture saves the context's state as the worker's session for Demo User
 * (`keepSession`), this test's language and theme with it, and the next test as Demo User opened in Arabic.
 */
async function enrolmentPage(
  browser: Browser,
  viewport: { width: number; height: number },
  theme: string,
  locale: string,
): Promise<{ page: Page; csp: string[] }> {
  const context = await browser.newContext({ storageState: await storageStateFor('user'), viewport })
  const page = await newTrackedPage(context)
  const csp = await watchCsp(page)
  await lookOf(page, theme, locale)
  await answerEnrolmentStart(page)
  await page.goto(ENROLMENT)
  await networkSettled(page)
  await assertNoA11yViolations(page)
  return { page, csp }
}

const ENROLMENT = '/login/enrol-mfa'

/**
 * Opens [route] on [page] (the test's own, as [who]) and runs axe on it; the address it opened. A third-party frame in
 * it (`embedded`, the document server's editor) is checked as a frame, and what is inside it left out. Against dev the
 * editor's connection never lets the network go idle (E10 T5: both editor pages ran out of time in `networkidle`), so
 * such a page is checked once the frame's body is there (attached: at 400 % it is not visible), or once the page has
 * said why it has no editor, or shows its document's pages instead.
 */
async function open(page: Page, route: PageRoute, visit: (address: string) => Promise<void>): Promise<string> {
  const address = await addressOf(route, apiOf(page))
  if (!route.embedded) {
    await visit(address)
    return address
  }
  await page.goto(address)
  const frame = page.locator(route.embedded)
  const refused = page.locator('main').getByRole('alert')
  // A memo with signatures is read as its PDF's pages, no editor (ADR-0084).
  const pages = page.locator('main .doc-viewer-text')
  await expect(
    frame.or(refused).or(pages).first(),
    `${address}: the editor or the reason it is not there`,
  ).toBeAttached({
    timeout: 30_000,
  })
  if (await frame.count()) {
    await page.frameLocator(route.embedded).locator('body').waitFor({ state: 'attached' })
    // Where the network does go idle (the local stack, CI), the editor has loaded by then, so it does not take the focus
    // in the middle of the keyboard walk; on dev it never does, so the wait is short and its end not an error.
    await networkSettled(page, { timeout: 10_000 }).catch(() => undefined)
  }
  await assertNoA11yViolations(page, [insideFrame(route.embedded)])
  return address
}

/** The patterns gallery is in the e2e build only, so a deployment such as dev has none: a group of its own, tagged. */
const GALLERY = '/patterns'
const pagesOf = (who: Who) => PAGES.filter((p) => p.who === who && p.path !== ENROLMENT && p.path !== GALLERY)
const ADMIN = pagesOf('tenantAdmin')
const HALF = Math.ceil(ADMIN.length / 2)

/** The organisation's people, each a test per look: the administrator's pages in two halves. */
const GROUPS: { name: string; role: Role; pages: PageRoute[]; tag?: string }[] = [
  { name: 'signed out', role: 'anonymous', pages: pagesOf('anonymous') },
  { name: 'Demo User', role: 'user', pages: pagesOf('user') },
  { name: 'the head of Credit', role: 'headCredit', pages: pagesOf('headCredit') },
  { name: 'the company secretary', role: 'secretary', pages: pagesOf('secretary') },
  { name: 'the administrator, first half', role: 'tenantAdmin', pages: ADMIN.slice(0, HALF) },
  { name: 'the administrator, second half', role: 'tenantAdmin', pages: ADMIN.slice(HALF) },
  {
    name: 'the patterns gallery',
    role: 'anonymous',
    pages: PAGES.filter((p) => p.path === GALLERY),
    tag: ' @local-stack',
  },
]

test.describe('every page in two looks (E10 T2)', () => {
  for (const look of LOOKS) {
    test.describe(look.name, () => {
      test.use({ viewport: { width: look.width, height: look.height } })

      for (const group of GROUPS) {
        test.describe(group.name, () => {
          test.use({ role: group.role })

          test(`${String(group.pages.length)} pages: axe, the CSP, the direction and theme, one h1, no sideways scroll${group.tag ?? ''}`, async ({
            app,
            page,
          }) => {
            test.setTimeout(300_000)
            await lookOf(page, look.theme, look.locale)
            for (const route of group.pages) {
              const address = await open(page, route, app.visit)
              await expectLook(page, look, address, route.path)
            }
            // The redirects: /analytics opens the committee analytics, /me/committees opens Committees on Mine.
            if (group.role === 'secretary') {
              await app.visit('/analytics')
              await expect(page).toHaveURL(/\/analytics\/committees$/)
              await app.visit('/me/committees')
              await expect(page).toHaveURL(/\/committees$/)
            }
          })
        })
      }

      test('setting up a new authenticator, in a context of its own: axe, the CSP, the look, one h1', async ({
        browser,
      }) => {
        const { page, csp } = await enrolmentPage(
          browser,
          { width: look.width, height: look.height },
          look.theme,
          look.locale,
        )
        await expectLook(page, look, ENROLMENT)
        expect(csp, 'CSP violations').toEqual([])
        await page.context().close()
      })

      test('the operator console: axe, the CSP, the direction and theme, one h1, no sideways scroll', async ({
        browser,
        browserName,
        baseURL,
      }) => {
        test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
        test.setTimeout(180_000)
        for (const who of ['visitor', 'operator'] as const) {
          const page = who === 'operator' ? await operatorPage(browser, baseURL) : await visitorPage(browser, baseURL)
          const csp = await watchCsp(page)
          await page.setViewportSize({ width: look.width, height: look.height })
          await lookOf(page, look.theme, look.locale)
          const api: Api = {
            get: (path) => consoleGet(page, path),
            post: () => Promise.reject(new Error('the sweep only reads the console')),
          }
          for (const route of pagesOf(who)) {
            const address = await addressOf(route, api)
            await page.goto(address)
            await networkSettled(page)
            await assertNoA11yViolations(page)
            await expectLook(page, look, address)
          }
          expect(csp, 'CSP violations on the console').toEqual([])
          await page.context().close()
        }
      })
    })
  }
})

/** The pages no epic's close tabbed through, by who opens them. */
const GAPS = PAGES.filter((p) => !p.keyboard && p.path !== ENROLMENT)
const GAP_GROUPS = (['user', 'secretary', 'tenantAdmin'] as const)
  .map((role) => ({ role, pages: GAPS.filter((p) => p.who === role) }))
  .filter((g) => g.pages.length > 0)

/** The sign-in frame has no skip link: its first stops are its language and theme menus (E06 T10). */
const inSignInFrame = (route: PageRoute) => route.file.startsWith('_auth/') || route.who === 'visitor'

for (const locale of ['en', 'ar'] as const) {
  for (const zoom of [false, true]) {
    const viewport = zoom ? { width: 320, height: 256 } : { width: 1280, height: 800 }
    const how = zoom ? 'at 400 % zoom' : 'by keyboard'

    test.describe(`the pages no close tabbed through, ${how} (E10 T2, ${locale})`, () => {
      test.use({ viewport })

      for (const group of GAP_GROUPS) {
        test.describe(group.role, () => {
          test.use({ role: group.role })

          test(`${group.pages.map((p) => p.path).join(', ')}: each stop named, outlined and uncovered`, async ({
            app,
            page,
          }) => {
            test.setTimeout(300_000)
            await lookOf(page, 'light', locale)
            for (const route of group.pages) {
              const address = await open(page, route, app.visit)
              await expect(page.getByRole('heading', { level: 1 }).first(), address).toBeVisible({ timeout: 20_000 })
              if (zoom) expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
              const stops = inSignInFrame(route)
                ? await stopsFromTop(page, 80)
                : await stopsInMain(page, 80, route.embedded)
              expectVisibleFocus(stops, 1)
              if (zoom) expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
            }
          })
        })
      }

      test('setting up a new authenticator, in a context of its own: each stop named, outlined and uncovered', async ({
        browser,
      }) => {
        const { page } = await enrolmentPage(browser, viewport, 'light', locale)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 })
        if (zoom) expect(await sideways(page), 'scrolls sideways').toBe(0)
        expectVisibleFocus(await stopsFromTop(page, 80), 1)
        if (zoom) expect(await sideways(page), 'scrolls sideways once tabbed through').toBe(0)
        await page.context().close()
      })

      test('the console’s pages for a visitor: each stop named, outlined and uncovered', async ({
        browser,
        browserName,
        baseURL,
      }) => {
        test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
        test.setTimeout(120_000)
        const page = await visitorPage(browser, baseURL)
        await page.setViewportSize(viewport)
        await lookOf(page, 'light', locale)
        for (const route of GAPS.filter((p) => p.who === 'visitor')) {
          await page.goto(route.path)
          await networkSettled(page)
          await expect(page.getByRole('heading', { level: 1 }).first(), route.path).toBeVisible()
          if (zoom) expect(await sideways(page), `${route.path} scrolls sideways`).toBe(0)
          expectVisibleFocus(await stopsFromTop(page, 40), 1)
          if (zoom) expect(await sideways(page), `${route.path} scrolls sideways once tabbed through`).toBe(0)
        }
        await page.context().close()
      })
    })
  }
}

test.describe('the operator console’s skip link (E10 T2)', () => {
  test('the first stop past the bar to the page, as in the app', async ({ browser, browserName, baseURL }) => {
    test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
    const page = await operatorPage(browser, baseURL)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/platform')
    await networkSettled(page)
    const stops = await stopsInMain(page, 80)
    expect(stops[0]?.where, 'the first stop after the skip link is in the page').toBe('main')
    expectVisibleFocus(stops, 3)
    await page.context().close()
  })
})

/**
 * The minutes as the secretary and a reader see them in each state, at 320 × 256 px. The demo's held meeting has its
 * minutes approved, so the sweep alone never sees the other states' buttons; on dev, where they were circulated,
 * "Ask someone else for comments" (298 px) pushed the page 7 px sideways (E10 T2). The page's own answer is the
 * real one with the state and what the viewer may do changed; the rest is the stack's.
 */
const MINUTES_STATES: { name: string; patch: Partial<MinutesResponse> }[] = [
  {
    name: 'a draft, for the secretary',
    patch: { state: 'DRAFT', viewerAccess: 'MANAGER', viewerRecused: false, mayEdit: true, maySendForReview: true },
  },
  {
    name: 'with the chair, for the secretary',
    patch: { state: 'CHAIR_REVIEW', viewerAccess: 'MANAGER', viewerRecused: false, mayReview: true, mayWithdraw: true },
  },
  {
    name: 'with the chair, for the chair',
    patch: { state: 'CHAIR_REVIEW', viewerAccess: 'REVIEWER', viewerRecused: false, mayReview: true },
  },
  {
    name: 'circulated, for the secretary',
    patch: {
      state: 'CIRCULATED',
      viewerAccess: 'MANAGER',
      viewerRecused: false,
      mayEdit: true,
      mayEndCirculation: true,
      mayWithdraw: true,
      mayReadCopy: true,
    },
  },
  {
    name: 'circulated, for a reader',
    patch: { state: 'CIRCULATED', viewerAccess: 'READER', viewerRecused: false, mayComment: true, mayReadCopy: true },
  },
  { name: 'approved, for the secretary', patch: {} },
]

test.describe('the minutes in each state at 320 px (E10 T2)', () => {
  test.use({ role: 'secretary', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`no sideways scroll in any state (${locale})`, async ({ app, page }) => {
      test.setTimeout(180_000)
      await lookOf(page, 'light', locale)
      const minutes = PAGES.find((p) => p.path === '/meetings/$meetingId/minutes')
      if (!minutes) throw new Error('the minutes page is not in routes.ts')
      const address = await addressOf(minutes, apiOf(page))
      for (const { name, patch } of MINUTES_STATES) {
        await page.unroute('**/api/v1/meetings/*/minutes')
        await page.route('**/api/v1/meetings/*/minutes', async (route) => {
          const response = await route.fetch()
          const real = (await response.json()) as MinutesResponse
          return route.fulfill({ response, json: { ...real, ...patch } })
        })
        await app.visit(address)
        await expect(page.getByRole('heading', { level: 1 }).first(), name).toBeVisible({ timeout: 20_000 })
        expect(await sideways(page), `the minutes ${name} scroll sideways`).toBe(0)
      }
    })
  }
})

test.describe('the axe check leaves out only what is leaving (E10 T2)', () => {
  test('a settled toast is checked: its words are in axe’s colour contrast results @local-stack', async ({
    app,
    page,
  }) => {
    await app.visit('/patterns')
    await page.getByRole('button', { name: 'Show a confirmation', exact: true }).click()
    const toast = page.getByRole('status', { name: 'Messages' }).getByRole('group', { name: 'Saved.' })
    await expect(toast).toBeVisible()
    // Held while pointed at (a toast's time stops under the pointer), so it stays for the check.
    await toast.hover()
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
    )
    await expect(page.locator(LEAVING)).toHaveCount(0)
    const results = await axeOn(page).withRules(['color-contrast']).analyze()
    const checked = [...results.passes, ...results.violations, ...results.incomplete].flatMap((r) =>
      r.nodes.map((n) => n.html),
    )
    expect(
      checked.some((html) => html.includes('Saved.')),
      'the toast’s words were checked',
    ).toBe(true)
  })
})
