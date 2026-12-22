import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getMeetingAttendanceOptions, getMeetingAttendanceQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { setMeetingItemInProgress } from '@/api/generated/sdk.gen'
import type { AttendanceResponse, MeetingResponse, MemberAgendaResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { newIdempotencyKey } from '@/lib/idempotency'
import { useLiveInterval } from '@/lib/live/live'
import { refreshAttendance } from '../attendance/words'
import { useFreshStatus } from '@/features/voting/data'
import { liveItems, LiveAgendaContext, scrollToItem, type LiveAgenda } from './live-agenda'
import { lvm, lvmv } from './messages'

/** How often the item in progress is read while the channel is not live: the register's interval (flow Y1). */
const FALLBACK_MS = 15_000

/** The keys that scroll the page when nothing that takes them has the focus. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])

function takesKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName) ||
    target.closest('[role="dialog"],[role="menu"],[role="listbox"],[role="tablist"]') !== null
  )
}

/** One sentence for a refused move other than `PROGRESS_MOVED`. */
function refusalWords(intl: IntlShape, problem: unknown): string {
  if (isProblem(problem)) {
    if (problem.reason === 'NOT_PRESENTER') return intl.formatMessage(lvm.NOT_PRESENTER)
    if (problem.reason === 'WRONG_STATE') return intl.formatMessage(lvm.WRONG_STATE)
  }
  return intl.formatMessage(lvm.failed)
}

/**
 * The live meeting on the meeting page (Phase 5 E07 T6, design §9 L1, L2; board B8), while it is in progress and the
 * latest agenda is shown: the item in progress from the register (read again on `meeting.progress`, or every 15 seconds
 * while not live), who presents, the presenter's moves with `If-Match` (a move after someone else's is refused, never
 * lost), and following for members: when the item moves, the page goes to it and a polite live region says it; focus
 * never moves. Following pauses when the member scrolls (wheel, touch, the scrolling keys) or opens a paper ([paperOpen]).
 */
export function LiveMeetingProvider({
  meeting: m,
  agenda,
  paperOpen,
  children,
}: {
  meeting: MeetingResponse
  agenda: MemberAgendaResponse
  paperOpen: boolean
  children: ReactNode
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const path = useMemo(() => ({ path: { meetingId: m.id } }), [m.id])
  const refetchInterval = useLiveInterval(FALLBACK_MS, m.id)
  const register = useQuery({ ...getMeetingAttendanceOptions(path), refetchInterval })
  // The meeting ended meanwhile (the register says so first): the page reads it again and stops being live.
  useFreshStatus(m, register.data?.status)
  const current = register.data?.itemInProgress ?? null
  // The server's rule (`canPresent`): a secretary, `forums.manage`, or the chair presiding (a vice-chair while no chair is
  // recorded present).
  const presenter = m.canManage || register.data?.canPresent === true
  // In what capacity (the server's): a vice-chair who is an officer because no chair is in office reads as a vice-chair.
  const presentingAs = register.data?.presentingAs
  const presidingRecused = !presenter && register.data?.presidingRecused === true
  const items = useMemo(() => liveItems(intl, agenda), [intl, agenda])

  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [stale, setStale] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const [mySeq, setMySeq] = useState<number>()
  const seq = current?.seq ?? 0

  const move = useCallback(
    async (itemId: string): Promise<boolean> => {
      if (sending.current) return false
      sending.current = true
      setBusy(true)
      setRefusal(undefined)
      try {
        const { data } = await setMeetingItemInProgress({
          ...path,
          headers: { 'Idempotency-Key': newIdempotencyKey(), 'If-Match': `"${String(seq)}"` },
          body: { itemId },
          throwOnError: true,
        })
        setMySeq(data.seq)
        setStale(false)
        queryClient.setQueryData<AttendanceResponse>(getMeetingAttendanceQueryKey(path), (old) =>
          old ? { ...old, itemInProgress: data } : old,
        )
        await refreshAttendance(queryClient)
        return true
      } catch (problem) {
        // The register is read again first, so the notice names the move that won and the strip shows its item.
        await refreshAttendance(queryClient)
        const moved = isProblem(problem) && problem.reason === 'PROGRESS_MOVED'
        setStale(moved)
        if (!moved) setRefusal(refusalWords(intl, problem))
        return false
      } finally {
        sending.current = false
        setBusy(false)
      }
    },
    [intl, path, queryClient, seq],
  )

  // Following (members): on by default, paused by the member's own scrolling or a paper opened.
  const follower = !presenter
  const [following, setFollowing] = useState(!paperOpen)
  // A paper opened pauses it (state adjusted while rendering, as React advises for a change of a prop).
  const [paperWas, setPaperWas] = useState(paperOpen)
  if (paperOpen !== paperWas) {
    setPaperWas(paperOpen)
    if (paperOpen) setFollowing(false)
  }
  useEffect(() => {
    if (!follower || !following) return undefined
    const pause = () => {
      setFollowing(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key) && !takesKeys(event.target)) pause()
    }
    window.addEventListener('wheel', pause, { passive: true })
    window.addEventListener('touchmove', pause, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('wheel', pause)
      window.removeEventListener('touchmove', pause)
      window.removeEventListener('keydown', onKey)
    }
  }, [follower, following])

  // When the item moves: the live region says it (everyone), and a member following is taken to it. The first item read
  // (the page opening) is neither said nor scrolled to.
  const itemId = current?.itemId ?? null
  const [shown, setShown] = useState<{ itemId: string | null; moves: number }>()
  if (register.data !== undefined && shown?.itemId !== itemId) {
    setShown({ itemId, moves: shown === undefined || itemId === null ? (shown?.moves ?? 0) : shown.moves + 1 })
  }
  const said = shown && shown.moves > 0 ? items.find((i) => i.id === shown.itemId) : undefined
  const announced = said ? intl.formatMessage(lvmv.announce, { item: said.ref, title: said.title }) : ''
  const follows = useRef(false)
  useEffect(() => {
    follows.current = follower && following
  }, [follower, following])
  useEffect(() => {
    if (shown?.itemId && shown.moves > 0 && follows.current) scrollToItem(shown.itemId)
  }, [shown])

  const goToCurrent = useCallback(() => {
    setFollowing(true)
    if (!itemId) return
    // Focus goes to the item ("Go to it" leaves with the chip), without a second jump.
    const element = scrollToItem(itemId)
    element?.focus({ preventScroll: true })
  }, [itemId])

  const value = useMemo<LiveAgenda>(
    () => ({
      meetingId: m.id,
      timeZone: m.timeZone,
      items,
      current,
      presenter,
      chairing: presentingAs === 'CHAIR' || presentingAs === 'VICE_CHAIR' ? presentingAs : null,
      presidingRecused,
      movedHere: mySeq !== undefined && current?.seq === mySeq,
      busy,
      stale,
      refusal,
      move,
      following,
      setFollowing,
      goToCurrent,
    }),
    [
      m.id,
      m.timeZone,
      items,
      current,
      presenter,
      presentingAs,
      presidingRecused,
      mySeq,
      busy,
      stale,
      refusal,
      move,
      following,
      goToCurrent,
    ],
  )
  return (
    <LiveAgendaContext.Provider value={value}>
      {children}
      <p role="status" aria-live="polite" className="sr-only">
        {announced}
      </p>
    </LiveAgendaContext.Provider>
  )
}
