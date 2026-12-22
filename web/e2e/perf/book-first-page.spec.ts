import { existsSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { liveStub, phase5 } from '../visual/phase5'

/**
 * NFR P2 (Phase 5 E03 §5; E10 T4, C16): page 1 of a 1,500-page copy shows within 2 s of Open the book, on a 20 Mbit/s
 * line with 40 ms of latency. The nightly `book-volume` job runs it on the volume copy it has just made
 * (`BOOK_PDF`, its pages in `BOOK_PAGES`); without one it skips.
 *
 * The meeting page is a member's (Demo Head of Finance) from the visual capture (`visual/phase5.ts`), his copy's pages
 * and content swapped for the volume copy. Every API call goes to a small server of the test's own, so the line's speed
 * and latency apply to each (Chromium's network emulation leaves answers fulfilled in the page alone); the app is the
 * preview build (the config's web server, or `E2E_BASE_URL`), the live channel stubbed as the visual suite stubs it.
 * Timed from the press on Open the book, once the page has settled (the card has fetched the viewer's code by then,
 * `warmViewer`, as on a reader's page), to page 1's canvas: the copy's ranges and page 1 drawn. Three opens, each in a
 * fresh page; the slowest must be within 2 s.
 */
const PDF = process.env.BOOK_PDF ?? ''
const PAGES = Number(process.env.BOOK_PAGES ?? '1500')
const BUDGET_MS = 2_000
const LINE = { latency: 40, downloadThroughput: (20_000_000 / 8) | 0, uploadThroughput: (20_000_000 / 8) | 0 }

let server: Server | undefined
let origin = ''

/** The capture's answers for the member, his copy's page count the volume copy's. */
function answer(path: string): unknown {
  const answers = phase5.answers.member ?? {}
  const json = answers[path] ?? answers[path.split('?')[0] ?? '']
  if (json === undefined || !path.endsWith('/book/mine')) return json
  const mine = structuredClone(json) as { copy?: { pages?: number } }
  if (mine.copy) mine.copy.pages = PAGES
  return mine
}

test.beforeAll(async () => {
  test.skip(!PDF || !existsSync(PDF), 'no volume copy (BOOK_PDF): the nightly book-volume job makes one')
  const bytes = readFileSync(PDF)
  const http = createServer((request, response) => {
    const path = (request.url ?? '/').replace(/^\/api\/v1/, '')
    if (/\/book\/copies\/[^/]+\/content$/.test(path.split('?')[0] ?? '')) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '')
      const base = { 'Accept-Ranges': 'bytes', 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store' }
      if (!range) {
        response.writeHead(200, { ...base, 'Content-Length': String(bytes.length) }).end(bytes)
        return
      }
      const start = Number(range[1] ?? 0)
      const end = range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1
      response
        .writeHead(206, {
          ...base,
          'Content-Range': `bytes ${String(start)}-${String(end)}/${String(bytes.length)}`,
          'Content-Length': String(end - start + 1),
        })
        .end(bytes.subarray(start, end + 1))
      return
    }
    const json = request.method === 'GET' ? answer(path) : undefined
    response
      .writeHead(json === undefined ? 404 : 200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(json ?? { status: 404, title: 'Not Found' }))
  })
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  server = http
  origin = `http://127.0.0.1:${String((http.address() as AddressInfo).port)}`
})

test.afterAll(async () => {
  const http = server
  if (http) await new Promise((resolve) => http.close(resolve))
})

test('page 1 of a 1,500-page copy within 2 s of Open the book, at 20 Mbit/s and 40 ms', async ({ browser }) => {
  test.setTimeout(180_000)
  const times: number[] = []
  for (let run = 0; run < 3; run += 1) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...LINE })
    await page.addInitScript(() => {
      localStorage.setItem('memo.theme', 'light')
      localStorage.setItem('memo.locale', 'en')
    })
    await page.addInitScript(liveStub)
    await page.route('**/api/v1/**', (route) => {
      const url = new URL(route.request().url())
      return route.continue({ url: `${origin}${url.pathname}${url.search}` })
    })
    await page.goto(`/meetings/${phase5.meetingId}`)
    const open = page.getByRole('region', { name: 'Your board book' }).getByRole('button', { name: 'Open the book' })
    await expect(open).toBeVisible({ timeout: 60_000 })
    await page.waitForLoadState('networkidle') // the page settled, as a reader's is before the press
    const started = Date.now()
    await open.click()
    const viewer = page.getByRole('dialog').first()
    await expect(viewer.locator('canvas').first()).toBeVisible({ timeout: 30_000 })
    times.push(Date.now() - started)
    await context.close()
  }
  console.log(`book-first-page: ${String(PAGES)} pages, ${JSON.stringify(times)} ms`)
  expect(Math.max(...times), `page 1 of ${String(PAGES)} pages, ms`).toBeLessThan(BUDGET_MS)
})
