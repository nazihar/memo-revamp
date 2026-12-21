import { QueryClient, QueryObserver, type QueryKey } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getMeetingAttendanceQueryKey,
  getMeetingQuorumChangesQueryKey,
  getMeetingQuorumQueryKey,
  getMeetingVotesQueryKey,
  getMeQueryKey,
  getMyUnreadCountQueryKey,
  getMyVotesQueryKey,
  inboxSummaryQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import type { Problem } from '@/api/http'
import { LIVE_TIMING, LiveClient, retryAfterMs } from './client'
import { DEBOUNCE_MS } from './hints'
import { LiveStore } from './live'

/**
 * The live client's state machine (E07 design §1.2, T4) over a fake transport: each stream is a `ReadableStream` the test
 * writes events into, aborted as `fetch` aborts it. The clock is Vitest's.
 */
interface Opened {
  url: URL
  signal: AbortSignal
  /** Answers with an open event stream. */
  stream: () => Stream
  /** Answers with [status], a problem body and [headers]. */
  refuse: (status: number, problem?: Problem, headers?: Record<string, string>) => void
  /** The request fails (no answer). */
  fail: () => void
}

interface Stream {
  send: (event: string, data?: unknown) => void
  hello: (topics?: string[]) => void
  /** The server ends the response. */
  end: () => void
}

let opened: Opened[]
let hidden: boolean
let visibilityListeners: Set<() => void>
let signedOut: (Problem | undefined)[]
let store: LiveStore
let queryClient: QueryClient
let client: LiveClient | undefined
const observers: (() => void)[] = []

function transport(url: string, signal: AbortSignal): Promise<Response> {
  return new Promise((resolve, reject) => {
    opened.push({
      url: new URL(url),
      signal,
      stream: () => {
        let controller!: ReadableStreamDefaultController<Uint8Array>
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            controller = c
          },
        })
        signal.addEventListener('abort', () => {
          try {
            controller.error(new DOMException('aborted', 'AbortError'))
          } catch {
            // already closed
          }
        })
        resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream;charset=UTF-8' } }))
        const write = (text: string) => {
          controller.enqueue(new TextEncoder().encode(text))
        }
        write(': padding\n\nretry: 5000\n\n')
        return {
          send: (event, data = {}) => {
            write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          },
          hello: (topics = ['user']) => {
            write(
              `event: hello\ndata: ${JSON.stringify({ streamId: 's', topics, heartbeatMs: 20_000, lifetimeMs: 300_000 })}\n\n`,
            )
          },
          end: () => {
            controller.close()
          },
        }
      },
      refuse: (status, problem, headers = {}) => {
        resolve(
          new Response(problem ? JSON.stringify(problem) : null, {
            status,
            headers: { 'Content-Type': 'application/problem+json', ...headers },
          }),
        )
      },
      fail: () => {
        reject(new TypeError('Failed to fetch'))
      },
    })
  })
}

function start(random = () => 1) {
  client = new LiveClient({
    store,
    queryClient,
    transport,
    random,
    onSignedOut: (problem) => {
      signedOut.push(problem)
    },
    visibility: {
      hidden: () => hidden,
      subscribe: (listener) => {
        visibilityListeners.add(listener)
        return () => {
          visibilityListeners.delete(listener)
        }
      },
    },
  })
  client.start()
}

/** A mounted screen's query for [key]; returns how often it was fetched. */
function mounted(key: QueryKey) {
  const fetched = vi.fn(() => Promise.resolve(1))
  const observer = new QueryObserver(queryClient, { queryKey: key, queryFn: fetched, staleTime: Infinity })
  observers.push(observer.subscribe(() => undefined))
  return fetched
}

/** A query in the cache that no screen shows now. */
async function cachedOnly(key: QueryKey) {
  const fetched = vi.fn(() => Promise.resolve(1))
  await queryClient.query({ queryKey: key, queryFn: fetched })
  fetched.mockClear()
  return fetched
}

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

/** [ms] go by on a live stream, with the server's heartbeat every 20 s. */
async function beating(s: Stream, ms: number) {
  for (let left = ms; left > 0; left -= 20_000) {
    await tick(Math.min(20_000, left))
    s.send('heartbeat')
  }
  await tick()
}
const state = () => store.getSnapshot().state
const last = () => {
  const o = opened.at(-1)
  if (!o) throw new Error('no stream opened')
  return o
}

/** Opens the client and its first stream, live after `hello`. */
async function live(topics?: string[]) {
  start()
  await tick()
  const s = last().stream()
  s.hello(topics)
  await tick()
  expect(state()).toBe('live')
  return s
}

beforeEach(() => {
  vi.useFakeTimers()
  opened = []
  hidden = false
  visibilityListeners = new Set()
  signedOut = []
  store = new LiveStore()
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(() => {
  client?.stop()
  client = undefined
  observers.splice(0).forEach((unsubscribe) => {
    unsubscribe()
  })
  queryClient.clear()
  vi.useRealTimers()
})

const attendance = (meetingId: string) => getMeetingAttendanceQueryKey({ path: { meetingId } })

describe('the stream', () => {
  it('opens one stream with the user topic, live on hello', async () => {
    start()
    await tick()
    expect(opened).toHaveLength(1)
    expect(last().url.pathname).toBe('/api/v1/live')
    expect(last().url.search).toBe('')
    expect(state()).toBe('connecting')
    const s = last().stream()
    s.hello()
    await tick()
    expect(store.getSnapshot()).toEqual({ state: 'live', topics: ['user'] })
    s.send('heartbeat')
    await tick(30_000)
    expect(opened).toHaveLength(1)
  })

  it('reopens with ?meeting= on entering a meeting, and without it on leaving', async () => {
    await live()
    const leave = store.watchMeeting('m1')
    await tick()
    expect(opened).toHaveLength(2)
    expect(opened[0]?.signal.aborted).toBe(true)
    expect(last().url.searchParams.get('meeting')).toBe('m1')
    expect(state()).toBe('connecting')
    last().stream().hello(['user', 'meeting'])
    await tick()
    expect(store.getSnapshot()).toEqual({ state: 'live', topics: ['user', 'meeting'], meetingId: 'm1' })

    leave()
    await tick()
    expect(opened).toHaveLength(3)
    expect(opened[1]?.signal.aborted).toBe(true)
    expect(last().url.searchParams.has('meeting')).toBe(false)
  })

  it('opens once for a page that leaves one meeting for another in the same turn', async () => {
    await live()
    const leave = store.watchMeeting('m1')
    await tick()
    last().stream().hello(['user', 'meeting'])
    await tick()
    const before = opened.length
    leave()
    store.watchMeeting('m2')
    await tick()
    expect(opened).toHaveLength(before + 1)
    expect(last().url.searchParams.get('meeting')).toBe('m2')
  })

  it("keeps the user's topic when the meeting's is refused (404), and polls the meeting's screens", async () => {
    await live()
    store.watchMeeting('hidden')
    await tick()
    last().refuse(404, { status: 404, title: 'Not Found' })
    await tick()
    expect(last().url.searchParams.has('meeting')).toBe(false)
    last().stream().hello(['user'])
    await tick()
    expect(store.getSnapshot()).toEqual({ state: 'live', topics: ['user'] })
  })
})

describe('hints refetch the mounted queries they name', () => {
  it('meeting.attendance refetches the attendance, quorum and quorum changes of that meeting once per burst', async () => {
    const register = mounted(attendance('m1'))
    const quorum = mounted(getMeetingQuorumQueryKey({ path: { meetingId: 'm1' }, query: { itemId: 'i1' } }))
    const changes = mounted(getMeetingQuorumChangesQueryKey({ path: { meetingId: 'm1' } }))
    const other = mounted(attendance('m2'))
    const votes = mounted(getMeetingVotesQueryKey({ path: { meetingId: 'm1' } }))
    const unmounted = await cachedOnly(
      getMeetingQuorumChangesQueryKey({ path: { meetingId: 'm1' }, query: { at: 'x' } } as never),
    )
    await tick()
    store.watchMeeting('m1')
    const s = await live(['user', 'meeting'])
    await tick()
    ;[register, quorum, changes, other, votes].forEach((fn) => {
      fn.mockClear()
    })

    for (let i = 0; i < 5; i++) s.send('meeting.attendance', { meetingId: 'm1' })
    await tick(DEBOUNCE_MS - 1)
    expect(register).not.toHaveBeenCalled()
    await tick(1)
    expect([register, quorum, changes].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1])
    expect(other).not.toHaveBeenCalled()
    expect(votes).not.toHaveBeenCalled()
    expect(unmounted).not.toHaveBeenCalled()
  })

  it("user.notifications refetches the bell, the Inbox's figures and the votes waiting", async () => {
    const unread = mounted(getMyUnreadCountQueryKey())
    const summary = mounted(inboxSummaryQueryKey())
    const waiting = mounted(getMyVotesQueryKey())
    const me = mounted(getMeQueryKey())
    const s = await live()
    await tick()
    ;[unread, summary, waiting, me].forEach((fn) => {
      fn.mockClear()
    })
    s.send('user.notifications')
    await tick(DEBOUNCE_MS)
    expect([unread, summary, waiting].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1])
    expect(me).not.toHaveBeenCalled()
  })

  it('resync refetches every live query, and nothing else', async () => {
    const register = mounted(attendance('m1'))
    const unread = mounted(getMyUnreadCountQueryKey())
    const me = mounted(getMeQueryKey())
    const s = await live()
    await tick()
    ;[register, unread, me].forEach((fn) => {
      fn.mockClear()
    })
    s.send('resync')
    await tick()
    expect([register, unread].map((fn) => fn.mock.calls.length)).toEqual([1, 1])
    expect(me).not.toHaveBeenCalled()
  })

  it('ignores kinds it does not know and bodies it cannot read', async () => {
    const register = mounted(attendance('m1'))
    const s = await live()
    await tick()
    register.mockClear()
    s.send('meeting.unknown', { meetingId: 'm1' })
    s.send('meeting.attendance', 'not an object')
    await tick(DEBOUNCE_MS)
    expect(register).not.toHaveBeenCalled()
    expect(state()).toBe('live')
  })
})

describe('reconnecting', () => {
  it('reconnects after bye at its retryMs, then reads again what was answered before the gap', async () => {
    const register = mounted(attendance('m1'))
    const s = await live()
    await tick()
    register.mockClear()
    await beating(s, 60_000)
    s.send('bye', { reason: 'LIFETIME', retryMs: 800 })
    await tick()
    expect(state()).toBe('connecting')
    expect(opened).toHaveLength(1)
    await tick(799)
    expect(opened).toHaveLength(1)
    await tick(1)
    expect(opened).toHaveLength(2)
    last().stream().hello()
    await tick()
    expect(state()).toBe('live')
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('reads again on the first hello what was answered before it, even after the request went out', async () => {
    start()
    await tick(100)
    // Read while the stream was being registered: a hint for a change made then is lost.
    const register = mounted(attendance('m1'))
    await tick(100)
    register.mockClear()
    last().stream().hello()
    await tick()
    expect(state()).toBe('live')
    expect(register).toHaveBeenCalledTimes(1)
    // Read after the hello: the stream carries its hints, so nothing is read again.
    register.mockClear()
    const later = mounted(getMyUnreadCountQueryKey())
    await tick(DEBOUNCE_MS)
    expect(register).not.toHaveBeenCalled()
    expect(later).toHaveBeenCalledTimes(1)
  })

  it('backs off after a failure: 0.5–1 s, then 1–2 s, jittered', async () => {
    start(() => 0)
    await tick()
    last().fail()
    await tick()
    expect(state()).toBe('connecting')
    await tick(499)
    expect(opened).toHaveLength(1)
    await tick(1)
    expect(opened).toHaveLength(2)
    last().stream().end()
    await tick()
    await tick(999)
    expect(opened).toHaveLength(2)
    await tick(1)
    expect(opened).toHaveLength(3)
  })

  it('polls after three failures in two minutes, and tries live again after ten minutes', async () => {
    start()
    for (const wait of [0, 1_000, 2_000]) {
      await tick(wait)
      last().refuse(502)
      await tick()
    }
    expect(opened).toHaveLength(3)
    expect(state()).toBe('polling')
    await tick(LIVE_TIMING.pollMs - 1)
    expect(opened).toHaveLength(3)
    await tick(1)
    expect(opened).toHaveLength(4)
    expect(state()).toBe('connecting')
  })

  it('counts only the failures of the last two minutes', async () => {
    start()
    await tick()
    last().fail()
    await tick(1_000)
    last().fail()
    await tick(2_000)
    const s = last().stream()
    s.hello()
    await beating(s, LIVE_TIMING.failureWindowMs)
    s.end()
    await tick()
    expect(state()).toBe('connecting')
    expect(opened).toHaveLength(3)
  })

  it('honours Retry-After on 503 and 429', async () => {
    start()
    await tick()
    last().refuse(503, { status: 503 }, { 'Retry-After': '7' })
    await tick(6_999)
    expect(opened).toHaveLength(1)
    await tick(1)
    expect(opened).toHaveLength(2)
    last().refuse(429, { status: 429 }, { 'Retry-After': '3' })
    await tick(2_999)
    expect(opened).toHaveLength(2)
    await tick(1)
    expect(opened).toHaveLength(3)
    expect(retryAfterMs(null)).toBe(LIVE_TIMING.retryAfterDefaultMs)
    expect(retryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT')).toBe(LIVE_TIMING.retryAfterDefaultMs)
    expect(retryAfterMs('100000')).toBe(LIVE_TIMING.retryAfterMaxMs)
  })

  it('treats a stream the server ends without bye as a failure', async () => {
    const s = await live()
    s.end()
    await tick()
    expect(state()).toBe('connecting')
    await tick(1_000)
    expect(opened).toHaveLength(2)
  })

  it('treats an answer that is not an event stream (a proxy page) as a failure', async () => {
    start()
    await tick()
    const o = last()
    o.refuse(200)
    await tick()
    expect(state()).toBe('connecting')
  })
})

describe('falling back to polling', () => {
  it('polls when no hello comes within 10 s (a proxy holds the stream back)', async () => {
    start()
    await tick()
    last().stream()
    await tick(LIVE_TIMING.helloMs - 1)
    expect(state()).toBe('connecting')
    await tick(1)
    expect(state()).toBe('polling')
    expect(opened[0]?.signal.aborted).toBe(true)
  })

  it('polls after 50 s without a heartbeat', async () => {
    const s = await live()
    await tick(40_000)
    s.send('heartbeat')
    await tick(49_999)
    expect(state()).toBe('live')
    await tick(1)
    expect(state()).toBe('polling')
  })

  it('polls until the page is reloaded when live updates are off (404)', async () => {
    start()
    await tick()
    last().refuse(404, { status: 404 })
    await tick()
    expect(state()).toBe('polling')
    await tick(LIVE_TIMING.pollMs * 3)
    expect(opened).toHaveLength(1)
    hidden = true
    visibilityListeners.forEach((l) => {
      l()
    })
    hidden = false
    visibilityListeners.forEach((l) => {
      l()
    })
    await tick()
    expect(opened).toHaveLength(1)
    expect(state()).toBe('polling')
  })

  it('polls when another tab of the user took its place (bye REPLACED)', async () => {
    const s = await live()
    s.send('bye', { reason: 'REPLACED', retryMs: 500 })
    await tick(5_000)
    expect(state()).toBe('polling')
    expect(opened).toHaveLength(1)
  })
})

describe('signing out', () => {
  it('stops for good when the reconnect after bye SESSION_ENDED gets 401 session-ended', async () => {
    const s = await live()
    s.send('bye', { reason: 'SESSION_ENDED', retryMs: 300 })
    await tick(300)
    const problem = { type: 'urn:memo:problem:session-ended', status: 401, reason: 'SESSION_ENDED' }
    last().refuse(401, problem)
    await tick()
    expect(signedOut).toEqual([problem])
    expect(state()).toBe('off')
    await tick(LIVE_TIMING.pollMs * 2)
    expect(opened).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('a hidden tab', () => {
  const setHidden = (value: boolean) => {
    hidden = value
    visibilityListeners.forEach((l) => {
      l()
    })
  }

  it('closes its stream after two minutes hidden, and reopens and reads again when shown', async () => {
    const register = mounted(attendance('m1'))
    const s = await live()
    await tick()
    register.mockClear()
    setHidden(true)
    await beating(s, LIVE_TIMING.hiddenMs - 1)
    expect(state()).toBe('live')
    await tick(1)
    expect(state()).toBe('idle')
    expect(opened[0]?.signal.aborted).toBe(true)
    await tick(LIVE_TIMING.pollMs)
    expect(opened).toHaveLength(1)

    setHidden(false)
    await tick()
    expect(opened).toHaveLength(2)
    last().stream().hello()
    await tick()
    expect(state()).toBe('live')
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('keeps its stream when shown again within two minutes', async () => {
    const s = await live()
    setHidden(true)
    await beating(s, 60_000)
    setHidden(false)
    await beating(s, LIVE_TIMING.hiddenMs)
    expect(state()).toBe('live')
    expect(opened).toHaveLength(1)
  })

  it('opens nothing while it starts hidden', async () => {
    hidden = true
    start()
    await tick(LIVE_TIMING.pollMs)
    expect(opened).toHaveLength(0)
    expect(state()).toBe('idle')
    setHidden(false)
    await tick()
    expect(opened).toHaveLength(1)
  })

  it('a polling tab shown again keeps polling until its ten minutes are up', async () => {
    start()
    await tick()
    last().stream()
    await tick(LIVE_TIMING.helloMs)
    expect(state()).toBe('polling')
    setHidden(true)
    expect(state()).toBe('idle')
    await tick(60_000)
    setHidden(false)
    expect(state()).toBe('polling')
    expect(opened).toHaveLength(1)
    await tick(LIVE_TIMING.pollMs - 60_000)
    expect(opened).toHaveLength(2)
  })
})

describe('stopping', () => {
  it('aborts the stream and leaves no timer', async () => {
    const s = await live()
    s.send('meeting.attendance', { meetingId: 'm1' })
    await tick()
    client?.stop()
    expect(opened[0]?.signal.aborted).toBe(true)
    expect(state()).toBe('off')
    expect(vi.getTimerCount()).toBe(0)
  })
})
