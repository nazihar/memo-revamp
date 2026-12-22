import type { AnnotationOpRequest, AnnotationOpsResponse, AnnotationResponse } from '@/api/generated/types.gen'

/**
 * The web's operation queue for annotations (Phase 5 E04 T5, ADR-0081): every change is an operation with its own
 * UUIDv7 (the idempotency key), a Lamport clock and this page's device id, sent in batches of at most 100, one batch at
 * a time and in order. The queue lives in memory only: nothing of a note is written to Web Storage (design §6 A7), so
 * a note not yet saved is lost if the book is closed first ("Your note is kept on this page until it is saved").
 *
 * - **Answered:** APPLIED and DUPLICATE (a batch sent again after its answer was lost) are saved; REJECTED says why
 *   (`code`), and the annotation's later operations in the queue are dropped with it (the server would refuse them).
 * - **Not answered** (the network, a 5xx, 429): the batch stays at the head, "Not saved yet", and is sent again after
 *   2, 4, 8 … 30 s, or at once when the browser is back online.
 * - **401 / 404:** the session ended or the copy is no longer the reader's: the viewer's way (`onTrouble`); the queue
 *   stops, as the book closes.
 * - **422** (a malformed batch): each of its operations is REJECTED `BODY`; `QUOTA` when the notes are at their limit.
 *
 * The clock is a Lamport clock kept above the wall clock in milliseconds: after a reload (a new device id, the clock
 * from 0 again) a change must still order after the earlier ones, and the list does not give their clocks.
 */

/** At most this many operations in one batch (design §3). */
export const BATCH = 100
/** The longest wait before sending a batch again. */
export const RETRY_MAX_MS = 30_000

export type OpKind = NonNullable<AnnotationOpRequest['kind']>
/** An operation as the queue holds it: always with its ids, clock and device. */
export type Op = AnnotationOpRequest & {
  opId: string
  annotationId: string
  kind: OpKind
  clock: number
  device: string
}

/** What became of an operation that was not saved. */
export interface Rejection {
  annotationId: string
  opId: string
  kind: OpKind
  code: string
}

export interface QueueEvents {
  /** The server's folded state of the annotations a batch touched (placed in the copy the batch names). */
  onSaved: (annotations: AnnotationResponse[], settled: ReadonlySet<string>) => void
  onRejected: (rejections: Rejection[]) => void
  /** The pending operations or the failing state changed. */
  onChange: () => void
  onTrouble: (status: number) => void
}

export type Send = (copyId: string, ops: Op[]) => Promise<AnnotationOpsResponse>

/** Hex digits of [bytes]. */
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A UUIDv7 (RFC 9562): 48 bits of Unix milliseconds, then random bits, with the version and variant set. */
export function uuidv7(now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  let ms = Math.max(0, Math.floor(now))
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = ms % 256
    ms = Math.floor(ms / 256)
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const h = hex(bytes)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/**
 * The code of a batch refused whole (422): `QUOTA` when the member's notes on the meeting are at their stored limit (PR #409
 * security review M6), else `BODY` (malformed).
 */
export function refusalOf(error: unknown): string {
  const errors = (error as { errors?: { code?: string }[] } | null)?.errors
  return Array.isArray(errors) && errors.some((e) => e.code === 'QUOTA') ? 'QUOTA' : 'BODY'
}

/** The HTTP status an error from the API client carries, if any. */
function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}

export class OpQueue {
  /** This page's device: a random id kept in memory, new with every page load. */
  readonly device: string
  private clock = 0
  private readonly ops: Op[] = []
  private busy = false
  private attempts = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private stopped = false
  /** How many operations at the head of the queue are out in a batch now. */
  private inFlight = 0
  /** The last batch was not answered: the reader sees "Not saved yet". */
  failing = false

  constructor(
    private readonly copyId: string,
    private readonly send: Send,
    private readonly events: QueueEvents,
    private readonly now: () => number = Date.now,
  ) {
    this.device = uuidv7(now())
  }

  /** The next clock: above every one this page used, and above the wall clock. */
  tick(): number {
    this.clock = Math.max(this.clock + 1, Math.floor(this.now()))
    return this.clock
  }

  /** Adds an operation (its ids, clock and device filled in) and sends it with the next batch; returns its id. */
  push(op: AnnotationOpRequest & { annotationId: string; kind: OpKind }): string {
    const full: Op = { ...op, opId: uuidv7(this.now()), clock: this.tick(), device: this.device }
    this.ops.push(full)
    this.events.onChange()
    this.schedule(0)
    return full.opId
  }

  /** The operations not yet answered, in order. */
  pending(): readonly Op[] {
    return this.ops
  }

  /** Whether [annotationId] has an operation not yet answered. */
  has(annotationId: string): boolean {
    return this.ops.some((op) => op.annotationId === annotationId)
  }

  /** Drops the operations of [annotationId] not yet sent (a mark discarded). */
  drop(annotationId: string): void {
    const kept = this.ops.filter((op, i) => op.annotationId !== annotationId || (this.busy && i < this.inFlight))
    this.ops.splice(0, this.ops.length, ...kept)
    this.events.onChange()
  }

  /** Sends now (the browser is back online, or a test). */
  retryNow(): void {
    if (this.stopped) return
    this.schedule(0)
  }

  /**
   * Sends again after [stop] (React's StrictMode stops and starts an effect once in development; the store, kept by
   * `useMemo`, outlives it): what waits is sent.
   */
  resume(): void {
    if (!this.stopped) return
    this.stopped = false
    if (this.ops.length) this.schedule(0)
  }

  /** Stops sending (the book closed); what is left is lost, as the reader was told. */
  stop(): void {
    this.stopped = true
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
  }

  /** Stopped while a batch was out (the book closed): its answer is not used. */
  private halted(): boolean {
    return this.stopped
  }

  private schedule(ms: number): void {
    if (this.stopped) return
    if (this.timer !== undefined) {
      if (ms > 0) return
      clearTimeout(this.timer)
    }
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush()
    }, ms)
  }

  /** Sends the head of the queue, one batch at a time, until it is empty or a batch is not answered. */
  async flush(): Promise<void> {
    if (this.busy || this.stopped || !this.ops.length) return
    this.busy = true
    const batch = this.ops.slice(0, BATCH)
    this.inFlight = batch.length
    let answer: AnnotationOpsResponse | undefined
    let status: number | undefined
    let refusal = 'BODY'
    try {
      answer = await this.send(this.copyId, batch)
    } catch (error) {
      status = statusOf(error)
      refusal = refusalOf(error)
    }
    this.busy = false
    this.inFlight = 0
    if (this.halted()) return
    if (answer) {
      this.answered(batch, answer)
    } else if (status === 401 || status === 404) {
      this.stop()
      this.events.onTrouble(status)
      return
    } else if (status === 422 || status === 400) {
      this.refused(batch, refusal)
    } else {
      // Not answered: kept at the head and sent again later.
      this.attempts += 1
      this.failing = true
      this.events.onChange()
      this.schedule(Math.min(1000 * 2 ** this.attempts, RETRY_MAX_MS))
      return
    }
    this.attempts = 0
    this.failing = false
    this.events.onChange()
    if (this.ops.length) this.schedule(0)
  }

  private answered(batch: Op[], answer: AnnotationOpsResponse): void {
    const results = new Map((answer.results ?? []).map((r) => [r.opId, r]))
    const rejections: Rejection[] = []
    const sent = new Set(batch.map((op) => op.opId))
    for (const op of batch) {
      const result = results.get(op.opId)
      if (result?.status === 'REJECTED') {
        rejections.push({ annotationId: op.annotationId, opId: op.opId, kind: op.kind, code: result.code ?? 'BODY' })
      }
    }
    // The batch is out of the queue; an annotation refused loses its later operations too.
    const refused = new Set(rejections.map((r) => r.annotationId))
    const rest = this.ops.filter((op) => !sent.has(op.opId) && !refused.has(op.annotationId))
    this.ops.splice(0, this.ops.length, ...rest)
    const settled = new Set(batch.map((op) => op.annotationId).filter((id) => !this.has(id) && !refused.has(id)))
    this.events.onSaved(answer.annotations ?? [], settled)
    if (rejections.length) this.events.onRejected(rejections)
  }

  private refused(batch: Op[], code: string): void {
    const sent = new Set(batch.map((op) => op.opId))
    const refused = new Set(batch.map((op) => op.annotationId))
    const rest = this.ops.filter((op) => !sent.has(op.opId) && !refused.has(op.annotationId))
    this.ops.splice(0, this.ops.length, ...rest)
    this.events.onRejected(batch.map((op) => ({ annotationId: op.annotationId, opId: op.opId, kind: op.kind, code })))
  }
}
