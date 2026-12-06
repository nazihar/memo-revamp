import { gzipSync } from 'node:zlib'
import { expect, test, type Page, type Response } from '@playwright/test'
import { homeCardsShown, mockHome } from '../home-mocks'

/**
 * NFR P5, the first page's script, counted the way Lighthouse counts it in the nightly (`resource-summary:script:size`,
 * web redesign E11 design §4.1 and §4.4): every script the page downloads while it starts, at its size on the wire,
 * gzip as `vite preview` sends it plus the response's headers (about 0.9 KB each with the security headers).
 *
 * Runs on the production build (`pnpm build`), served by `vite preview` with no backend (the `budget` project,
 * `E2E_BUDGET=1`), on Lighthouse's desktop viewport:
 * - `/` with no backend, which is the page the nightly's Lighthouse loads;
 * - `/login`, the first page signed out;
 * - Home signed in, its answers mocked (`home-mocks.ts`) with a secretary's committee work.
 *
 * The wire size is worked out from the body rather than read from the network: `vite preview` on Windows sends the
 * scripts uncompressed. It gzips as the preview server does (`@polka/compression`: zlib's default level, only bodies of
 * 1 KiB or more), which is what Lighthouse measures in CI.
 */

/**
 * NFR P5's budget, 250 KiB. The pages sit at about 240,000 (web redesign E11 T5), which leaves room for Phase 1b's
 * sign-in screens.
 */
const BUDGET = 256_000

/** The server's own compression (vite's preview server, `@polka/compression`). */
const GZIP_THRESHOLD = 1024

/** Lighthouse's desktop preset (`lighthouserc.json`). */
test.use({ viewport: { width: 1350, height: 940 } })

interface Script {
  name: string
  body: number
  wire: number
  headers: number
}

/** The bytes of a response's status line and headers, as HTTP/1.1 sends them, with the body gzipped when it would be. */
async function headerBytes(response: Response, gzipped: boolean): Promise<number> {
  let headers = (await response.headersArray()).filter(({ name }) => {
    const lower = name.toLowerCase()
    return !gzipped || (lower !== 'content-length' && lower !== 'content-encoding' && lower !== 'transfer-encoding')
  })
  if (gzipped) {
    headers = [...headers, { name: 'Content-Encoding', value: 'gzip' }, { name: 'Transfer-Encoding', value: 'chunked' }]
  }
  const status = `HTTP/1.1 ${String(response.status())} ${response.statusText()}\r\n`
  return Buffer.byteLength(status + headers.map(({ name, value }) => `${name}: ${value}\r\n`).join('') + '\r\n')
}

async function sized(response: Response): Promise<Script> {
  const body = await response.body()
  const gzipped = body.length >= GZIP_THRESHOLD
  // A chunked body ends with the last chunk's line (`0\r\n\r\n`) and frames each chunk (its size line and CRLF).
  const wire = gzipped ? gzipSync(body).length + 12 : body.length
  const headers = await headerBytes(response, gzipped)
  return { name: new URL(response.url()).pathname, body: body.length, wire, headers }
}

/**
 * Lighthouse ends its load when the network has been quiet for a while (the desktop preset: 1 s, then 1 s more), so a
 * chunk the page asks for after a retried answer (a failed request is retried after 1 s) still counts. This waits for
 * 2 s with no request in flight.
 */
const QUIET_MS = 2_000

/** Opens the page, waits until it has started as Lighthouse does (the network quiet), and sizes each script. */
async function measure(page: Page, path: string, started?: () => Promise<void>): Promise<Script[]> {
  const pending: Promise<Script>[] = []
  let inFlight = 0
  let lastActivity = Date.now()
  const settled = () => {
    inFlight -= 1
    lastActivity = Date.now()
  }
  page.on('request', () => {
    inFlight += 1
    lastActivity = Date.now()
  })
  page.on('requestfinished', settled)
  page.on('requestfailed', settled)
  page.on('response', (response) => {
    const type = response.headers()['content-type'] ?? ''
    if (response.request().resourceType() === 'script' || type.includes('javascript')) pending.push(sized(response))
  })
  await page.goto(path)
  if (started) await started()
  await expect
    .poll(() => inFlight <= 0 && Date.now() - lastActivity >= QUIET_MS, { timeout: 30_000, intervals: [250] })
    .toBe(true)
  const scripts = await Promise.all(pending)
  return scripts.sort((a, b) => b.wire + b.headers - (a.wire + a.headers))
}

function report(page: string, scripts: Script[]): { total: number; table: string } {
  const total = scripts.reduce((sum, s) => sum + s.wire + s.headers, 0)
  const wire = scripts.reduce((sum, s) => sum + s.wire, 0)
  const lines = scripts.map(
    (s) =>
      `${String(s.wire + s.headers).padStart(8)}  ${String(s.wire).padStart(8)}  ${String(s.body).padStart(9)}  ${s.name}`,
  )
  const table = [
    `${page}: ${String(scripts.length)} scripts, ${String(total)} bytes by Lighthouse's count (${String(wire)} gzip, ` +
      `${String(total - wire)} of headers); budget ${String(BUDGET)}`,
    `   count      gzip       body  script`,
    ...lines,
  ].join('\n')
  return { total, table }
}

async function check(page: string, scripts: Script[]) {
  const { total, table } = report(page, scripts)
  console.log(table)
  await test.info().attach(`${page} scripts`, { body: table, contentType: 'text/plain' })
  expect(total, `${page} is over the first page's budget of ${String(BUDGET)} bytes:\n${table}`).toBeLessThanOrEqual(
    BUDGET,
  )
}

test('/ with no backend, the page the nightly Lighthouse loads', async ({ page }) => {
  const scripts = await measure(page, '/')
  await check('/', scripts)
})

test('/login, the first page signed out', async ({ page }) => {
  const scripts = await measure(page, '/login', async () => {
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  })
  await check('/login', scripts)
  // The sign-in page has its own start-up chunk (vite.config.ts, `firstPageChunks`): the signed-in frame's and Home's
  // stay off it.
  const signedIn = scripts.map((s) => s.name).filter((name) => /\/(shell|home|my-meetings)-[\w-]+\.js$/.test(name))
  expect(signedIn, 'the sign-in page loads the signed-in pages’ start-up code').toEqual([])
})

test('Home signed in, the answers mocked, a secretary with committee work', async ({ page }) => {
  await mockHome(page, 'light', 'en')
  // E11 T2's `GET /me/committee-work`; Home's card for it (T7) loads lazily and stays inside the budget.
  await page.route('**/api/v1/me/committee-work', (route) =>
    route.fulfill({
      json: {
        committees: [
          {
            forum: { id: 'f1', name: 'Management Credit Committee', code: 'MCC' },
            nextMeeting: { id: 'g1', startsAt: '2026-11-12T04:00:00Z', timeZone: 'Asia/Dhaka' },
            counts: {
              triage: 1,
              unpublishedAgenda: 1,
              suggestionsToAnswer: 0,
              invitationsUndelivered: 0,
              actionsToVerify: 2,
              lateAwaitingChair: 0,
              draftActions: 1,
              minutesToCirculate: 0,
            },
          },
        ],
      },
    }),
  )
  const scripts = await measure(page, '/', async () => {
    await homeCardsShown(page)
    await expect(page.getByRole('heading', { level: 2, name: 'Your committee work' })).toBeVisible()
  })
  await check('Home', scripts)
  // The card is its own chunk, loaded only for a secretary with work waiting (E11 T7): not in Home's start-up script.
  expect(scripts.map((s) => s.name).filter((name) => /\/CommitteeWork-[\w-]+\.js$/.test(name))).toHaveLength(1)
})
