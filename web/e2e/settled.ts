import type { BrowserContext, Page, Request } from '@playwright/test'

/**
 * Playwright's `networkidle` waits for no request in flight for 500 ms, and a signed-in page keeps one open by design:
 * the live stream (`/api/v1/live`, E07 T4), which never ends while the page is up. So every signed-in visit ran out of
 * time in it. [networkSettled] is the same wait with the live stream left out; every other request still counts.
 */
const LIVE_STREAM = '/api/v1/live'

const QUIET_MS = 500

/**
 * The app's own files (`/assets/`, hashed, served by the local preview) answer in milliseconds. The browser sometimes
 * drops a request for one, a module it already preloaded, with no answer, finish or failure event, so one still open
 * after [ASSET_GRACE_MS] is taken as dropped (master CI after PR #407: shell and home chunks "open" for 30 s).
 */
const ASSET_GRACE_MS = 5_000

const inflight = new WeakMap<Page, Map<Request, number>>()

function longLived(request: Request): boolean {
  return new URL(request.url()).pathname === LIVE_STREAM
}

function asset(request: Request): boolean {
  return new URL(request.url()).pathname.startsWith('/assets/')
}

/** Forgets the asset requests open longer than [ASSET_GRACE_MS]; see there. */
function forgetDroppedAssets(open: Map<Request, number>, now: number): void {
  for (const [request, since] of open) if (asset(request) && now - since > ASSET_GRACE_MS) open.delete(request)
}

/**
 * Counts [page]'s requests in flight from now on, the live stream left out. The test fixtures call it when a page is
 * created; a page made in a test's own context is counted from its first [networkSettled] (call it right after
 * `newPage()` so its first navigation is seen too).
 *
 * A request is done when its answer arrives, finishes or fails. The browser drops a document's requests when the page
 * loads another, often without telling: those still open are forgotten when the main frame starts a new document (a
 * request seen open for half a minute by the first run of this helper on PR #407 had long been answered or dropped).
 */
export function trackRequests(page: Page): void {
  if (inflight.has(page)) return
  const open = new Map<Request, number>()
  inflight.set(page, open)
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) open.clear()
    if (!longLived(request)) open.set(request, Date.now())
  })
  const done = (request: Request) => open.delete(request)
  page.on('response', (response) => done(response.request()))
  page.on('requestfinished', done)
  page.on('requestfailed', done)
}

/** A new page in [context], its requests counted from the start (a context the test fixtures did not make). */
export async function newTrackedPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  trackRequests(page)
  return page
}

/** `waitForLoadState('networkidle')` without the live stream: the page loaded, then no other request for 500 ms. */
export async function networkSettled(page: Page, options: { timeout?: number } = {}): Promise<void> {
  const timeout = options.timeout ?? 30_000
  const deadline = Date.now() + timeout
  trackRequests(page)
  await page.waitForLoadState('load', { timeout })
  const open = inflight.get(page) ?? new Map<Request, number>()
  let quietSince = Date.now()
  for (;;) {
    const now = Date.now()
    forgetDroppedAssets(open, now)
    if (open.size > 0) quietSince = now
    else if (now - quietSince >= QUIET_MS) return
    if (now >= deadline) {
      const waiting = [...open.keys()].map((request) => request.url()).join(', ')
      throw new Error(`the network did not settle within ${String(timeout)} ms; still waiting for: ${waiting}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}
