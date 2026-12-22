import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AnnotationListResponse,
  AnnotationOpRequest,
  AnnotationOpsRequest,
  AnnotationOpsResponse,
  AnnotationResponse,
} from '@/api/generated/types.gen'
import { API_ORIGIN, csrfHandler, server as api } from '@/test/msw'
import { BATCH, OpQueue, uuidv7, type Op, type QueueEvents } from './queue'
import { MarkStore, useAnnotations } from './use-annotations'

/**
 * The web's operation queue and the marks kept on the page (Phase 5 E04 T5, test plan): UUIDv7 ids, a Lamport clock
 * kept above the wall clock, one device, batches of at most 100 sent one at a time and in order; retried after 2, 4 …
 * 30 s while unanswered ("Not saved yet") and at once when asked; a refusal drops the annotation's later operations;
 * 401 and 404 go the viewer's way; 422 refuses the batch. The marks change at once and are replaced by the server's
 * once nothing of them waits; and nothing of them is written to Web Storage.
 */

const NOW = Date.UTC(2026, 11, 21, 9, 0, 0)

/** The server: answers each batch with [answer], noting what it was sent. */
function server(answer: (ops: Op[]) => Promise<AnnotationOpsResponse>) {
  const batches: Op[][] = []
  const send = vi.fn(async (_copyId: string, ops: Op[]) => {
    batches.push(ops)
    return answer(ops)
  })
  return { batches, send }
}

const applied = (ops: Op[], annotations: AnnotationResponse[] = []): Promise<AnnotationOpsResponse> =>
  Promise.resolve({ results: ops.map((op) => ({ opId: op.opId, status: 'APPLIED' })), annotations })

function events(): QueueEvents & { saved: string[][]; refused: string[]; trouble: number[] } {
  const saved: string[][] = []
  const refused: string[] = []
  const trouble: number[] = []
  return {
    saved,
    refused,
    trouble,
    onSaved: (_a, settled) => saved.push([...settled]),
    onRejected: (rejections) => refused.push(...rejections.map((r) => `${r.annotationId}:${r.code}`)),
    onChange: () => undefined,
    onTrouble: (status) => trouble.push(status),
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the operation queue', () => {
  it('gives each operation a UUIDv7, a clock above the wall clock and this page’s device', async () => {
    const { batches, send } = server((ops) => applied(ops))
    const queue = new OpQueue('c2', send, events())
    queue.push({ kind: 'CREATE', annotationId: 'a1', page: 3, type: 'NOTE', colour: 'GREEN', point: [1, 2] })
    queue.push({ kind: 'UPDATE', annotationId: 'a1', text: 'Ask about the valuation.' })
    await vi.runAllTimersAsync()
    const [ops = []] = batches
    expect(ops).toHaveLength(2)
    const [create, update] = ops
    expect(create?.opId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(create?.opId.slice(0, 13).replace('-', '')).toBe(NOW.toString(16).padStart(12, '0'))
    expect(create?.device).toBe(queue.device)
    expect(update?.device).toBe(queue.device)
    expect(create?.clock).toBe(NOW)
    expect(update?.clock).toBe(NOW + 1)
    expect(queue.pending()).toHaveLength(0)
    // Later, the wall clock leads again.
    vi.setSystemTime(NOW + 60_000)
    expect(queue.tick()).toBe(NOW + 60_000)
    expect(uuidv7(NOW)).not.toBe(uuidv7(NOW))
  })

  it('sends at most 100 at a time, one batch after the other, in order', async () => {
    let release: (() => void) | undefined
    const { batches, send } = server(
      (ops) =>
        new Promise((resolve) => {
          release = () => {
            resolve({ results: ops.map((op) => ({ opId: op.opId, status: 'APPLIED' })) })
          }
        }),
    )
    const queue = new OpQueue('c2', send, events())
    for (let i = 0; i < 250; i += 1) queue.push({ kind: 'DELETE', annotationId: `a${String(i)}` })
    await vi.advanceTimersByTimeAsync(0)
    expect(batches.map((b) => b.length)).toEqual([BATCH])
    // A push while a batch is out waits for it.
    queue.push({ kind: 'DELETE', annotationId: 'late' })
    await vi.advanceTimersByTimeAsync(0)
    expect(batches).toHaveLength(1)
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(batches.map((b) => b.length)).toEqual([100, 100, 51])
    expect(batches.flat().map((op) => op.annotationId)).toEqual([
      ...Array.from({ length: 250 }, (_, i) => `a${String(i)}`),
      'late',
    ])
    expect(queue.pending()).toHaveLength(0)
  })

  it('keeps an unanswered batch and sends it again after 2, 4 and 8 s, or at once when asked', async () => {
    let down = true
    const { batches, send } = server((ops) => (down ? Promise.reject(new TypeError('Failed to fetch')) : applied(ops)))
    const queue = new OpQueue('c2', send, events())
    queue.push({ kind: 'DELETE', annotationId: 'a1' })
    await vi.advanceTimersByTimeAsync(0)
    expect(batches).toHaveLength(1)
    expect(queue.failing).toBe(true)
    expect(queue.has('a1')).toBe(true)
    await vi.advanceTimersByTimeAsync(1999)
    expect(batches).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(batches).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(4000)
    expect(batches).toHaveLength(3)
    // Back online: sent at once, and the same operation (its id is the idempotency key).
    down = false
    queue.retryNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(batches).toHaveLength(4)
    expect(new Set(batches.map((b) => b[0]?.opId)).size).toBe(1)
    expect(queue.failing).toBe(false)
    expect(queue.has('a1')).toBe(false)
  })

  it('waits at most 30 s between tries, and counts a 5xx and a 429 as unanswered', async () => {
    const { batches, send } = server(() => Promise.reject(Object.assign(new Error('busy'), { status: 503 })))
    const queue = new OpQueue('c2', send, events())
    queue.push({ kind: 'DELETE', annotationId: 'a1' })
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(2000 + 4000 + 8000 + 16_000)
    expect(batches).toHaveLength(5)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(batches).toHaveLength(5)
    await vi.advanceTimersByTimeAsync(1)
    expect(batches).toHaveLength(6)
    expect(queue.failing).toBe(true)
  })

  it('treats DUPLICATE as saved, and drops a refused annotation’s later operations', async () => {
    const ev = events()
    let first = true
    const { batches, send } = server((ops) => {
      if (!first) return applied(ops)
      first = false
      return Promise.resolve({
        results: ops.map((op) => ({
          opId: op.opId,
          status: op.annotationId === 'a2' ? ('REJECTED' as const) : ('DUPLICATE' as const),
          ...(op.annotationId === 'a2' ? { code: 'PAGE_RANGE' } : {}),
        })),
      })
    })
    const queue = new OpQueue('c2', send, ev)
    queue.push({ kind: 'CREATE', annotationId: 'a1', page: 1, type: 'NOTE', colour: 'GREEN', point: [1, 1] })
    queue.push({ kind: 'CREATE', annotationId: 'a2', page: 99, type: 'NOTE', colour: 'GREEN', point: [1, 1] })
    // Sent with the first batch, so it is answered there.
    await vi.advanceTimersByTimeAsync(0)
    expect(ev.saved).toEqual([['a1']])
    expect(ev.refused).toEqual(['a2:PAGE_RANGE'])
    expect(batches).toHaveLength(1)
    expect(queue.pending()).toHaveLength(0)
  })

  it('stops on 401 and 404 (the viewer’s way), and refuses a malformed batch (422) as BODY, one over the quota as QUOTA', async () => {
    const ev = events()
    const { send } = server(() => Promise.reject(Object.assign(new Error('gone'), { status: 404 })))
    const queue = new OpQueue('c2', send, ev)
    queue.push({ kind: 'DELETE', annotationId: 'a1' })
    await vi.advanceTimersByTimeAsync(0)
    expect(ev.trouble).toEqual([404])
    queue.push({ kind: 'DELETE', annotationId: 'a2' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(send).toHaveBeenCalledTimes(1)

    const bad = events()
    const malformed = server(() => Promise.reject(Object.assign(new Error('bad'), { status: 422 })))
    const other = new OpQueue('c2', malformed.send, bad)
    other.push({ kind: 'DELETE', annotationId: 'b1' })
    other.push({ kind: 'DELETE', annotationId: 'b2' })
    await vi.advanceTimersByTimeAsync(0)
    expect(bad.refused).toEqual(['b1:BODY', 'b2:BODY'])
    expect(other.pending()).toHaveLength(0)

    // The notes at their stored limit (PR #409 security review M6): the batch is refused whole as QUOTA.
    const full = events()
    const quota = server(() =>
      Promise.reject(
        Object.assign(new Error('full'), {
          status: 422,
          errors: [{ field: 'ops', code: 'QUOTA', message: 'At their limit' }],
        }),
      ),
    )
    const third = new OpQueue('c2', quota.send, full)
    third.push({ kind: 'DELETE', annotationId: 'q1' })
    await vi.advanceTimersByTimeAsync(0)
    expect(full.refused).toEqual(['q1:QUOTA'])
    expect(third.pending()).toHaveLength(0)
  })
})

describe('the marks kept on the page', () => {
  const folded = (id: string, extra: Partial<AnnotationResponse> = {}): AnnotationResponse => ({
    id,
    type: 'NOTE',
    page: 14,
    colour: 'GREEN',
    body: { point: [9400, 500], text: 'Check the single-borrower limit.' },
    audience: { empty: true, members: [], secretary: false },
    updatedAt: '2026-12-21T09:00:00Z',
    ...extra,
  })

  it('shows a change at once, is "Not saved yet" while it cannot be sent, then takes the server’s state', async () => {
    let down = true
    const { send } = server((ops) =>
      down
        ? Promise.reject(new TypeError('Failed to fetch'))
        : applied(ops, [folded(ops[0]?.annotationId ?? '', { body: { point: [9400, 500], text: 'From the server' } })]),
    )
    const store = new MarkStore('c2', send)
    store.load([])
    const id = store.create({ type: 'NOTE', page: 14, colour: 'GREEN', point: [9400, 500], text: 'Mine' })
    expect(store.get(id)?.text).toBe('Mine')
    expect(store.stateOf(id)).toBe('saving')
    await vi.advanceTimersByTimeAsync(0)
    expect(store.stateOf(id)).toBe('unsaved')
    down = false
    store.queue.retryNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(store.stateOf(id)).toBe('saved')
    expect(store.get(id)?.text).toBe('From the server')
  })

  it('keeps a refused new mark with its words until it is discarded; a refused change goes back to the saved one', async () => {
    const { send } = server((ops) =>
      Promise.resolve({
        results: ops.map((op) => ({ opId: op.opId, status: 'REJECTED', code: 'PAGE_RANGE' })),
      }),
    )
    const store = new MarkStore('c2', send)
    store.load([folded('saved-1')])
    const id = store.create({ type: 'NOTE', page: 99, colour: 'GREEN', point: [10, 10], text: 'Lost?' })
    store.update('saved-1', { text: 'Changed' })
    await vi.advanceTimersByTimeAsync(0)
    expect(store.stateOf(id)).toBe('rejected')
    expect(store.codeOf(id)).toBe('PAGE_RANGE')
    expect(store.get(id)?.text).toBe('Lost?')
    expect(store.stateOf('saved-1')).toBe('rejected')
    store.discard(id)
    store.discard('saved-1')
    expect(store.get(id)).toBeUndefined()
    expect(store.get('saved-1')?.text).toBe('Check the single-borrower limit.')
    expect(store.marks().map((m) => m.id)).toEqual(['saved-1'])
  })

  it('deletes at once, and writes nothing to Web Storage', async () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    const { batches, send } = server((ops) => applied(ops, [{ id: 'saved-1', deleted: true }]))
    const store = new MarkStore('c2', send)
    store.load([folded('saved-1'), folded('other', { page: 3, type: 'HIGHLIGHT', colour: 'YELLOW' })])
    expect(store.marks().map((m) => [m.id, m.page])).toEqual([
      ['other', 3],
      ['saved-1', 14],
    ])
    store.remove('saved-1')
    expect(store.get('saved-1')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(0)
    expect(batches[0]?.map((op) => [op.kind, op.annotationId])).toEqual([['DELETE', 'saved-1']])
    expect(store.get('saved-1')).toBeUndefined()
    expect(writes).not.toHaveBeenCalled()
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })
})

describe('StrictMode (development)', () => {
  it('a queue stopped and resumed sends what waits; stopped, it sends nothing', async () => {
    const { batches, send } = server((ops) => applied(ops))
    const queue = new OpQueue('c2', send, events())
    queue.stop()
    queue.push({ kind: 'CREATE', annotationId: 'a1', page: 3, type: 'NOTE', colour: 'GREEN', point: [1, 2] })
    await vi.runAllTimersAsync()
    expect(batches).toEqual([])
    queue.resume()
    await vi.runAllTimersAsync()
    expect(batches.flat().map((op) => op.annotationId)).toEqual(['a1'])
  })

  it('saves a mark under StrictMode, whose effects stop and start the queue once more', async () => {
    vi.useRealTimers()
    const API = `${API_ORIGIN}/api/v1`
    const sent: AnnotationOpRequest[][] = []
    api.use(
      csrfHandler(),
      http.get(`${API}/meetings/m1/book/annotations`, () =>
        HttpResponse.json<AnnotationListResponse>({ mine: [], shared: [], elsewhere: [] }),
      ),
      http.post(`${API}/meetings/m1/book/annotations/ops`, async ({ request }) => {
        const { ops = [] } = (await request.json()) as AnnotationOpsRequest
        sent.push(ops)
        return HttpResponse.json<AnnotationOpsResponse>({
          results: ops.map((op) => ({ opId: op.opId, status: 'APPLIED' })),
          annotations: [],
        })
      }),
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children)
    // As `pnpm dev` renders (main.tsx's <StrictMode>): the effects run, are cleaned up, and run again on the same store.
    const { result, unmount } = renderHook(() => useAnnotations('m1', 'c2', false, () => undefined), {
      wrapper,
      reactStrictMode: true,
    })
    await waitFor(() => {
      expect(result.current.ready).toBe(true)
    })
    act(() => {
      result.current.store.create({ type: 'NOTE', page: 3, colour: 'GREEN', point: [1, 2], text: 'Ask about it.' })
    })
    await waitFor(() => {
      expect(sent.flat().map((op) => op.kind)).toEqual(['CREATE'])
    })
    unmount()
    client.clear()
  })
})
