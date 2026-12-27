import { useQuery } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getBookCopyOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CopyDetailResponse, MyBookResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { isProblem } from '@/api/http'
import { BookViewer, type BookCopy, type BookVersion, type BookView } from '@/components/doc-viewer/BookViewer'
import { useFollowMeeting } from '@/components/doc-viewer/follow-meeting'
import { signalSessionEnded, useSessionEnded } from '@/components/shell/signed-out'
import { meetingName } from '../shared'
import { copyUrl } from './book'
import {
  ASK_MS,
  PREPARING_MS,
  policyOf,
  registerViewer,
  served,
  useBookViewer,
  useMyBook,
  viewerGone,
  type BookPlace,
} from './my-book'
import { MY_COPY } from './search'

/** A copy's detail as the viewer shows it, read from [mine] or the copy's own detail. */
function bookCopy(meetingId: string, detail: CopyDetailResponse): BookCopy | undefined {
  if (!detail.copyId) return undefined
  return {
    meetingId,
    copyId: detail.copyId,
    revision: detail.revision ?? 0,
    pages: detail.pages ?? 0,
    issuedAt: detail.issuedAt,
    code: detail.code,
    current: detail.current ?? false,
    items: detail.items ?? [],
    changes: detail.changes,
    url: copyUrl(meetingId, detail.copyId),
  }
}

/** The versions menu: the current copy, then the earlier ones still served, newest first. */
function versionsOf(mine: MyBookResponse | undefined): BookVersion[] {
  if (!mine) return []
  const current: BookVersion[] =
    mine.state === 'READY' && mine.copy?.copyId
      ? [{ copyId: mine.copy.copyId, revision: mine.copy.revision ?? 0, issuedAt: mine.copy.issuedAt, current: true }]
      : []
  const earlier = (mine.versions ?? [])
    .filter((v): v is typeof v & { copyId: string } => Boolean(v.copyId))
    .map((v) => ({ copyId: v.copyId, revision: v.revision ?? 0, issuedAt: v.issuedAt, current: false }))
  return [...current, ...earlier]
}

/**
 * The reader's own copy of the meeting's board book in the book viewer (Phase 5 E03 T5, design §1.3 and §4), opened by
 * the address: `?copy=mine` (the card's Open the book, the officers' panel, the "book ready" notice) or `?copy={id}`
 * (an earlier version), at `&item=` or `&page=`, with `&panel=`. It asks `mine` as it opens, every 10 s while the copy is
 * being prepared and every 60 s while it is open, but not once the book is closed after idling or says it is no longer
 * available, so an unattended screen does not keep the session alive.
 * - The copy opened stays until the reader opens another: a newer current copy is offered, never swapped in.
 * - A copy no longer served to the reader (a late declaration, a restriction) closes: "no longer available". The 60 s
 *   ask finds it, and so does a page that cannot be read (the server refused a range), which asks at once.
 * - A 401 `session-ended` (from any of these asks, or a range) clears the book; the app then says "You were signed out".
 * Loaded with the meeting page only when the address opens it, in a chunk of its own with the viewer.
 */
export default function MyBook({ meeting }: { meeting: CommitteeMeeting }) {
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  const viewer = useBookViewer()
  const target = search.copy ?? MY_COPY
  const ended = useSessionEnded()
  const [idle, setIdle] = useState(false)
  // The copy opened for `mine`: kept until the reader opens another (never swapped under them).
  const [pinned, setPinned] = useState<CopyDetailResponse>()
  // "No longer available" stops the asking too: an unattended screen does not keep the session alive.
  const [stopped, setStopped] = useState(false)

  const wantsCurrent = target === MY_COPY
  // Read when the query decides when to ask again (outside rendering): what was shown as of the last render.
  const shownNow = useRef<{ copyId?: string | undefined; pinned: boolean; gone: boolean }>({
    pinned: false,
    gone: false,
  })
  const mine = useMyBook(meeting.id, {
    every:
      idle || ended || stopped
        ? false
        : (answer) => {
            const now = shownNow.current
            if (now.gone) return false
            return wantsCurrent && !now.pinned && answer?.state === 'PREPARING' ? PREPARING_MS : ASK_MS
          },
  })
  const data = mine.data
  // An earlier version (or a copy that is no longer current) asked for by its id.
  const ownDetail = !wantsCurrent && data?.state === 'READY' && data.copy?.copyId === target ? data.copy : undefined
  const detail = useQuery({
    ...getBookCopyOptions({ path: { meetingId: meeting.id, copyId: target } }),
    enabled: !wantsCurrent && Boolean(data) && !ownDetail && !idle && !ended,
    staleTime: Infinity,
    retry: false,
  })

  // `mine` READY: pin its copy the first time (and after Open it, Open it again).
  if (wantsCurrent && !pinned && !idle && data?.state === 'READY' && data.copy) setPinned(data.copy)

  const shown: CopyDetailResponse | undefined = wantsCurrent ? pinned : (ownDetail ?? detail.data)
  // Each answer of `mine` says whether the copy shown is still served to the reader.
  const gone = Boolean(data && shown?.copyId && !served(data, shown.copyId))
  useEffect(() => {
    shownNow.current = { copyId: shown?.copyId, pinned: Boolean(pinned), gone }
  })
  const refused = isProblem(mine.error) && mine.error.status === 404
  const detailRefused = isProblem(detail.error) && (detail.error.status === 404 || detail.error.status === 403)

  const copy = useMemo(() => (shown ? bookCopy(meeting.id, shown) : undefined), [meeting.id, shown])
  const view: BookView = useMemo(() => {
    if (ended) return { state: 'signedOut' }
    if (idle) return { state: 'idle', revision: copy?.revision }
    if (gone || refused || detailRefused) return { state: 'notAvailable' }
    if (copy) return { state: 'reading', copy }
    if (mine.isError || detail.isError) return { state: 'failed' }
    if (!data) return { state: 'opening' }
    if (wantsCurrent) {
      if (data.state === 'NONE') return { state: 'notAvailable' }
      if (data.state === 'PREPARING') return { state: 'preparing' }
    }
    return { state: 'opening' }
  }, [ended, idle, gone, refused, detailRefused, copy, mine.isError, detail.isError, data, wantsCurrent])
  if ((view.state === 'notAvailable') !== stopped) setStopped(view.state === 'notAvailable')

  // Where to go: the address's item or page, then each goToItem or goToPage (E07) while it is open.
  const [at, setAt] = useState<BookPlace>(() => ({
    ...(search.item ? { item: search.item } : {}),
    ...(search.page ? { page: search.page } : {}),
  }))
  const asked = useRef({ item: search.item, page: search.page })
  useEffect(() => {
    if (asked.current.item === search.item && asked.current.page === search.page) return
    asked.current = { item: search.item, page: search.page }
    setAt({ ...(search.item ? { item: search.item } : {}), ...(search.page ? { page: search.page } : {}) })
  }, [search.item, search.page])
  useEffect(
    () =>
      registerViewer({
        goToItem: (item) => {
          setAt({ item })
        },
        goToPage: (page) => {
          setAt({ page })
        },
      }),
    [],
  )
  // The book follows the meeting while it is under way (E08 T5, design §7): from the start, unless the reader opened it
  // at a place of their own (an item or a page from the address).
  const followTo = useCallback((item: string) => {
    setAt({ item })
  }, [])
  // Opened before the meeting started, it starts paused (review N4): the start must not jump away from the page being
  // read; the chip offers Go to it.
  const [startFollowing] = useState(() => !search.item && !search.page && meeting.status === 'IN_PROGRESS')
  const follow = useFollowMeeting(meeting.id, copy, {
    live: meeting.status === 'IN_PROGRESS',
    startFollowing,
    goTo: followTo,
  })

  // The address lost the book (the browser's Back): closing again starts afresh.
  useEffect(() => viewerGone, [])

  const current = data?.state === 'READY' ? data.copy : undefined
  const newer =
    wantsCurrent && pinned && current?.copyId && current.copyId !== pinned.copyId ? current.revision : undefined
  const policy = policyOf(data)

  const onTrouble = useCallback(
    (status: number | undefined) => {
      if (status === 401) {
        signalSessionEnded()
        return
      }
      // Withdrawn, or something else: `mine` says which, at once.
      void mine.refetch()
    },
    [mine],
  )

  return (
    <BookViewer
      meeting={meetingName(meeting)}
      committee={meeting.forumName}
      view={view}
      versions={versionsOf(data)}
      newer={newer}
      currentRevision={current?.revision}
      members={policy.members}
      idleMinutes={policy.idleMinutes}
      at={at}
      panel={search.panel}
      onVersion={(version) => {
        setAt({})
        if (version.current) {
          setPinned(current ?? undefined)
          viewer.open({ copy: MY_COPY })
        } else {
          viewer.open({ copy: version.copyId })
        }
      }}
      onOpenNewer={() => {
        setAt({})
        setPinned(current ?? undefined)
      }}
      onIdle={() => {
        setIdle(true)
      }}
      onOpenAgain={() => {
        setIdle(false)
        if (wantsCurrent) setPinned(undefined)
        void mine.refetch()
      }}
      onTryAgain={() => {
        void mine.refetch()
        if (!wantsCurrent) void detail.refetch()
      }}
      onTrouble={onTrouble}
      onClose={viewer.close}
      follow={meeting.status === 'IN_PROGRESS' ? follow : undefined}
    />
  )
}
