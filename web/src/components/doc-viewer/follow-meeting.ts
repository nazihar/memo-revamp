import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { BookLineResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { useCurrentItem } from '@/lib/live/current-item'

/** The item in progress as the reader's book sees it. */
export interface FollowNow {
  itemId: string
  /** Its number on the reader's agenda (an item hidden from them keeps its number, never its title: ADR-0062). */
  number: string | undefined
  /** Its pages in the copy; none when the copy does not carry it with papers: "not in your book". */
  pages: { first: number; last: number } | undefined
}

/** The follow as the viewer shows it: the chip, and where the reader's own moves and pages are told. */
export interface BookFollow {
  now: FollowNow | undefined
  following: boolean
  /** A move of the reader's own (a bookmark, a search result, a What changed line, a tool, a version): pause. */
  ownMove: () => void
  /** The page shown now: one outside the item's pages pauses (a page turn or a scroll beyond it). */
  onPage: (page: number) => void
  /** Go to it: to the item in progress, following again. */
  goToIt: () => void
}

/** Where the follow is (design §7): following moves the pages with the meeting; paused waits for Go to it. */
export interface FollowState {
  following: boolean
  /** The item in progress last seen, with its `seq`: a move back to an earlier item is a move too. */
  seen?: { itemId: string; seq: number } | undefined
}

/** A new answer of the item in progress: whether it changed, and whether the pages move (following, in the book). */
export function followOnItem(
  state: FollowState,
  item: { itemId: string; seq: number } | null,
  inBook: boolean,
): { state: FollowState; move: boolean; changed: boolean } {
  if (!item) return { state: { following: state.following }, move: false, changed: state.seen !== undefined }
  const changed = state.seen?.itemId !== item.itemId || state.seen.seq !== item.seq
  if (!changed) return { state, move: false, changed: false }
  return { state: { ...state, seen: item }, move: state.following && inBook, changed: true }
}

/** A move of the reader's own: following pauses. */
export function followPaused(state: FollowState): FollowState {
  return state.following ? { ...state, following: false } : state
}

/** Go to it: following resumes. */
export function followResumed(state: FollowState): FollowState {
  return state.following ? state : { ...state, following: true }
}

/** The pages of [itemId] in a copy's items map: its first page to the page before the next line's first page. */
export function pagesOf(lines: readonly BookLineResponse[], itemId: string, pages: number): FollowNow['pages'] {
  const line = lines.find((l) => l.itemId === itemId)
  if (!line?.firstPage) return undefined
  const first = line.firstPage
  const after = lines.map((l) => l.firstPage ?? 0).filter((p) => p > first)
  return { first, last: after.length ? Math.min(...after) - 1 : Math.max(pages, first) }
}

function numberIn(items: readonly MemberItemResponse[], id: string): string | undefined {
  for (const item of items) {
    if (item.id === id) return item.number ?? undefined
    const inner = numberIn(item.subItems, id)
    if (inner) return inner
  }
  return undefined
}

/** How long the follow's own move may take to reach the item before a page outside it counts as the reader's. */
const ARRIVING_MS = 2_000

/**
 * The book follows the meeting (Phase 5 E08 T5, design §7, lead's decision L4), over E07's item in progress
 * (`useCurrentItem`), while [copy] is the reader's current copy of a meeting under way ([live]):
 * - following, a new item moves the pages to its first page ([goTo], the viewer's `goToItem`); focus never moves;
 * - an item the copy does not carry (hidden from the reader, or without papers) is shown by its number only, and the
 *   pages stay;
 * - a move of the reader's own pauses it; Go to it moves to the item in progress and follows again.
 * [startFollowing] is false when the viewer opened at a place of the reader's choosing (an item or a page).
 */
export function useFollowMeeting(
  meetingId: string,
  copy: { pages: number; current: boolean; items: readonly BookLineResponse[] } | undefined,
  options: { live: boolean; startFollowing: boolean; goTo: (itemId: string) => void },
): BookFollow {
  const { live, startFollowing, goTo } = options
  const on = live && Boolean(copy?.current)
  const current = useCurrentItem(meetingId, on)
  const agenda = useQuery({ ...getMeetingAgendaOptions({ path: { meetingId } }), enabled: on, retry: false })
  const [state, setState] = useState<FollowState>({ following: startFollowing })
  // The follow's own move under way (since when; 0 before its first move, while the copy opens following): the
  // pages it passes on the way are not the reader's.
  const arriving = useRef<number | undefined>(startFollowing ? 0 : undefined)

  const item = on && copy ? (current.data ?? null) : null
  const now: FollowNow | undefined =
    item && copy
      ? {
          itemId: item.itemId,
          number:
            copy.items.find((l) => l.itemId === item.itemId)?.number ??
            (agenda.data
              ? numberIn(
                  agenda.data.sections.flatMap((s) => s.items),
                  item.itemId,
                )
              : undefined),
          pages: pagesOf(copy.items, item.itemId, copy.pages),
        }
      : undefined

  const move = useCallback(
    (itemId: string) => {
      arriving.current = Date.now()
      goTo(itemId)
    },
    [goTo],
  )

  // Read in the effect below, which runs on a new item only.
  const latest = useRef({ state, move })
  useEffect(() => {
    latest.current = { state, move }
  })
  const itemId = item?.itemId
  const seq = item?.seq
  const inBook = Boolean(now?.pages)
  useEffect(() => {
    const { state: before, move: moveTo } = latest.current
    const next = followOnItem(before, itemId !== undefined && seq !== undefined ? { itemId, seq } : null, inBook)
    if (!next.changed) return
    latest.current = { ...latest.current, state: next.state }
    setState(next.state)
    if (next.move && itemId) moveTo(itemId)
  }, [itemId, seq, inBook])

  const ownMove = useCallback(() => {
    arriving.current = undefined
    setState(followPaused)
  }, [])

  const range = now?.pages
  const first = range?.first
  const last = range?.last
  const following = state.following
  const nowId = now?.itemId
  const onPage = useCallback(
    (page: number) => {
      if (!following || first === undefined || last === undefined) return
      // A new item the follow has not acted on yet (its effect runs after the viewer's): its move is still to come.
      if (latest.current.state.seen?.itemId !== nowId) return
      const inside = page >= first && page <= last
      if (arriving.current !== undefined) {
        // The follow's own move is under way: its first pages are not the reader's.
        if (inside || (arriving.current > 0 && Date.now() - arriving.current > ARRIVING_MS))
          arriving.current = undefined
        return
      }
      if (!inside) setState(followPaused)
    },
    [following, first, last, nowId],
  )

  const goToIt = useCallback(() => {
    setState(followResumed)
    if (nowId && inBook) move(nowId)
  }, [move, nowId, inBook])

  return { now, following, ownMove, onPage, goToIt }
}
