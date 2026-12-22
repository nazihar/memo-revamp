import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'
import type { FailedReason } from './doc-viewer-messages'

// The worker comes from our own origin as a module (no blob: or eval under the CSP; ADR-0045), shared with the memo
// pages' PdfViewer.
GlobalWorkerOptions.workerPort ??= new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), {
  type: 'module',
})

/**
 * Where a use's bytes are (DocViewer's `open`):
 * - `ready`: at [url], read with HTTP ranges;
 * - `making`: being made; asked again after [seconds] (the server's `Retry-After`), [record] when it is the record;
 * - `notReady`: still being prepared, with Try again (a paper's 409 `PAPER_NOT_READY`);
 * - `notAvailable`: 403 or 404;
 * - `failed`: anything else, [reason] when the server said why in words of its own.
 */
export type Opening =
  | { state: 'ready'; url: string }
  | { state: 'making'; seconds?: number; record?: boolean }
  | { state: 'notReady' }
  | { state: 'notAvailable' }
  | { state: 'failed'; reason?: FailedReason }

/** What the viewer has: still asking, an answer that is not the PDF, or the PDF loaded. */
export type Loaded =
  { state: 'asking' } | Exclude<Opening, { state: 'ready' }> | { state: 'ready'; pdf: PDFDocumentProxy }

/**
 * The documents still being destroyed. PDF.js shares one worker per port and refuses a new document on it while an
 * earlier one's `destroy()` is pending ("Please remember to await …destroy()"): a viewer that swaps one document
 * for another in the same commit (the book viewer's versions) waits for these first.
 */
let destroying: Promise<unknown> = Promise.resolve()

/** When the server gives no `Retry-After`, ask again after this long; never wait longer than the most. */
export const DEFAULT_RETRY_S = 10
export const MAX_RETRY_S = 30

/** How long to wait before asking again: [seconds] within 1 and [MAX_RETRY_S], or [DEFAULT_RETRY_S] without it. */
export function waitOf(seconds: number | undefined): number {
  return seconds !== undefined && Number.isFinite(seconds) && seconds > 0
    ? Math.min(Math.max(seconds, 1), MAX_RETRY_S)
    : DEFAULT_RETRY_S
}

/** The HTTP status PDF.js failed with, if it was one. */
export function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}

/** A refusal of PDF.js's request, as an [Opening]: 403 and 404 not available, 409 not ready, else failed. */
function refused(status: number | undefined): Exclude<Opening, { state: 'ready' }> {
  if (status === 403 || status === 404) return { state: 'notAvailable' }
  if (status === 409) return { state: 'notReady' }
  return { state: 'failed' }
}

/**
 * Opens a document (redesign E09 T3, R7): asks [open] where the bytes are, asks again after its `Retry-After` while it
 * is being made (stopping when the viewer closes), then loads the PDF with PDF.js. PDF.js reads only what the pages in
 * view need, through HTTP ranges: no auto-fetch, no streaming of the whole file. No scripting, XFA or WebAssembly (the
 * CSP has no `unsafe-eval` or `wasm-unsafe-eval`). A new [attempt] starts again (Try again). [onLoaded] runs once the
 * PDF has loaded (the agenda's "Opened" tick).
 */
export function usePdfDocument(open: () => Promise<Opening>, attempt: number, onLoaded?: () => void): Loaded {
  // Kept with the attempt it answers, so Try again reads as asking at once.
  const [answer, setAnswer] = useState<{ attempt: number; loaded: Loaded }>({ attempt, loaded: { state: 'asking' } })
  const latest = useRef({ open, onLoaded })
  useEffect(() => {
    latest.current = { open, onLoaded }
  })

  useEffect(() => {
    const run = {
      cancelled: false,
      timer: undefined as ReturnType<typeof setTimeout> | undefined,
      destroy: undefined as (() => Promise<void>) | undefined,
    }
    // A function, so the check is made again after each await.
    const cancelled = () => run.cancelled
    const settle = (loaded: Loaded) => {
      if (!cancelled()) setAnswer({ attempt, loaded })
    }
    const ask = async () => {
      let opening: Opening
      try {
        opening = await latest.current.open()
      } catch {
        opening = { state: 'failed' }
      }
      if (cancelled()) return
      if (opening.state === 'making') {
        settle(opening)
        run.timer = setTimeout(() => void ask(), waitOf(opening.seconds) * 1000)
        return
      }
      if (opening.state !== 'ready') {
        settle(opening)
        return
      }
      await destroying
      if (cancelled()) return
      try {
        const task = getDocument({
          url: opening.url,
          disableAutoFetch: true,
          disableStream: true,
          useWasm: false,
          enableXfa: false,
          isOffscreenCanvasSupported: false,
        })
        run.destroy = () => task.destroy()
        const pdf = await task.promise
        if (cancelled()) return
        settle({ state: 'ready', pdf })
        latest.current.onLoaded?.()
      } catch (error: unknown) {
        settle(refused(statusOf(error)))
      }
    }
    void ask()
    return () => {
      run.cancelled = true
      if (run.timer) clearTimeout(run.timer)
      if (run.destroy) destroying = Promise.allSettled([destroying, run.destroy()])
    }
  }, [attempt])

  return answer.attempt === attempt ? answer.loaded : { state: 'asking' }
}
