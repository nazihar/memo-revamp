import { useQuery } from '@tanstack/react-query'
import { getBookStatusOptions } from '@/api/generated/@tanstack/react-query.gen'
import { getBookAs } from '@/api/generated/sdk.gen'
import type { BookStatusResponse, BookVersionResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import type { Opening } from '@/components/doc-viewer/DocViewer'

/**
 * The board book's reads on the meeting page (Phase 5 E01 T5, design §6): the officers' status, asked again every 2 s
 * while the book is being planned or compiled and every 15 s while it waits for papers to convert, and not otherwise.
 */
export const POLL_BUSY_MS = 2_000
export const POLL_WAITING_MS = 15_000

export type BookState = NonNullable<BookStatusResponse['state']>

/** How often to ask again in [state]: 2 s while planning or compiling, 15 s while waiting, else never. */
export function pollEvery(state: BookState | undefined): number | false {
  if (state === 'PLANNING' || state === 'COMPILING') return POLL_BUSY_MS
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
    refetchInterval: (query) => pollEvery(query.state.data?.state),
  })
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

/** How long to wait before asking again for someone's book that is not ready yet. */
const MAKING_S = 5

/**
 * Someone's book now, for the viewer: asked for each time (a late declaration changes it at once), then opened "as"
 * them once READY; while it is planned or compiled, "being compiled" and asked again; FAILED is said as such; a
 * refusal (403 `RECUSED`, 404, 422 `NOT_IN_AUDIENCE`) is "not available".
 */
export function openAs(meetingId: string, userId: string): () => Promise<Opening> {
  return async () => {
    try {
      const { data } = await getBookAs({ path: { meetingId, userId }, throwOnError: true })
      if (data.state === 'READY' && data.bookId) return { state: 'ready', url: bookUrl(meetingId, data.bookId, userId) }
      if (data.state === 'FAILED') return { state: 'failed' }
      return { state: 'making', seconds: MAKING_S }
    } catch (error) {
      if (isProblem(error) && error.status !== undefined && error.status < 500) return { state: 'notAvailable' }
      return { state: 'failed' }
    }
  }
}
