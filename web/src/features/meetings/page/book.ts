import { useQuery } from '@tanstack/react-query'
import { getBookChangesOptions, getBookStatusOptions } from '@/api/generated/@tanstack/react-query.gen'
import { getBookAs, getBookContent } from '@/api/generated/sdk.gen'
import type { BookStatusResponse, BookVersionResponse } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import type { Opening } from '@/components/doc-viewer/DocViewer'

/**
 * The board book's reads on the meeting page (Phase 5 E01 T5, design §6): the officers' status, asked again every 2 s
 * while the book is being planned or compiled or its readers' copies are being made (E02 T4), every 15 s while it
 * waits for papers to convert, and not otherwise.
 */
export const POLL_BUSY_MS = 2_000
export const POLL_WAITING_MS = 15_000

export type BookState = NonNullable<BookStatusResponse['state']>
export type CopiesState = NonNullable<BookStatusResponse['copiesState']>

/**
 * How often to ask again in [state] with the copies in [copies]: 2 s while planning, compiling or making copies, 15 s
 * while waiting, else never.
 */
export function pollEvery(state: BookState | undefined, copies?: CopiesState): number | false {
  if (state === 'PLANNING' || state === 'COMPILING' || copies === 'MAKING') return POLL_BUSY_MS
  if (state === 'WAITING') return POLL_WAITING_MS
  return false
}

/**
 * The meeting's board book for its officers. A 404 (not an officer of this meeting: the server decides) is not an
 * error to show: the panel is simply not there.
 */
export function useBookStatus(meetingId: string, enabled: boolean) {
  return useQuery({
    ...getBookStatusOptions({ path: { meetingId } }),
    enabled,
    refetchInterval: (query) => pollEvery(query.state.data?.state, query.state.data?.copiesState),
  })
}

/**
 * What changed in [revision] (E02 T4): who got a new version of their book and the lines that changed for them, read
 * once the officer opens "What changed" (and again for a later revision).
 */
export function useBookChanges(meetingId: string, revision: number, enabled: boolean) {
  return useQuery({ ...getBookChangesOptions({ path: { meetingId }, query: { revision } }), enabled })
}

/** Whether a failed read is the server's "not yours to see". */
export function notFound(error: unknown): boolean {
  return isProblem(error) && error.status === 404
}

/**
 * The version "Open the book" opens: the officer's own book once they may open it; without one of their own (an
 * officer outside the audience), the first they may open (the most read).
 */
export function openable(status: BookStatusResponse): BookVersionResponse | undefined {
  const books = status.books ?? []
  if (status.myBookId) return books.find((b) => b.bookId === status.myBookId && b.mayOpen)
  return books.find((b) => b.mayOpen)
}

/** The version the panel describes: the officer's own, else the one "Open the book" opens, else the first. */
export function described(status: BookStatusResponse): BookVersionResponse | undefined {
  const books = status.books ?? []
  return books.find((b) => b.bookId === status.myBookId) ?? openable(status) ?? books[0]
}

/** A book's bytes, read in ranges by the viewer; [as] when it is someone's book now (the audit names them). */
export function bookUrl(meetingId: string, bookId: string, as?: string): string {
  const base = `/api/v1/meetings/${encodeURIComponent(meetingId)}/book/books/${encodeURIComponent(bookId)}/content`
  return as ? `${base}?${new URLSearchParams({ as }).toString()}` : base
}

/**
 * The officers' book without a reader's name (no watermark) asks for a fresh step-up on every read (PR #409 M4): a
 * one-byte read the server does not audit as an open, made through [withStepUp] before the viewer opens it. False when
 * the officer cancelled the step-up (the panel stays as it was); any other answer is the viewer's to say.
 */
export async function confirmBook(
  withStepUp: <T>(call: () => Promise<T>) => Promise<T>,
  meetingId: string,
  bookId: string,
  as?: string,
): Promise<boolean> {
  try {
    await withStepUp(() =>
      getBookContent({
        path: { meetingId, bookId },
        ...(as ? { query: { as } } : {}),
        headers: { Range: 'bytes=0-0' },
        parseAs: 'blob',
        throwOnError: true,
      }),
    )
    return true
  } catch (error) {
    return problemType(error) !== PROBLEM.stepUpRequired
  }
}

/** A reader's copy of their book (E02): the book marked with their name, read in ranges by the viewer. */
export function copyUrl(meetingId: string, copyId: string): string {
  return `/api/v1/meetings/${encodeURIComponent(meetingId)}/book/copies/${encodeURIComponent(copyId)}/content`
}

/** What the viewer opened as someone: their copy (marked with their name) or, while it is not made, their book. */
export type OpenedAs = 'copy' | 'book'

/** How long to wait before asking again for someone's book that is not ready yet. */
const MAKING_S = 5

/**
 * Someone's book now, for the viewer: asked for each time (a late declaration changes it at once), then opened: their
 * copy once it is READY (E02 T4: what they read, their name on every page), else their book "as" them once READY;
 * while it is planned or compiled, "being compiled" and asked again; FAILED is said as such; a refusal (403
 * `RECUSED`, 404, 422 `NOT_IN_AUDIENCE`) is "not available". [opened] learns which of the two was opened. Their book
 * (no watermark) opens only once [confirm] says so (the step-up, M4); when it does not, the answer never comes (the
 * viewer is being closed).
 */
export function openAs(
  meetingId: string,
  userId: string,
  opened?: (what: OpenedAs) => void,
  confirm?: (bookId: string) => Promise<boolean>,
): () => Promise<Opening> {
  return async () => {
    try {
      const { data } = await getBookAs({ path: { meetingId, userId }, throwOnError: true })
      if (data.state === 'READY' && data.copy?.state === 'READY' && data.copy.copyId) {
        opened?.('copy')
        return { state: 'ready', url: copyUrl(meetingId, data.copy.copyId) }
      }
      if (data.state === 'READY' && data.bookId) {
        if (confirm && !(await confirm(data.bookId))) return await new Promise<Opening>(() => undefined)
        opened?.('book')
        return { state: 'ready', url: bookUrl(meetingId, data.bookId, userId) }
      }
      if (data.state === 'FAILED') return { state: 'failed' }
      return { state: 'making', seconds: MAKING_S }
    } catch (error) {
      if (isProblem(error) && error.status !== undefined && error.status < 500) return { state: 'notAvailable' }
      return { state: 'failed' }
    }
  }
}
