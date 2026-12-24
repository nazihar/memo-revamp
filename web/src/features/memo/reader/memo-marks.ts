import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { listMemoMarksOptions } from '@/api/generated/@tanstack/react-query.gen'
import { applyMemoMarkOps } from '@/api/generated/sdk.gen'
import type { MemoMarkOpRequest, MemoMarkView, NoteEntryView, SentCommentView } from '@/api/generated/types.gen'
import type { FramePoint, FrameRect } from '@/components/doc-viewer/annotate/frame'
import type { Op } from '@/components/doc-viewer/annotate/queue'
import {
  MarkStore,
  useSending,
  type Annotations,
  type MarkAnswer,
  type SharedMark,
} from '@/components/doc-viewer/annotate/use-annotations'

/**
 * The reader's own marks on a memo's document (feature updates, item 2). They are kept as a board book's are (the same
 * store and queue: shown at once, then sent), on the memo's own endpoints: a mark belongs to the version it was made on,
 * nobody else is ever given it, and there is no sharing. What is sent with a decision or a note is a copy.
 */

/** The server's mark in the shape the store reads. */
export function answerOf(mark: MemoMarkView): MarkAnswer {
  return {
    id: mark.id,
    type: mark.type,
    page: mark.page,
    colour: mark.colour,
    deleted: mark.deleted,
    ...(mark.body
      ? {
          body: {
            rects: mark.body.rects ?? null,
            point: mark.body.point ?? null,
            strokes: mark.body.strokes ?? null,
            text: mark.body.text ?? null,
            quote: mark.body.quote ?? null,
          },
        }
      : {}),
    sent: mark.sent,
    updatedAt: mark.updatedAt,
  }
}

/** One of the queue's operations as the memo's endpoint takes it: the document is a version, not a copy. */
export function opOf({ annotationId, copyId, ...op }: Op): MemoMarkOpRequest {
  return {
    ...(op as Omit<MemoMarkOpRequest, 'markId'>),
    markId: annotationId,
    ...(copyId ? { versionId: copyId } : {}),
  }
}

/** A sent comment as somebody else's mark on the page: read only. */
export function commentMark(comment: SentCommentView, by: NoteEntryView): SharedMark {
  return {
    id: comment.id,
    type: comment.type,
    page: comment.page,
    colour: comment.colour,
    rects: (comment.rects ?? undefined) as FrameRect[] | undefined,
    point: (comment.point ?? undefined) as FramePoint | undefined,
    text: comment.text,
    quote: comment.quote ?? undefined,
    author: by.author,
    updatedAt: by.createdAt,
  }
}

/** The marks on another version, for the panel's way there. */
export interface Elsewhere {
  versionId: string
  number: number
  count: number
}

/**
 * The reader's marks on version [versionId] of memo [memoId]'s document, and how many they have on its other versions.
 * [comment] is the sent comment the page was opened at. [onTrouble] gets a 401 or 404: signed out, or the memo is no
 * longer the reader's.
 */
export function useMemoMarks(
  memoId: string,
  versionId: string,
  comment: SharedMark | undefined,
  onTrouble: (status: number) => void,
): { notes: Annotations; others: Elsewhere[] } {
  const troubleTo = useRef(onTrouble)
  useEffect(() => {
    troubleTo.current = onTrouble
  })
  const store = useMemo(
    () =>
      new MarkStore(versionId, async (_, ops) => {
        const { data } = await applyMemoMarkOps({
          path: { id: memoId },
          body: { ops: ops.map(opOf) },
          throwOnError: true,
        })
        return { results: data.results, annotations: data.marks.map(answerOf) }
      }),
    [memoId, versionId],
  )
  useSending(store, troubleTo)
  const list = useQuery({
    ...listMemoMarksOptions({ path: { id: memoId } }),
    // The page keeps its own state from here on; it starts from what the server has now, never from an earlier read.
    staleTime: Infinity,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
  })
  const status = (list.error as { status?: unknown } | null)?.status
  useEffect(() => {
    if (status === 401 || status === 404) troubleTo.current(status)
  }, [status])
  const read = list.isFetchedAfterMount ? list.data?.marks : undefined
  useEffect(() => {
    if (read) store.load(read.filter((m) => m.versionId === versionId).map(answerOf))
  }, [read, store, versionId])
  useSyncExternalStore(store.subscribe, store.version)

  const others = useMemo(() => {
    const found = new Map<string, Elsewhere>()
    for (const m of read ?? []) {
      if (m.versionId === versionId) continue
      const had = found.get(m.versionId)
      found.set(m.versionId, { versionId: m.versionId, number: m.version, count: (had?.count ?? 0) + 1 })
    }
    return [...found.values()].sort((a, b) => b.number - a.number)
  }, [read, versionId])
  const shared = useMemo(() => (comment ? [comment] : []), [comment])
  return {
    others,
    notes: {
      store,
      ready: store.loaded,
      failed: list.isError && !store.loaded,
      marks: store.marks(),
      shared,
      elsewhere: [],
      failing: store.queue.failing && store.queue.pending().length > 0,
      retry: () => {
        void list.refetch()
      },
    },
  }
}
