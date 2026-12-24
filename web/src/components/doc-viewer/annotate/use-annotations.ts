import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from 'react'
import { listBookAnnotationsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { applyBookAnnotationOps } from '@/api/generated/sdk.gen'
import type {
  AnnotationAudience,
  AnnotationElsewhereResponse,
  AnnotationInkStroke,
  AnnotationResponse,
  AnnotationSharedResponse,
} from '@/api/generated/types.gen'
import type { FramePoint, FrameRect } from './frame'
import { OpQueue, refusalOf, uuidv7, type Op, type Rejection, type Send } from './queue'

/**
 * The reader's own marks in the copy open (Phase 5 E04 T5): the copy's list (`listBookAnnotations`, once per copy),
 * then every change kept here first and sent through the in-memory operation queue (`queue.ts`). The marks the reader
 * sees are always this page's own state: the server's answers replace a mark only once nothing of it is waiting.
 *
 * Notes shared with the reader (E04 T6) come from the same list, read again every minute while the copy is the current
 * one, so a note its author stops sharing leaves within 60 s (design §4). Sharing is sent at once, not queued: the
 * share dialog waits for the server's answer (a refusal is said there).
 */

export type Colour = 'YELLOW' | 'GREEN' | 'BLUE' | 'PINK' | 'RED' | 'BLACK'
export type MarkType = 'HIGHLIGHT' | 'NOTE' | 'INK'
export type Stroke = Required<AnnotationInkStroke>

/** One of the reader's marks placed in the copy open. */
export interface Mark {
  id: string
  type: MarkType
  /** Its page in this copy. */
  page: number
  colour: Colour
  rects?: FrameRect[] | undefined
  point?: FramePoint | undefined
  strokes?: Stroke[] | undefined
  text?: string | undefined
  quote?: string | undefined
  /** Shared with someone (E04 T3). */
  shared: boolean
  /** With whom: the named readers' ids and the secretary (E04 T6). */
  audience: Audience
  /** A memo's mark already sent with a decision or a note, as it stands (feature updates, item 2). */
  sent?: boolean | undefined
  updatedAt?: string | undefined
}

/** The server's answer for a mark: a board book's annotation, or a memo's mark in the same shape. */
export type MarkAnswer = AnnotationResponse & { sent?: boolean }

/** Who a mark is shared with: named readers (user ids) and the secretary; both empty is private. */
export interface Audience {
  members: string[]
  secretary: boolean
}

export const PRIVATE: Audience = { members: [], secretary: false }

/** A note someone shared with the reader, placed in their current copy (E04 T3): read only. */
export interface SharedMark {
  id: string
  type: MarkType
  page: number
  colour: Colour
  rects?: FrameRect[] | undefined
  point?: FramePoint | undefined
  strokes?: Stroke[] | undefined
  text?: string | undefined
  quote?: string | undefined
  author: { id: string; name: string }
  updatedAt?: string | undefined
}

/** The server's shared note as a mark of this copy (undefined when it lacks what drawing it needs). */
export function sharedOf(a: AnnotationSharedResponse): SharedMark | undefined {
  if (!a.id || !a.type || !a.colour || a.page === undefined) return undefined
  const body = a.body ?? {}
  return {
    id: a.id,
    type: a.type,
    page: a.page,
    colour: a.colour,
    rects: (body.rects ?? undefined) as FrameRect[] | undefined,
    point: (body.point ?? undefined) as FramePoint | undefined,
    strokes: (body.strokes ?? undefined) as Stroke[] | undefined,
    text: body.text ?? undefined,
    quote: body.quote ?? undefined,
    author: { id: a.author?.id ?? '', name: a.author?.name ?? '' },
    updatedAt: a.updatedAt,
  }
}

function audienceOf(given: AnnotationAudience | undefined): Audience {
  return { members: [...(given?.members ?? [])], secretary: Boolean(given?.secretary) }
}

/**
 * What became of a share: `APPLIED` (or the same share again), `REJECTED` with the server's code (`NOT_A_READER`,
 * `NOT_SHAREABLE`, `BODY`), or `UNSENT` when it could not be sent (the network, a 5xx, 429).
 */
export type ShareResult = { status: 'APPLIED' } | { status: 'REJECTED'; code: string } | { status: 'UNSENT' }

/**
 * - `saved`: the server has it as shown;
 * - `saving`: a change is on its way;
 * - `unsaved`: a change could not be sent yet ("Not saved yet. We will keep trying.");
 * - `rejected`: the server refused it (`code`).
 */
export type MarkState = 'saved' | 'saving' | 'unsaved' | 'rejected'

/** A change to a mark: any of its colour, text, point and strokes. */
export type MarkPatch = Partial<Pick<Mark, 'colour' | 'text' | 'point' | 'strokes'>>

/** The server's answer for one annotation as a mark of this copy (undefined when deleted or not placed in it). */
export function markOf(a: MarkAnswer): Mark | undefined {
  if (!a.id || a.deleted || !a.type || !a.colour || a.page === undefined || a.page === null) return undefined
  const body = a.body ?? {}
  const audience = a.audience
  return {
    id: a.id,
    type: a.type,
    page: a.page,
    colour: a.colour,
    rects: (body.rects ?? undefined) as FrameRect[] | undefined,
    point: (body.point ?? undefined) as FramePoint | undefined,
    strokes: (body.strokes ?? undefined) as Stroke[] | undefined,
    text: body.text ?? undefined,
    quote: body.quote ?? undefined,
    shared: Boolean(audience && ((audience.members?.length ?? 0) > 0 || audience.secretary)),
    audience: audienceOf(audience),
    ...(a.sent === undefined ? {} : { sent: a.sent }),
    updatedAt: a.updatedAt,
  }
}

/** The marks of a copy and what is waiting to be saved: the state behind `useAnnotations`. */
export class MarkStore {
  /** What the reader sees. */
  private readonly local = new Map<string, Mark>()
  /** What the server has (to go back to when a refused change is discarded). */
  private readonly saved = new Map<string, Mark>()
  private readonly refused = new Map<string, string>()
  private readonly listeners = new Set<() => void>()
  private snapshot = 0
  loaded = false
  readonly queue: OpQueue

  /** Told of a 401 or 404 from a batch (the viewer's way). */
  private trouble: (status: number) => void = () => undefined

  /** Who is told of a 401 or 404 from a batch. */
  onTrouble(to: (status: number) => void): void {
    this.trouble = to
  }

  constructor(
    readonly copyId: string,
    private readonly send: Send,
    private readonly now: () => number = Date.now,
  ) {
    this.queue = new OpQueue(
      copyId,
      send,
      {
        onSaved: (annotations, settled) => {
          this.onSaved(annotations, settled)
        },
        onRejected: (rejections) => {
          this.onRejected(rejections)
        },
        onChange: () => {
          this.changed()
        },
        onTrouble: (status) => {
          this.trouble(status)
        },
      },
      now,
    )
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  version = (): number => this.snapshot

  private changed(): void {
    this.snapshot += 1
    for (const listener of this.listeners) listener()
  }

  /** The copy's list, once: the marks placed in it. */
  load(mine: readonly MarkAnswer[]): void {
    if (this.loaded) return
    this.loaded = true
    for (const a of mine) {
      const mark = markOf(a)
      if (!mark) continue
      this.saved.set(mark.id, mark)
      if (!this.local.has(mark.id)) this.local.set(mark.id, mark)
    }
    this.changed()
  }

  /** The marks shown, by page then in the order they were made (ids are time-ordered). */
  marks(): Mark[] {
    return [...this.local.values()].sort((a, b) => a.page - b.page || a.id.localeCompare(b.id))
  }

  get(id: string): Mark | undefined {
    return this.local.get(id)
  }

  stateOf(id: string): MarkState {
    if (this.refused.has(id)) return 'rejected'
    if (!this.queue.has(id)) return 'saved'
    return this.queue.failing ? 'unsaved' : 'saving'
  }

  codeOf(id: string): string | undefined {
    return this.refused.get(id)
  }

  /** A new mark on [page] of this copy: shown at once, then created. */
  create(mark: Omit<Mark, 'id' | 'shared' | 'audience'> & { id?: string }): string {
    const id = mark.id ?? this.newId()
    const made: Mark = { ...mark, id, shared: false, audience: PRIVATE }
    this.local.set(id, made)
    this.queue.push({
      kind: 'CREATE',
      annotationId: id,
      copyId: this.copyId,
      page: made.page,
      type: made.type,
      colour: made.colour,
      ...(made.rects ? { rects: made.rects } : {}),
      ...(made.point ? { point: made.point } : {}),
      ...(made.strokes ? { strokes: made.strokes } : {}),
      ...(made.text ? { text: made.text } : {}),
      ...(made.quote ? { quote: made.quote } : {}),
    })
    return id
  }

  /** A mark's id, made here (a UUIDv7, as the operations' ids). */
  newId(): string {
    return uuidv7(this.now())
  }

  /** Changes [id]: shown at once, then sent. An empty text clears it. */
  update(id: string, patch: MarkPatch): void {
    const mark = this.local.get(id)
    if (!mark) return
    const next: Mark = { ...mark, ...patch }
    if (patch.text !== undefined && !patch.text) next.text = undefined
    this.local.set(id, next)
    this.queue.push({
      kind: 'UPDATE',
      annotationId: id,
      ...(patch.colour ? { colour: patch.colour } : {}),
      ...(patch.point ? { point: patch.point } : {}),
      ...(patch.strokes ? { strokes: patch.strokes } : {}),
      ...(patch.text !== undefined ? { text: patch.text } : {}),
    })
  }

  /**
   * Shares [id] with [audience] (the whole audience; empty stops sharing), sent at once with the queue's clock and
   * device, so the share dialog can say a refusal. Only a mark the server has as shown is shared (the card offers Share
   * once nothing of it waits). 401 and 404 go the viewer's way.
   */
  async share(id: string, audience: Audience): Promise<ShareResult> {
    const mark = this.local.get(id)
    if (!mark) return { status: 'REJECTED', code: 'UNKNOWN_ANNOTATION' }
    const op: Op = {
      kind: 'SHARE',
      annotationId: id,
      audience: { members: audience.members, secretary: audience.secretary },
      opId: uuidv7(this.now()),
      clock: this.queue.tick(),
      device: this.queue.device,
    }
    let answer
    try {
      answer = await this.send(this.copyId, [op])
    } catch (error) {
      const status = (error as { status?: unknown } | null)?.status
      if (status === 401 || status === 404) this.trouble(status)
      if (status === 400 || status === 422) return { status: 'REJECTED', code: refusalOf(error) }
      return { status: 'UNSENT' }
    }
    const result = (answer.results ?? []).find((r) => r.opId === op.opId)
    if (result?.status === 'REJECTED') return { status: 'REJECTED', code: result.code ?? 'BODY' }
    const shared = audience.members.length > 0 || audience.secretary
    const now = this.local.get(id)
    if (now)
      this.local.set(id, {
        ...now,
        shared,
        audience: { members: [...audience.members], secretary: audience.secretary },
      })
    const saved = this.saved.get(id)
    if (saved)
      this.saved.set(id, {
        ...saved,
        shared,
        audience: { members: [...audience.members], secretary: audience.secretary },
      })
    this.changed()
    return { status: 'APPLIED' }
  }

  /** Deletes [id] (its words go for good: lead's Q2). A mark never saved just goes. */
  remove(id: string): void {
    const mark = this.local.get(id)
    if (!mark) return
    this.local.delete(id)
    if (this.refused.has(id) && !this.saved.has(id)) {
      this.refused.delete(id)
      this.changed()
      return
    }
    this.refused.delete(id)
    this.queue.push({ kind: 'DELETE', annotationId: id })
  }

  /** A refused mark put away: back to what the server has, or gone when it never had it. */
  discard(id: string): void {
    this.refused.delete(id)
    this.queue.drop(id)
    const saved = this.saved.get(id)
    if (saved) this.local.set(id, saved)
    else this.local.delete(id)
    this.changed()
  }

  private onSaved(annotations: AnnotationResponse[], settled: ReadonlySet<string>): void {
    for (const a of annotations) {
      if (!a.id) continue
      const mark = markOf(a)
      if (mark) this.saved.set(a.id, mark)
      else this.saved.delete(a.id)
      // Shown as the server has it once nothing of it waits; a deleted one is already gone here.
      if (!settled.has(a.id)) continue
      if (mark && this.local.has(a.id)) this.local.set(a.id, mark)
    }
  }

  private onRejected(rejections: Rejection[]): void {
    for (const r of rejections) {
      // A refused delete: the mark comes back as the server has it, refused.
      if (r.kind === 'DELETE') {
        const saved = this.saved.get(r.annotationId)
        if (saved && !this.local.has(r.annotationId)) this.local.set(r.annotationId, saved)
      }
      if (this.local.has(r.annotationId)) this.refused.set(r.annotationId, r.code)
    }
    this.changed()
  }
}

/** What the viewer reads of the copy's marks. */
export interface Annotations {
  store: MarkStore
  /** The list has been read (the tools wait for it). */
  ready: boolean
  /** The list could not be read. */
  failed: boolean
  marks: Mark[]
  /** Notes shared with the reader, placed in this copy (current copy only; read again every minute). */
  shared: SharedMark[]
  elsewhere: AnnotationElsewhereResponse[]
  /** Something waits that could not be sent: "Not saved yet. We will keep trying." */
  failing: boolean
  /** Reads the list again (it could not be read). */
  retry: () => void
}

/** Keeps [store]'s queue going while its document is open: stopped as it closes, sent again when back online. */
export function useSending(store: MarkStore, troubleTo: RefObject<(status: number) => void>): void {
  useEffect(() => {
    store.onTrouble((status) => {
      troubleTo.current(status)
    })
  }, [store, troubleTo])
  useEffect(() => {
    // Started here, as it is stopped in the cleanup (StrictMode runs the pair once more on the same store).
    store.queue.resume()
    const online = () => {
      store.queue.retryNow()
    }
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('online', online)
      store.queue.stop()
    }
  }, [store])
}

/** The shared notes are read again this often while the current copy is open (design §4: a withdrawal within 60 s). */
export const SHARED_POLL_MS = 60_000

/**
 * The reader's marks in copy [copyId] of [meetingId]: the list read once, then kept here with every change sent
 * through the queue; on the [current] copy the list is read again every minute for the notes shared with the reader.
 * [onTrouble] gets a 401 or 404 from the list or a batch (the viewer's way: signed out, or the copy no longer
 * available).
 */
export function useAnnotations(
  meetingId: string,
  copyId: string,
  current: boolean,
  onTrouble: (status: number) => void,
): Annotations {
  const troubleTo = useRef(onTrouble)
  useEffect(() => {
    troubleTo.current = onTrouble
  })
  const store = useMemo(
    () =>
      new MarkStore(copyId, async (copy, ops) => {
        const { data } = await applyBookAnnotationOps({
          path: { meetingId },
          body: { copyId: copy, ops },
          throwOnError: true,
        })
        return data
      }),
    [meetingId, copyId],
  )
  useSending(store, troubleTo)
  const list = useQuery({
    ...listBookAnnotationsOptions({ path: { meetingId }, query: { copy: copyId } }),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: current ? SHARED_POLL_MS : false,
  })
  const status = (list.error as { status?: unknown } | null)?.status
  useEffect(() => {
    if (status === 401 || status === 404) troubleTo.current(status)
  }, [status, troubleTo])
  const mine = list.data?.mine
  useEffect(() => {
    if (mine) store.load(mine)
  }, [mine, store])
  useSyncExternalStore(store.subscribe, store.version)
  const sharedList = list.data?.shared
  const shared = useMemo(
    () => (sharedList ?? []).map(sharedOf).filter((m): m is SharedMark => m !== undefined),
    [sharedList],
  )
  return {
    store,
    ready: store.loaded,
    // A later read that fails keeps what was read (the next minute tries again).
    failed: list.isError && !store.loaded,
    marks: store.marks(),
    shared,
    elsewhere: list.data?.elsewhere ?? [],
    failing: store.queue.failing && store.queue.pending().length > 0,
    retry: () => {
      void list.refetch()
    },
  }
}
