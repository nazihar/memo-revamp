import { readFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { bigPdf } from '../committee-pages'

/**
 * The Phase 5 screens' visual fixture (E10 T4, C14): the answers `capture/capture.ts` recorded from the local stack (a
 * Management Credit Committee meeting in progress with its vote open, Demo Director's copy with a note, his minutes to
 * sign, the Board committee type), replayed by path and query for one person; any other call answers 404. A copy's
 * content is a generated PDF of its page count, served in ranges as the backend serves it, and the live channel is a
 * `text/event-stream` that says `hello` and stays open, so the pages show themselves live.
 */
export interface Phase5 {
  at: string
  meetingId: string
  itemId: string
  voteId: string
  copyId: string
  copyPages: number
  signMeetingId: string
  typeId: string
  typeVersion: number
  answers: Record<string, Record<string, unknown>>
}

export const phase5 = JSON.parse(readFileSync(new URL('./phase5.json', import.meta.url), 'utf8')) as Phase5

export const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const

/** Answers [route] from [bytes] as the backend does: the whole file, or one range as 206 with its Content-Range. */
export async function servePdf(route: Route, bytes: Buffer): Promise<void> {
  const range = /^bytes=(\d*)-(\d*)$/.exec(route.request().headers().range ?? '')
  const headers = { 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Type': 'application/pdf' }
  if (!range) {
    await route.fulfill({ status: 200, headers: { ...headers, 'Content-Length': String(bytes.length) }, body: bytes })
    return
  }
  const last = bytes.length - 1
  const start = range[1] === '' ? Math.max(bytes.length - Number(range[2]), 0) : Number(range[1])
  const end = range[1] === '' || range[2] === '' ? last : Math.min(Number(range[2]), last)
  await route.fulfill({
    status: 206,
    headers: {
      ...headers,
      'Content-Range': `bytes ${String(start)}-${String(end)}/${String(bytes.length)}`,
      'Content-Length': String(end - start + 1),
    },
    body: bytes.subarray(start, end + 1),
  })
}

/** A live channel that says `hello` for the person's and the meeting's topics and then stays open, quiet. */
export function liveStub(): void {
  const real = window.fetch.bind(window)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (new URL(url, location.href).pathname !== '/api/v1/live') return real(input, init)
    const hello = 'event: hello\ndata: {"topics":["user","meeting"],"heartbeatMs":20000}\n\n'
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(hello))
      },
    })
    return Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }))
  }
}

/** [page] as [role] in [theme] and [locale], the clock at the capture, the API replayed (see the file's comment). */
export async function setUpPhase5(page: Page, role: string, theme: string, locale: string): Promise<void> {
  await page.addInitScript(
    ({ t, l }) => {
      localStorage.setItem('memo.theme', t)
      localStorage.setItem('memo.locale', l)
    },
    { t: theme, l: locale },
  )
  await page.addInitScript(liveStub)
  await page.clock.setFixedTime(new Date(phase5.at))
  const answers = phase5.answers[role] ?? {}
  const pdf = bigPdf(Math.max(phase5.copyPages, 1), 2_000)
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\/v1/, '')
    if (/\/book\/copies\/[^/]+\/content$/.test(path)) return servePdf(route, pdf)
    const json = route.request().method() === 'GET' ? (answers[path + url.search] ?? answers[path]) : undefined
    return json === undefined
      ? route.fulfill({ status: 404, json: { status: 404, title: 'Not Found' } })
      : route.fulfill({ json })
  })
}
