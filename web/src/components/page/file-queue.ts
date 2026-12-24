import type { UploadAnswer } from '@/api/upload'
import { isProblem } from '@/api/http'
import { newIdempotencyKey } from '@/lib/idempotency'

/** Uploads in flight at once: the server takes 30 a minute from one person. */
export const PARALLEL = 3
/** How often a file waits for the upload limit before it is handed back to the person. */
const MAX_WAITS = 10
const DEFAULT_WAIT_SECONDS = 10

/** Why a file never left the browser. */
export type LocalRefusal = 'tooLarge' | 'wrongType' | 'noRoom' | 'empty'

export type QueuedState =
  /** Its turn has not come, or the upload limit asks for a moment. */
  | { kind: 'waiting' }
  | { kind: 'sending'; percent: number }
  /** All sent: the server scans it, and the page puts it where it belongs. */
  | { kind: 'checking' }
  /** Refused for good, before sending ([local]) or by the server ([reason]). */
  | { kind: 'refused'; local?: LocalRefusal; reason?: string | undefined }
  /** Did not get through: "Try again" sends it once more with the same key. */
  | { kind: 'failed' }

export interface QueuedFile {
  key: string
  file: File
  state: QueuedState
}

export interface QueueSnapshot {
  /** The files that still need a line: those added are in the page's own list. */
  files: readonly QueuedFile[]
  /** Of the files chosen since the queue was last at rest, how many were added. */
  added: number
  chosen: number
  /** Files waiting, being sent or checked. */
  active: number
  /** The file added last, to announce it. */
  last?: string | undefined
}

export interface Uploaded {
  fileId: string
  versionId: string
  name?: string
}

/** How the page's own step after an upload ended: a sentence when the file cannot be used. */
export type Placed = { refused: string } | undefined

export interface QueueHandlers {
  send: (file: File, idempotencyKey: string, onProgress: (percent: number) => void) => Promise<UploadAnswer>
  /**
   * Puts an uploaded file where it belongs, one file at a time. A sentence refuses it; a thrown error leaves it to be
   * tried again, without sending it a second time.
   */
  place: (uploaded: Uploaded, file: File) => Promise<Placed> | Placed
  /** Waits [ms] (tests replace it). */
  wait?: (ms: number) => Promise<void>
}

export interface QueueLimits {
  /** Extensions and media types, as the file input takes them. */
  accept: string
  maxBytes: number
  /** How many more files the page can take, without those in the queue. */
  room: number
}

/** Whether the browser would offer [file] for [accept]; the server looks inside and is the judge. */
export function accepted(file: Pick<File, 'name' | 'type'>, accept: string): boolean {
  const name = file.name.toLowerCase()
  const parts = accept
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
  return (
    parts.length === 0 ||
    parts.some((part) =>
      part.startsWith('.')
        ? name.endsWith(part)
        : part.endsWith('/*')
          ? file.type.startsWith(part.slice(0, -1))
          : file.type.toLowerCase() === part,
    )
  )
}

interface Entry extends QueuedFile {
  idempotencyKey: string
  /** Sent already; only [QueueHandlers.place] is left. */
  uploaded?: Uploaded
  waits: number
}

/**
 * The files of one upload control (owner's update 27): [PARALLEL] at a time, each on its own, so a refusal never stops the
 * others. What cannot be sent is refused at once. The upload limit pauses the queue for as long as the server says. It
 * knows nothing of React: the control subscribes to its snapshots.
 */
export class FileQueue {
  private entries: Entry[] = []
  private added = 0
  private chosen = 0
  private last?: string
  private sending = 0
  private paused = false
  private stopped = false
  private next = 0
  private placing: Promise<unknown> = Promise.resolve()
  private state: QueueSnapshot = { files: [], added: 0, chosen: 0, active: 0 }
  private readonly listeners = new Set<() => void>()
  private handlers: QueueHandlers

  constructor(handlers: QueueHandlers) {
    this.handlers = handlers
  }

  /** From now on, files go through [handlers]: the page's list has changed. */
  use(handlers: QueueHandlers): void {
    this.handlers = handlers
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): QueueSnapshot => this.state

  /** Takes the files chosen or dropped; earlier refusals are cleared. */
  add(files: readonly File[], limits: QueueLimits): void {
    if (files.length === 0) return
    this.stopped = false
    this.entries = this.entries.filter((e) => e.state.kind !== 'refused')
    if (this.entries.length === 0) {
      this.added = 0
      this.chosen = 0
    }
    let room = limits.room - this.entries.length
    this.chosen += files.length
    for (const file of files) {
      const local: LocalRefusal | undefined = !accepted(file, limits.accept)
        ? 'wrongType'
        : file.size > limits.maxBytes
          ? 'tooLarge'
          : file.size === 0
            ? 'empty'
            : room <= 0
              ? 'noRoom'
              : undefined
      if (!local) room -= 1
      this.next += 1
      this.entries.push({
        key: String(this.next),
        file,
        idempotencyKey: newIdempotencyKey(),
        waits: 0,
        state: local ? { kind: 'refused', local } : { kind: 'waiting' },
      })
    }
    this.fill()
  }

  /** Sends a file that did not get through once more; one the server has already is not sent again. */
  retry(key: string): void {
    const entry = this.entries.find((e) => e.key === key)
    if (entry?.state.kind !== 'failed') return
    entry.state = { kind: 'waiting' }
    entry.waits = 0
    this.stopped = false
    this.fill()
  }

  /** Takes a refused or failed file off the list. */
  dismiss(key: string): void {
    this.entries = this.entries.filter(
      (e) => e.key !== key || (e.state.kind !== 'refused' && e.state.kind !== 'failed'),
    )
    this.emit()
  }

  /** Starts no further upload: the page they were for is gone. */
  stop(): void {
    this.stopped = true
    this.entries = this.entries.filter((e) => e.state.kind !== 'waiting')
    this.emit()
  }

  private emit() {
    const active = this.entries.filter((e) => ['waiting', 'sending', 'checking'].includes(e.state.kind)).length
    this.state = {
      files: this.entries.map(({ key, file, state }) => ({ key, file, state })),
      added: this.added,
      chosen: this.chosen,
      active,
      last: this.last,
    }
    for (const listener of this.listeners) listener()
  }

  private fill() {
    while (!this.stopped && !this.paused && this.sending < PARALLEL) {
      const entry = this.entries.find((e) => e.state.kind === 'waiting')
      if (!entry) break
      this.sending += 1
      entry.state = entry.uploaded ? { kind: 'checking' } : { kind: 'sending', percent: 0 }
      void this.run(entry).finally(() => {
        this.sending -= 1
        this.fill()
      })
    }
    this.emit()
  }

  private set(entry: Entry, state: QueuedState) {
    entry.state = state
    this.emit()
  }

  private async run(entry: Entry) {
    try {
      const uploaded = entry.uploaded ?? (await this.upload(entry))
      if (!uploaded) return
      entry.uploaded = uploaded
      this.set(entry, { kind: 'checking' })
      // One after the other: a page's list has one version, which each file that joins it changes.
      const placed = this.placing.then(() => this.handlers.place(uploaded, entry.file))
      this.placing = placed.catch(() => undefined)
      const refused = await placed
      if (refused) {
        entry.state = { kind: 'refused', reason: refused.refused }
        return
      }
      this.added += 1
      this.last = entry.file.name
      this.entries = this.entries.filter((e) => e !== entry)
    } catch {
      entry.state = { kind: 'failed' }
    }
  }

  /** The uploaded file, or nothing when [entry] now says why not. */
  private async upload(entry: Entry): Promise<Uploaded | undefined> {
    const answer = await this.handlers.send(entry.file, entry.idempotencyKey, (percent) => {
      this.set(entry, percent < 100 ? { kind: 'sending', percent } : { kind: 'checking' })
    })
    if (answer.ok) return answer.body as Uploaded
    if (answer.status === 429 && entry.waits < MAX_WAITS) {
      entry.waits += 1
      entry.state = { kind: 'waiting' }
      this.pause(answer.retryAfter ?? DEFAULT_WAIT_SECONDS)
    } else if (answer.status >= 500 || answer.status === 401 || answer.status === 429) {
      entry.state = { kind: 'failed' }
    } else {
      entry.state = { kind: 'refused', reason: isProblem(answer.body) ? answer.body.detail : undefined }
    }
    return undefined
  }

  private pause(seconds: number) {
    if (this.paused) return
    this.paused = true
    const wait = this.handlers.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
    void wait(Math.max(1, seconds) * 1000).then(() => {
      this.paused = false
      this.fill()
    })
  }
}
