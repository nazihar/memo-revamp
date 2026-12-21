import type { QueryClient } from '@tanstack/react-query'
import type { Problem } from '@/api/http'
import { isHint, LiveHints } from './hints'
import type { LiveState, LiveStore } from './live'
import { SseParser, type SseEvent } from './sse'

/** Opens the stream: `fetch` in the app; a fake in tests. */
export type LiveTransport = (url: string, signal: AbortSignal) => Promise<Response>

/** The timings of design §1.2 (the client's live state); tests shorten none of them, they move the clock. */
export const LIVE_TIMING = {
  /** No `hello` within this after the request: a proxy holds the stream back. */
  helloMs: 10_000,
  /** No event (a heartbeat comes every 20 s) for this long: the stream is stuck. */
  silenceMs: 50_000,
  /** Failures within [failureWindowMs] that make the client poll. */
  failures: 3,
  failureWindowMs: 120_000,
  /** How long it polls before trying live again. */
  pollMs: 600_000,
  /** How long a hidden tab keeps its stream. */
  hiddenMs: 120_000,
  /** The retry after a failure: [retryBaseMs] doubled per recent failure, at most [retryMaxMs], jittered down to half. */
  retryBaseMs: 1_000,
  retryMaxMs: 30_000,
  /** `Retry-After` when a 429 or 503 has none, and the most of it honoured. */
  retryAfterDefaultMs: 10_000,
  retryAfterMaxMs: 600_000,
  /** The first `hello` re-reads only answers older than this before the stream opened: the page has just read the rest. */
  firstGraceMs: 5_000,
} as const

export const LIVE_PATH = '/api/v1/live'

export interface LiveClientOptions {
  store: LiveStore
  queryClient: QueryClient
  /** A 401: the session ended (the app's "You were signed out") or the person must sign in. The client stops. */
  onSignedOut: (problem: Problem | undefined) => void
  transport?: LiveTransport
  /** The tab's visibility; the document's in the app. */
  visibility?: { hidden: () => boolean; subscribe: (listener: () => void) => () => void }
  random?: () => number
}

const fetchTransport: LiveTransport = (url, signal) =>
  fetch(url, {
    headers: { Accept: 'text/event-stream' },
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  })

const documentVisibility = {
  hidden: () => document.visibilityState === 'hidden',
  subscribe: (listener: () => void) => {
    document.addEventListener('visibilitychange', listener)
    return () => {
      document.removeEventListener('visibilitychange', listener)
    }
  },
}

interface Hello {
  topics?: unknown
  heartbeatMs?: unknown
}

interface Bye {
  reason?: unknown
  retryMs?: unknown
}

/**
 * The page's live client (E07 T4, design §1.2): one stream per signed-in tab, read with `fetch` rather than
 * `EventSource`, which hides the answer's status and headers: the client must tell a switched-off channel (404, poll
 * until a reload) from a busy node (503 or 429, wait `Retry-After`) and from an ended session (401, signed out).
 *
 * - `connecting` → `live` on `hello`; the live queries answered before the stream opened are read again then, since
 *   hints sent meanwhile were lost (the safety refetch of a reconnect).
 * - `live` → `connecting` on `bye` (after its `retryMs`; `REPLACED`, a tab beyond the user's streams, polls instead) or a
 *   failure (a jittered back-off); → `polling` after [LIVE_TIMING.silenceMs] without an event.
 * - `connecting` → `polling` with no `hello` within [LIVE_TIMING.helloMs] or after three failures in two minutes; live
 *   is tried again after ten minutes. A 404 polls until the page is reloaded (a meeting's 404 first retries without it).
 * - hidden for two minutes → `idle` (the stream closed; a polling tab at once); visible again → `connecting`.
 */
export class LiveClient {
  private readonly store: LiveStore
  private readonly hints: LiveHints
  private readonly transport: LiveTransport
  private readonly random: () => number
  private readonly onSignedOut: (problem: Problem | undefined) => void
  private readonly unsubscribe: (() => void)[] = []
  private readonly visibility: NonNullable<LiveClientOptions['visibility']>

  private state: LiveState = 'off'
  private topics: readonly string[] = []
  private streamMeeting: string | undefined
  private attempt: AbortController | undefined
  private failures: number[] = []
  private helloed = false
  private silenceMs: number = LIVE_TIMING.silenceMs
  private liveOff = false
  private refusedMeeting: string | undefined
  private pollUntil = 0
  private stopped = false

  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private helloTimer: ReturnType<typeof setTimeout> | undefined
  private silenceTimer: ReturnType<typeof setTimeout> | undefined
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined
  private meetingTimer: ReturnType<typeof setTimeout> | undefined

  constructor(options: LiveClientOptions) {
    this.store = options.store
    this.hints = new LiveHints(options.queryClient)
    this.transport = options.transport ?? fetchTransport
    this.random = options.random ?? Math.random
    this.onSignedOut = options.onSignedOut
    this.visibility = options.visibility ?? documentVisibility
  }

  /** Starts: a stream at once if the tab is visible. */
  start(): void {
    this.unsubscribe.push(
      this.store.onMeeting(() => {
        this.meetingChanged()
      }),
      this.visibility.subscribe(() => {
        this.visibilityChanged()
      }),
    )
    if (this.visibility.hidden()) this.set('idle')
    else this.connect()
  }

  /** Stops for good (signed out, the frame unmounted): no stream, no timer. */
  stop(): void {
    this.stopped = true
    this.close()
    clearTimeout(this.hiddenTimer)
    clearTimeout(this.meetingTimer)
    this.hints.clear()
    this.unsubscribe.splice(0).forEach((u) => {
      u()
    })
    this.set('off')
  }

  private set(state: LiveState) {
    this.state = state
    const live = state === 'live'
    this.store.publish({
      state,
      topics: live ? this.topics : [],
      ...(live && this.streamMeeting ? { meetingId: this.streamMeeting } : {}),
    })
  }

  /** Ends the current stream and its timers (not the hidden tab's or the meeting's). */
  private close() {
    this.attempt?.abort()
    this.attempt = undefined
    clearTimeout(this.retryTimer)
    clearTimeout(this.helloTimer)
    clearTimeout(this.silenceTimer)
  }

  private connect() {
    if (this.stopped) return
    this.close()
    const wanted = this.store.meeting
    const meeting = wanted && wanted !== this.refusedMeeting ? wanted : undefined
    const attempt = new AbortController()
    this.attempt = attempt
    this.topics = []
    this.streamMeeting = undefined
    this.set('connecting')
    const openedAt = Date.now()
    this.helloTimer = setTimeout(() => {
      this.poll()
    }, LIVE_TIMING.helloMs)
    const url = new URL(LIVE_PATH, window.location.href)
    if (meeting) url.searchParams.set('meeting', meeting)
    this.transport(url.toString(), attempt.signal).then(
      (response) => this.answered(response, attempt, meeting, openedAt),
      () => {
        if (this.attempt === attempt) this.failed()
      },
    )
  }

  private async answered(response: Response, attempt: AbortController, meeting: string | undefined, openedAt: number) {
    if (this.attempt !== attempt) {
      void response.body?.cancel().catch(() => undefined)
      return
    }
    if (response.ok && response.body && eventStream(response)) {
      await this.read(response.body, attempt, meeting, openedAt)
      return
    }
    if (response.status === 401) {
      this.signedOut(await problemOf(response))
      return
    }
    void response.body?.cancel().catch(() => undefined)
    switch (response.status) {
      case 404:
        if (meeting) {
          // The meeting is not one the viewer sees (or no longer): the user's own topic still is.
          this.refusedMeeting = meeting
          this.connect()
        } else {
          this.liveOff = true
          this.poll()
        }
        return
      case 429:
      case 503:
        this.failed(retryAfterMs(response.headers.get('Retry-After')))
        return
      default:
        this.failed()
    }
  }

  private async read(
    body: ReadableStream<Uint8Array>,
    attempt: AbortController,
    meeting: string | undefined,
    openedAt: number,
  ) {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    const parser = new SseParser()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (this.attempt !== attempt) break
        if (done) {
          // The server ends a stream with `bye`; ending without one is a dropped connection.
          this.failed()
          break
        }
        for (const event of parser.push(decoder.decode(value, { stream: true }))) {
          if (this.attempt !== attempt) break
          this.event(event, meeting, openedAt)
        }
      }
    } catch {
      if (this.attempt === attempt) this.failed()
    } finally {
      if (this.attempt !== attempt) void reader.cancel().catch(() => undefined)
    }
  }

  private event({ event, data }: SseEvent, meeting: string | undefined, openedAt: number) {
    clearTimeout(this.silenceTimer)
    this.silenceTimer = setTimeout(() => {
      this.poll()
    }, this.silenceMs)
    switch (event) {
      case 'hello':
        this.hello(parse(data), meeting, openedAt)
        return
      case 'heartbeat':
        return
      case 'resync':
        this.hints.resync()
        return
      case 'bye':
        this.bye(parse(data))
        return
      default:
        if (isHint(event)) {
          const meetingId = parse(data)?.meetingId
          this.hints.hint(event, typeof meetingId === 'string' ? meetingId : undefined)
        }
    }
  }

  private hello(hello: Hello | undefined, meeting: string | undefined, openedAt: number) {
    clearTimeout(this.helloTimer)
    const topics = Array.isArray(hello?.topics) ? hello.topics.filter((t): t is string => typeof t === 'string') : []
    const beat = typeof hello?.heartbeatMs === 'number' ? hello.heartbeatMs : 0
    this.silenceMs = Math.max(LIVE_TIMING.silenceMs, beat * 2.5)
    clearTimeout(this.silenceTimer)
    this.silenceTimer = setTimeout(() => {
      this.poll()
    }, this.silenceMs)
    this.topics = topics
    this.streamMeeting = meeting && topics.includes('meeting') ? meeting : undefined
    this.pollUntil = 0
    this.set('live')
    // Hints sent before this stream was registered are lost: read again what was answered before it opened.
    this.hints.resync(this.helloed ? openedAt : openedAt - LIVE_TIMING.firstGraceMs)
    this.helloed = true
  }

  private bye(bye: Bye | undefined) {
    const reason = typeof bye?.reason === 'string' ? bye.reason : ''
    const retry =
      typeof bye?.retryMs === 'number' ? Math.min(Math.max(bye.retryMs, 0), 60_000) : LIVE_TIMING.retryBaseMs
    this.close()
    // Another tab of the user's took this one's place on the node: reconnecting would take another's, round and round.
    if (reason === 'REPLACED') {
      this.poll()
      return
    }
    this.set('connecting')
    this.retryTimer = setTimeout(() => {
      this.connect()
    }, retry)
  }

  private failed(waitMs?: number) {
    this.close()
    const now = Date.now()
    this.failures = [...this.failures.filter((at) => now - at < LIVE_TIMING.failureWindowMs), now]
    if (this.failures.length >= LIVE_TIMING.failures) {
      this.poll()
      return
    }
    const backoff = Math.min(LIVE_TIMING.retryMaxMs, LIVE_TIMING.retryBaseMs * 2 ** (this.failures.length - 1))
    const wait = waitMs ?? backoff * (0.5 + this.random() / 2)
    this.set('connecting')
    this.retryTimer = setTimeout(() => {
      this.connect()
    }, wait)
  }

  /** Polls: until a reload when live is off; else for ten minutes, then tries live again. */
  private poll() {
    this.close()
    this.failures = []
    this.set('polling')
    if (this.liveOff) return
    this.pollUntil = Date.now() + LIVE_TIMING.pollMs
    this.retryTimer = setTimeout(() => {
      this.pollUntil = 0
      this.connect()
    }, LIVE_TIMING.pollMs)
  }

  private signedOut(problem: Problem | undefined) {
    this.stop()
    this.onSignedOut(problem)
  }

  private visibilityChanged() {
    if (this.stopped) return
    if (this.visibility.hidden()) {
      if (this.state === 'polling' || this.state === 'idle') {
        this.close()
        this.set('idle')
        return
      }
      clearTimeout(this.hiddenTimer)
      this.hiddenTimer = setTimeout(() => {
        this.close()
        this.set('idle')
      }, LIVE_TIMING.hiddenMs)
      return
    }
    clearTimeout(this.hiddenTimer)
    if (this.state !== 'idle') return
    const holding = this.pollUntil - Date.now()
    if (this.liveOff) {
      this.set('polling')
    } else if (holding > 0) {
      // Still within its ten minutes of polling (a proxy blocks the stream): no new attempt on every tab switch.
      this.set('polling')
      this.retryTimer = setTimeout(() => {
        this.pollUntil = 0
        this.connect()
      }, holding)
    } else {
      this.connect()
    }
  }

  /** The page entered or left a meeting: the stream reopens with its topic (once per turn of the event loop). */
  private meetingChanged() {
    clearTimeout(this.meetingTimer)
    this.meetingTimer = setTimeout(() => {
      const wanted = this.store.meeting
      if (wanted !== this.refusedMeeting) this.refusedMeeting = undefined
      if (this.state === 'live' && this.streamMeeting === wanted) return
      // A stream open or opening reopens; one waiting to retry (a back-off, `Retry-After`) takes the meeting when it does.
      if (this.state === 'live' || this.attempt) this.connect()
    }, 0)
  }
}

/** An event's body: a JSON object, or nothing. */
function parse(data: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const value: unknown = JSON.parse(data)
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : undefined
  } catch {
    return undefined
  }
}

/** A stream's answer; a proxy answering with a page of its own is a failure, not a stream that never says hello. */
function eventStream(response: Response): boolean {
  return (response.headers.get('Content-Type') ?? '').toLowerCase().startsWith('text/event-stream')
}

async function problemOf(response: Response): Promise<Problem | undefined> {
  try {
    const body: unknown = await response.json()
    return typeof body === 'object' && body !== null ? body : undefined
  } catch {
    return undefined
  }
}

/** `Retry-After` in seconds (the server sends seconds), bounded; a date or nothing: the default. */
export function retryAfterMs(header: string | null): number {
  const seconds = header && /^\d+$/.test(header.trim()) ? Number(header.trim()) : undefined
  const ms = seconds === undefined ? LIVE_TIMING.retryAfterDefaultMs : seconds * 1000
  return Math.min(Math.max(ms, LIVE_TIMING.retryBaseMs), LIVE_TIMING.retryAfterMaxMs)
}

/** Starts the page's live client (`LiveProvider`, once signed in); stop it with the returned client. */
export function startLive(options: LiveClientOptions): LiveClient {
  const client = new LiveClient(options)
  client.start()
  return client
}
