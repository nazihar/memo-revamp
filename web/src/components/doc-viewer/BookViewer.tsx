import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Clock,
  Download,
  FileDiff,
  History,
  Info,
  ListTree,
  Lock,
  MessageSquareText,
  Minus,
  PenLine,
  Plus,
  Printer,
  Search,
  StickyNote,
  Highlighter,
  Timer,
} from 'lucide-react'
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useIntl } from 'react-intl'
import { useMutation } from '@tanstack/react-query'
import { printBookCopyMutation } from '@/api/generated/@tanstack/react-query.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import type { Refusal } from '@/components/ui/form'
import { ToastContext } from '@/components/ui/toast-context'
import { Dialog } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useClosable } from '@/features/meetings/page/closable'
import { bkv } from '@/features/meetings/page/book-messages'
import { placeOf, type BookPlace } from '@/features/meetings/page/my-book'
import type { BookPanelName } from '@/features/meetings/page/search'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { NotPrintableDialog, PreparingDialog, PrintDialog, PrintOut, type PrintRange } from './book-print'
import { SearchPanel } from './book-search'
import {
  BOOK_PRINTING,
  downloadName,
  downloadUrl,
  emptyPrint,
  itemAt,
  markable,
  NO_SEARCH,
  preparePages,
  type BookSearch,
} from './book-tools'
import { bp, bpv, bs, bv, bvv, issuedOn } from './book-viewer-messages'
import { FollowChip } from './FollowChip'
import type { BookFollow } from './follow-meeting'
import { AboutPanel, BookmarksPanel, ChangesPanel, PanelFrame, type BookCopy, type Members } from './book-viewer-panels'
import { dv, dvPage, wordsOf } from './doc-viewer-messages'
import type { OutlineEntry } from './DocOutline'
import type { GoTo } from './DocPages'
import { PageViews } from './page-views'
import type { AnnotateApi, PrintNotes } from './annotate/Annotate'
import { an } from './annotate/annotate-messages'
import { useIdle } from './use-idle'
import { fold } from './search-marks'
import { typing, useZoomKeys, zoomIn, zoomOut, ZOOM_MAX, ZOOM_MIN, type Zoom } from './zoom'

export type { BookCopy } from './book-viewer-panels'

// PDF.js and the pages load with the first viewer opened, in a chunk of their own (NFR P5).
const DocPages = lazy(() => import('./DocPages'))
// The reader's marks (Phase 5 E04 T5): their tools, layer and Notes panel, in a chunk of their own as the book opens.
const Annotate = lazy(() => import('./annotate/Annotate'))

/** A version of the reader's book the versions menu offers. */
export interface BookVersion {
  copyId: string
  revision: number
  issuedAt?: string | undefined
  current: boolean
}

/**
 * What the viewer shows (design §1.3): asking, the copy being prepared, the copy, closed after idling, no longer
 * available, signed out, or a read that failed (with Try again).
 */
export type BookView =
  | { state: 'opening' | 'preparing' | 'notAvailable' | 'signedOut' | 'failed' }
  | { state: 'idle'; revision?: number | undefined }
  | { state: 'reading'; copy: BookCopy }

export interface BookViewerProps {
  /** The meeting's name for the title ("MCC 12/2026"). */
  meeting: string
  /** The committee's name, for "Printing is turned off for the {committee}." */
  committee: string
  view: BookView
  /** The versions menu: the reader's current copy and the earlier ones still served, newest first. */
  versions: BookVersion[]
  /** A newer current copy's revision, while the reader reads the one that was current (never swapped under them). */
  newer?: number | undefined
  /** The current copy's revision, for an earlier version's notice. */
  currentRevision?: number | undefined
  members: Members
  idleMinutes: number
  /** Where to go in the copy: a new object moves the pages there (the address, or `goToItem`). */
  at: BookPlace
  /** The panel open at first (the address); on desktop Bookmarks otherwise. */
  panel?: BookPanelName | undefined
  onVersion: (version: BookVersion) => void
  onOpenNewer: () => void
  onIdle: () => void
  onOpenAgain: () => void
  onTryAgain: () => void
  /** A page could not be read (a range refused), with the HTTP status when there was one. */
  onTrouble: (status: number | undefined) => void
  onClose: () => void
  /** The book following the meeting (E08 T5): its chip in the bar, told of the reader's own moves and pages. */
  follow?: BookFollow | undefined
}

type Panel = BookPanelName | 'none'

/** The print dialogs over the viewer: Print from your book, or "This book cannot be printed". */
type PrintStep = 'none' | 'print' | 'notAllowed'

/** How soon after the reader used the pages a new page shown is their own move (E08 T5). */
const READER_MOVE_MS = 1_500

/** The HTTP status a failed read or draw carried, if it had one (PDF.js's errors and the API's problems). */
function statusIn(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}

/**
 * The reader's board book viewer (Phase 5 E03 T5, boards B2 and B5): the whole window, as the document viewer, on the
 * reader's own watermarked copy.
 * - The bar: Back to the meeting, "Board book · {meeting} · revision n" with the versions menu, Bookmarks, What
 *   changed, "n / m", zoom and About this copy; on phones Back and ⋯ (More) over the title and "n / m".
 * - Panels beside the pages on desktop (one at a time; Bookmarks open at first), bottom sheets on phones. Escape closes
 *   the panel first, then the viewer.
 * - A newer copy is offered in a bar ("A new version of your book is ready (revision 3)"), never swapped in; an earlier
 *   version says so with the way back to the current one.
 * - After [idleMinutes] without input (or the tab hidden that long) the book is closed: PDF.js's document destroyed,
 *   its canvases and text layers gone ("The book was closed after 15 minutes without use.", Open it again).
 * - No longer available, being prepared, signed out and a failed read in words; nothing of the book stays on screen.
 * - Search (E03 T6, board B3): a panel of its own; F or Ctrl+F opens it; a result moves the pages there and the words
 *   are marked on the pages.
 * - Print and Download by the meeting's policy, on the reader's current copy only (board B4): Print records the print,
 *   draws the pages into a print-only container, opens the browser's print dialog and empties the container. Ctrl+P
 *   opens Print, or says the book cannot be printed. The browser's own print never prints the pages (`book-print.css`).
 */
export function BookViewer(props: BookViewerProps) {
  const { meeting, committee, view, versions, newer, currentRevision, members, idleMinutes, at, onClose, follow } =
    props
  const intl = useIntl()
  const phone = usePhone()
  const terms = useTerms()
  const dialog = useClosable(onClose)
  const words = wordsOf.myBook
  const column = useRef<HTMLDivElement>(null)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const attach = useCallback((element: HTMLDivElement | null) => {
    column.current = element
    setScroller(element)
  }, [])
  const copy = view.state === 'reading' ? view.copy : undefined
  const reading = Boolean(copy)
  // Opened while the copy still loads (`?copy=mine`), the dialog has no pages to focus first (E10 C26): the focus goes
  // to them once they are there, if it is still on the body or on the dialog itself; not when the reader has moved it
  // to a control meanwhile, nor when it is outside the viewer. Two frames on, after the dialog's focus manager has
  // taken the focus back to itself (as `Annotate`'s focusBack waits).
  const pagesFocused = useRef(false)
  useEffect(() => {
    if (!scroller) {
      pagesFocused.current = false
      return
    }
    if (pagesFocused.current) return
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        pagesFocused.current = true
        const active = document.activeElement
        const popup = scroller.closest('[role="dialog"]')
        if (!active || active === document.body || (popup !== null && active === popup)) scroller.focus()
      })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [scroller])
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [fit, setFit] = useState(1)
  const [shownAt, setShownAt] = useState<{ page: number; pages: number }>()
  const scale = zoom === 'fit' ? fit : zoom
  const panelId = useId()
  const [panel, setPanel] = useState<Panel>(props.panel ?? (phone ? 'none' : 'bookmarks'))
  const [outline, setOutline] = useState<{ entries: OutlineEntry[]; goTo: GoTo }>()
  const onOutline = useCallback((entries: OutlineEntry[], goTo: GoTo) => {
    setOutline({ entries, goTo })
  }, [])
  const jumpTo = useRef<((page: number) => void) | undefined>(undefined)
  const toast = useContext(ToastContext)

  // Annotations (E04 T5): the pages drawn now, and where the lazy chunk draws its tools, cards and Notes panel.
  const [pageViews] = useState(() => new PageViews())
  const annotate = useRef<AnnotateApi | undefined>(undefined)
  const [annotating, setAnnotating] = useState(false)
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null)
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null)
  const [notesSlot, setNotesSlot] = useState<HTMLDivElement | null>(null)
  const [bandSlot, setBandSlot] = useState<HTMLDivElement | null>(null)
  // The book opened at the Notes panel from its address (a share notice links there, E04 T6).
  const [notesFromLink] = useState(props.panel === 'notes')

  // Search (E03 T6): what was asked and found, kept while the copy is open; the words marked while it is shown.
  const [search, setSearch] = useState<BookSearch>(NO_SEARCH)
  const [marking, setMarking] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const marked = markable(search)
  const marks = useMemo(() => (marking && marked ? fold(marked) : undefined), [marking, marked])

  // Print (E03 T6): the dialogs, the pages being prepared, and where they are drawn.
  const [printStep, setPrintStep] = useState<PrintStep>('none')
  const [preparing, setPreparing] = useState<{ label: string; done: number; total: number }>()
  const draw = useRef<((page: number) => Promise<string>) | undefined>(undefined)
  const printOut = useRef<HTMLDivElement>(null)
  const stopPreparing = useRef<AbortController | undefined>(undefined)
  const finishPrint = useRef<(() => void) | undefined>(undefined)
  const recordPrint = useMutation(printBookCopyMutation())
  // Try again on a copy whose PDF could not be loaded: a new attempt loads it afresh (as DocViewer does).
  const [attempt, setAttempt] = useState(0)
  // The copy whose PDF has loaded: Print is offered (and recorded) only once its pages can be drawn.
  const [opened, setOpened] = useState<string>()
  const printable = Boolean(copy?.current) && members !== 'READ_ONLY'
  const mayPrint = printable && opened !== undefined && opened === copy?.copyId
  const mayDownload = Boolean(copy?.current) && members === 'PRINT_AND_DOWNLOAD'
  // A dialog over the viewer has the keys (Escape, F, Ctrl+P, the zoom keys) while it is open: the print's, or one of
  // the annotations' (Share, Download with my notes, a note that cannot be shared, Delete's confirmation).
  const covered = printStep !== 'none' || preparing !== undefined
  const coveredNow = useRef(covered)
  useEffect(() => {
    coveredNow.current = covered
  })
  const coveredByAny = useCallback(() => coveredNow.current || annotate.current?.covers() === true, [])
  useZoomKeys(scale, setZoom, coveredByAny)

  // A new copy opens afresh: its own pages, outline, place and search; nothing of a print is kept.
  const copyId = copy?.copyId
  const [seenCopy, setSeenCopy] = useState(copyId)
  if (seenCopy !== copyId) {
    setSeenCopy(copyId)
    setShownAt(undefined)
    setOutline(undefined)
    setSearch(NO_SEARCH)
    setMarking(false)
    setPrintStep('none')
    setPreparing(undefined)
    setAnnotating(false)
    setAttempt(0)
    setOpened(undefined)
  }
  useEffect(
    () => () => {
      stopPreparing.current?.abort()
      finishPrint.current?.()
      emptyPrint(printOut.current)
    },
    [copyId],
  )

  // The place asked for: the first page DocPages shows, then each new place asked while it is open.
  const latestCopy = useRef(copy)
  useEffect(() => {
    latestCopy.current = copy
  })
  const start = useMemo(() => (copy ? placeOf(copy, at) : undefined), [copy, at])
  useEffect(() => {
    const now = latestCopy.current
    if (!now) return
    const place = placeOf(now, at)
    jumpTo.current?.(place.page)
  }, [at])
  // The page shown, told to the follow (E08 T5): a page outside the item in progress is the reader's own move, when the
  // reader has just used the pages (a wheel, a touch, a key, a press); pages that settle as they draw are not.
  const usedAt = useRef(0)
  useEffect(() => {
    if (!scroller) return undefined
    const used = () => {
      usedAt.current = Date.now()
    }
    const kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
    for (const kind of kinds) scroller.addEventListener(kind, used, { passive: true })
    return () => {
      for (const kind of kinds) scroller.removeEventListener(kind, used)
    }
  }, [scroller])
  const shownPage = shownAt?.page
  const followPage = follow?.onPage
  useEffect(() => {
    if (shownPage !== undefined && Date.now() - usedAt.current < READER_MOVE_MS) followPage?.(shownPage)
  }, [shownPage, followPage])
  const ownMove = follow?.ownMove

  // An item without papers in this copy is said (the pages go to the contents).
  const said = start?.noPapers !== undefined ? intl.formatMessage(bvv.noPapers, { number: start.noPapers }) : ''

  useIdle(
    idleMinutes,
    view.state !== 'idle' && view.state !== 'notAvailable' && view.state !== 'signedOut',
    props.onIdle,
  )

  const toPages = () => {
    column.current?.focus()
  }
  // The reader closed the panel: the search's marks go with the Search panel (its results stay for next time).
  const hidePanel = () => {
    setPanel('none')
    setMarking(false)
  }
  const closePanel = () => {
    hidePanel()
    if (phone) toPages()
  }
  const toggle = (which: BookPanelName) => {
    if (panel === which) {
      hidePanel()
      return
    }
    setPanel(which)
    setMarking(which === 'search')
  }
  const goPage = (page: number) => {
    ownMove?.()
    jumpTo.current?.(page)
    if (phone) setPanel('none')
    toPages()
  }
  // F or Ctrl+F: the Search panel, its field focused (and its words selected when it was open already).
  const openSearch = () => {
    setPanel('search')
    setMarking(true)
    searchInput.current?.focus()
    searchInput.current?.select()
  }
  // Ctrl+P: Print when the copy may be printed, else why not; nothing while its pages are still loading.
  const askPrint = () => {
    if (printable && !mayPrint) return
    setPrintStep(mayPrint ? 'print' : 'notAllowed')
  }
  const keysTo = useRef({ openSearch, askPrint })
  useEffect(() => {
    keysTo.current = { openSearch, askPrint }
  })

  // Escape closes what the annotations have open (a note being written, a card, a tool: E04 T5), then the open panel,
  // before it closes the viewer (not while a menu or a dialog over it has it).
  const panelOpen = reading && panel !== 'none'
  const panelNow = useRef(panelOpen)
  useEffect(() => {
    panelNow.current = panelOpen
  })
  useEffect(() => {
    if (!reading) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || coveredNow.current) return
      const active = document.activeElement
      if (active instanceof Element && active.closest('[role="menu"]')) return
      const marks = annotate.current?.escape() ?? 'none'
      if (marks === 'covered') return
      if (marks === 'none' && !panelNow.current) return
      event.preventDefault()
      event.stopPropagation()
      if (marks === 'handled') return
      setPanel('none')
      setMarking(false)
      column.current?.focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [reading])

  // The viewer's keys while a copy is open: Ctrl+P (or ⌘P) and F or Ctrl+F (or ⌘F); in the capture phase, before the
  // browser's own print and find.
  useEffect(() => {
    if (!reading) return
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const command = (event.ctrlKey || event.metaKey) && !event.altKey
      if (command && key === 'p') {
        event.preventDefault()
        event.stopPropagation()
        if (!coveredByAny()) keysTo.current.askPrint()
        return
      }
      if (key !== 'f' || coveredByAny()) return
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey
      if (!command && !(plain && !typing(event.target))) return
      const active = document.activeElement
      if (plain && active instanceof Element && active.closest('[role="menu"]')) return
      event.preventDefault()
      event.stopPropagation()
      keysTo.current.openSearch()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [reading, coveredByAny])

  // Print: recorded first (the server's 201), then the pages drawn into the print-only container with their progress,
  // then the browser's print dialog; the container is emptied when it closes (or the reader's next input).
  const onPrint = async (range: PrintRange, withNotes: boolean): Promise<Refusal | undefined> => {
    if (!copy) return undefined
    // Recorded only when the pages can be drawn (the PDF loaded), so the record never says printed when nothing could be.
    if (!draw.current) {
      setPrintStep('none')
      return undefined
    }
    try {
      await recordPrint.mutateAsync({
        path: { meetingId: copy.meetingId, copyId: copy.copyId },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: { from: range.from, to: range.to, ...(withNotes ? { withNotes: true } : {}) },
      })
    } catch (error) {
      const status = isProblem(error) ? error.status : undefined
      if (status === 429) return intl.formatMessage(bp.tooMany)
      if (status === 403) return intl.formatMessage(bp.refused)
      if (status === 422) return intl.formatMessage(bpv.range, { pages: copy.pages })
      if (status === 401 || status === 404) {
        setPrintStep('none')
        props.onTrouble(status)
        return undefined
      }
      throw error
    }
    setPrintStep('none')
    // With notes (E04 T6): the reader's marks drawn into each page, and "My notes" last.
    const notes = withNotes ? annotate.current?.printNotes(range.from, range.to) : undefined
    void preparePrint(range, notes)
    return undefined
  }
  const preparePrint = async (range: PrintRange, notes?: PrintNotes) => {
    const out = printOut.current
    const plain = draw.current
    if (!out || !plain) return
    const drawPage = notes ? async (page: number) => notes.decorate(page, await plain(page)) : plain
    const stop = new AbortController()
    stopPreparing.current = stop
    const total = range.to - range.from + 1
    setPreparing({ label: range.label, done: 0, total })
    let ready: boolean
    try {
      ready = await preparePages(out, drawPage, range, stop.signal, (done) => {
        setPreparing((was) => (was ? { ...was, done } : was))
      })
    } catch (error) {
      setPreparing(undefined)
      // Stopped (Cancel, another copy, the book closed or idle): nothing to say.
      if (stop.signal.aborted) return
      const status = statusIn(error)
      if (status === 401 || status === 403 || status === 404) props.onTrouble(status)
      else toast?.show(intl.formatMessage(bp.drawFailed), 'error')
      return
    }
    if (!ready || stop.signal.aborted) return
    const last = notes?.lastPage(out.ownerDocument)
    if (last) out.append(last)
    const html = out.ownerDocument.documentElement
    html.classList.add(BOOK_PRINTING)
    const finish = () => {
      emptyPrint(out)
      window.removeEventListener('afterprint', finish)
      window.removeEventListener('pointerdown', finish, true)
      window.removeEventListener('keydown', finish, true)
      if (finishPrint.current === finish) finishPrint.current = undefined
    }
    finishPrint.current = finish
    window.addEventListener('afterprint', finish)
    window.print()
    setPreparing(undefined)
    // A browser whose print() does not wait for its dialog (and says nothing after it): the reader's next input.
    if (finishPrint.current === finish) {
      window.addEventListener('pointerdown', finish, true)
      window.addEventListener('keydown', finish, true)
    }
  }
  const cancelPreparing = () => {
    stopPreparing.current?.abort()
    setPreparing(undefined)
    emptyPrint(printOut.current)
  }

  // Download (PRINT_AND_DOWNLOAD, current copy): the server's attachment, recorded before it streams.
  const download = () => {
    if (!copy) return
    const name = downloadName(copy.revision)
    const link = document.createElement('a')
    link.href = downloadUrl(copy.meetingId, copy.copyId)
    link.download = name
    link.rel = 'noopener'
    document.body.append(link)
    link.click()
    link.remove()
    toast?.show(intl.formatMessage(bpv.downloading, { file: name }))
  }

  const revision = copy?.revision ?? (view.state === 'idle' ? view.revision : undefined)
  const title =
    revision !== undefined
      ? intl.formatMessage(bvv.title, { meeting, revision })
      : intl.formatMessage(bkv.viewerTitle, { meeting })
  const panelTitles: Record<BookPanelName, string> = {
    bookmarks: intl.formatMessage(dv.contents),
    changes: copy ? intl.formatMessage(bkv.changesTitle, { revision: copy.revision }) : '',
    info: intl.formatMessage(bv.about),
    search: intl.formatMessage(bs.title),
    notes: intl.formatMessage(an.notes),
  }
  const others = versions.filter((v) => v.copyId !== copy?.copyId)

  const counter = shownAt ? (
    <span className="px-1 text-sm whitespace-nowrap text-muted-foreground tabular-nums">
      <span aria-hidden="true">{intl.formatMessage(dvPage.counter, shownAt)}</span>
      <span className="sr-only">{intl.formatMessage(dvPage.page, shownAt)}</span>
    </span>
  ) : null
  // Below 1,536 px the panels' toggles show their icons only (the name stays for assistive technology), so the title
  // and the versions menu keep their room beside the follow chip (E10 T4: at 1,280 px they ran under it).
  const panelButton = (which: BookPanelName, icon: ReactNode, label: string, iconOnly = false) => (
    <Button
      variant="ghost"
      size={iconOnly ? 'icon' : 'default'}
      aria-expanded={panel === which}
      {...(panel === which ? { 'aria-controls': panelId } : {})}
      {...(iconOnly ? { 'aria-label': label } : {})}
      className={cn(panel === which && 'bg-active')}
      onClick={() => {
        toggle(which)
      }}
    >
      {icon}
      {iconOnly ? null : <span className="max-2xl:sr-only">{label}</span>}
    </Button>
  )
  const desktopEnd = copy ? (
    <div className="flex shrink-0 items-center gap-0.5">
      <FollowChip follow={follow} className="me-1.5" />
      {panelButton('bookmarks', <ListTree aria-hidden="true" />, intl.formatMessage(dv.contents))}
      {panelButton('changes', <FileDiff aria-hidden="true" />, intl.formatMessage(bv.whatChanged))}
      {panelButton('search', <Search aria-hidden="true" />, intl.formatMessage(bs.title))}
      {panelButton('notes', <MessageSquareText aria-hidden="true" />, intl.formatMessage(an.notes))}
      <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
      {counter}
      <Button
        variant="ghost"
        size="icon"
        aria-label={intl.formatMessage(dv.zoomOut)}
        disabled={scale <= ZOOM_MIN}
        onClick={() => {
          setZoom(zoomOut(scale))
        }}
      >
        <Minus aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        aria-pressed={zoom === 'fit'}
        onClick={() => {
          setZoom('fit')
        }}
      >
        {intl.formatMessage(dv.fitWidth)}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={intl.formatMessage(dv.zoomIn)}
        disabled={scale >= ZOOM_MAX}
        onClick={() => {
          setZoom(zoomIn(scale))
        }}
      >
        <Plus aria-hidden="true" />
      </Button>
      <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
      {mayPrint ? (
        <Button variant="outline" onClick={askPrint}>
          <Printer aria-hidden="true" />
          {intl.formatMessage(bp.print)}
        </Button>
      ) : null}
      {mayDownload && annotating ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <Download aria-hidden="true" />
            {intl.formatMessage(bp.download)}
            <ChevronDown aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" aria-label={intl.formatMessage(bp.download)} className="w-[300px]">
            <DropdownMenuItem onSelect={download} className="items-start">
              <Download aria-hidden="true" className="mt-0.5" />
              <span className="flex flex-col gap-px">
                <span>{intl.formatMessage(bp.download)}</span>
                <span className="text-xs text-muted-foreground">{intl.formatMessage(bp.downloadAsIssued)}</span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                annotate.current?.downloadWithNotes()
              }}
              className="items-start"
            >
              <MessageSquareText aria-hidden="true" className="mt-0.5" />
              <span className="flex flex-col gap-px">
                <span>{intl.formatMessage(bp.downloadWithNotes)}</span>
                <span className="text-xs text-muted-foreground">{intl.formatMessage(bp.downloadWithNotesHint)}</span>
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : mayDownload ? (
        <Button variant="outline" onClick={download}>
          <Download aria-hidden="true" />
          {intl.formatMessage(bp.download)}
        </Button>
      ) : null}
      {panelButton('info', <Info aria-hidden="true" />, intl.formatMessage(bv.about), true)}
    </div>
  ) : null
  const phoneEnd = copy ? (
    <div className="flex shrink-0 items-center gap-0.5">
      {panelButton('search', <Search aria-hidden="true" />, intl.formatMessage(bs.title), true)}
      {panelButton('notes', <MessageSquareText aria-hidden="true" />, intl.formatMessage(an.notes), true)}
      <ResponsiveMenu label={intl.formatMessage(bv.more)} size="icon">
        {annotating && copy.current ? (
          <>
            <ResponsiveMenuItem
              onSelect={() => {
                annotate.current?.setTool('highlight')
              }}
            >
              <Highlighter aria-hidden="true" />
              {intl.formatMessage(an.highlight)}
            </ResponsiveMenuItem>
            <ResponsiveMenuItem
              onSelect={() => {
                annotate.current?.setTool('note')
              }}
            >
              <StickyNote aria-hidden="true" />
              {intl.formatMessage(an.addNote)}
            </ResponsiveMenuItem>
            <ResponsiveMenuItem
              onSelect={() => {
                annotate.current?.setTool('draw')
              }}
            >
              <PenLine aria-hidden="true" />
              {intl.formatMessage(an.draw)}
            </ResponsiveMenuItem>
            <ResponsiveMenuSeparator />
          </>
        ) : null}
        <ResponsiveMenuItem
          onSelect={() => {
            setPanel('bookmarks')
          }}
        >
          <ListTree aria-hidden="true" />
          {intl.formatMessage(dv.contents)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() => {
            setPanel('changes')
          }}
        >
          <FileDiff aria-hidden="true" />
          {intl.formatMessage(bv.whatChanged)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() => {
            setPanel('info')
          }}
        >
          <Info aria-hidden="true" />
          {intl.formatMessage(bv.about)}
        </ResponsiveMenuItem>
        {others.length ? <ResponsiveMenuSeparator /> : null}
        {others.map((v) => (
          <ResponsiveMenuItem
            key={v.copyId}
            onSelect={() => {
              props.onVersion(v)
            }}
          >
            <History aria-hidden="true" />
            {intl.formatMessage(v.current ? bvv.openCurrent : bvv.openEarlier, { revision: v.revision })}
          </ResponsiveMenuItem>
        ))}
        {mayPrint || mayDownload ? <ResponsiveMenuSeparator /> : null}
        {mayPrint ? (
          <ResponsiveMenuItem onSelect={askPrint}>
            <Printer aria-hidden="true" />
            {intl.formatMessage(bp.print)}
          </ResponsiveMenuItem>
        ) : null}
        {mayDownload ? (
          <ResponsiveMenuItem onSelect={download}>
            <Download aria-hidden="true" />
            {intl.formatMessage(bp.download)}
          </ResponsiveMenuItem>
        ) : null}
        {mayDownload && annotating ? (
          <ResponsiveMenuItem
            onSelect={() => {
              annotate.current?.downloadWithNotes()
            }}
          >
            <MessageSquareText aria-hidden="true" />
            {intl.formatMessage(bp.downloadWithNotes)}
          </ResponsiveMenuItem>
        ) : null}
      </ResponsiveMenu>
    </div>
  ) : null

  const versionsMenu = copy ? (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="shrink-0" />}>
        {intl.formatMessage(copy.current ? bvv.versionCurrent : bvv.versionEarlier, { revision: copy.revision })}
        <ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label={intl.formatMessage(bv.versionsMenu)} className="min-w-64">
        <DropdownMenuRadioGroup
          value={copy.copyId}
          onValueChange={(value) => {
            const chosen = versions.find((v) => v.copyId === value)
            if (chosen && chosen.copyId !== copy.copyId) props.onVersion(chosen)
          }}
        >
          {versions.map((v) => (
            <DropdownMenuRadioItem key={v.copyId} value={v.copyId} className="items-start">
              <span className="flex flex-col gap-px">
                <span>{intl.formatMessage(bvv.versionName, { revision: v.revision })}</span>
                <span className="text-xs text-muted-foreground">
                  {intl.formatMessage(v.current ? bvv.issuedCurrent : bvv.issuedEarlier, {
                    date: issuedOn(intl, v.issuedAt),
                  })}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null

  const notice = (tone: 'info' | 'warn', icon: ReactNode, text: ReactNode, action: ReactNode) => (
    <div
      role="status"
      className={cn(
        'flex shrink-0 gap-x-3 gap-y-2 border-b px-3 py-2 text-sm sm:items-center sm:px-4',
        phone ? 'flex-col items-stretch' : 'items-center',
        tone === 'info'
          ? 'border-info-border bg-info-bg'
          : 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
      )}
    >
      <p className="flex flex-1 items-start gap-2">
        {icon}
        <span>{text}</span>
      </p>
      {action}
    </div>
  )

  const body = (() => {
    if (copy) {
      const panelBody =
        panel === 'bookmarks' ? (
          <BookmarksPanel
            entries={outline?.entries ?? []}
            items={copy.items}
            phone={phone}
            onChoose={(entry) => {
              ownMove?.()
              outline?.goTo(entry)
              if (phone) setPanel('none')
              toPages()
            }}
          />
        ) : panel === 'changes' ? (
          <ChangesPanel changes={copy.changes} phone={phone} onPage={goPage} />
        ) : panel === 'info' ? (
          <AboutPanel copy={copy} members={members} idleMinutes={idleMinutes} />
        ) : panel === 'search' ? (
          <SearchPanel
            key={copy.copyId}
            meetingId={copy.meetingId}
            copyId={copy.copyId}
            search={search}
            onSearch={(next) => {
              setSearch(next)
              setMarking(true)
            }}
            onChoose={(_, page) => {
              setMarking(true)
              ownMove?.()
              jumpTo.current?.(page)
              if (phone) {
                setPanel('none')
                toPages()
              }
            }}
            onTrouble={props.onTrouble}
            input={searchInput}
            phone={phone}
            onHighlight={
              annotating && copy.current
                ? (index) => {
                    const hits = search.result?.hits ?? []
                    const hit = hits[index]
                    if (!hit || !search.asked) return
                    const page = hit.page ?? 1
                    const nth = hits.slice(0, index).filter((h) => (h.page ?? 1) === page).length
                    ownMove?.()
                    jumpTo.current?.(page)
                    annotate.current?.highlightHit(page, search.asked, nth)
                  }
                : undefined
            }
          />
        ) : panel === 'notes' ? (
          <div ref={setNotesSlot} className="contents" />
        ) : null
      const side =
        panel === 'none' ? null : (
          <PanelFrame id={panelId} title={panelTitles[panel]} phone={phone} onClose={closePanel}>
            {panelBody}
          </PanelFrame>
        )
      const pages = (
        <div
          ref={attach}
          role="region"
          aria-label={intl.formatMessage(dv.pages)}
          tabIndex={0}
          className="relative min-h-0 flex-1 overflow-auto bg-muted px-3 py-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
        >
          <Suspense fallback={<p role="status">{intl.formatMessage(words.opening)}</p>}>
            <DocPages
              key={copy.copyId}
              use="myBook"
              open={() => Promise.resolve({ state: 'ready', url: copy.url })}
              attempt={attempt}
              scroller={scroller}
              scale={scale}
              onFit={setFit}
              onAt={setShownAt}
              onOpened={() => {
                setOpened(copy.copyId)
              }}
              onTryAgain={() => {
                setShownAt(undefined)
                setOutline(undefined)
                setOpened(undefined)
                setAttempt((n) => n + 1)
                props.onTryAgain()
              }}
              onOutline={onOutline}
              start={start?.page}
              jumpTo={jumpTo}
              onTrouble={props.onTrouble}
              marks={marks}
              draw={draw}
              views={pageViews}
            />
          </Suspense>
        </div>
      )
      return (
        <>
          {copy.current && !phone ? <div ref={setToolSlot} className="contents" /> : null}
          {copy.current ? <div ref={setBandSlot} className="contents" /> : null}
          {newer !== undefined && copy.current
            ? notice(
                'info',
                <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info-fg" />,
                <>
                  <strong className="font-semibold">{intl.formatMessage(bvv.newer, { revision: newer })}</strong>{' '}
                  <span className="text-text-2">{intl.formatMessage(bv.newerKeeps)}</span>
                </>,
                <Button className="shrink-0" onClick={props.onOpenNewer}>
                  {intl.formatMessage(bv.openIt)}
                </Button>,
              )
            : null}
          {!copy.current
            ? notice(
                'warn',
                <History aria-hidden="true" className="mt-0.5 size-4 shrink-0" />,
                <>
                  <strong className="font-semibold">
                    {currentRevision !== undefined
                      ? intl.formatMessage(bvv.earlier, { revision: copy.revision, current: currentRevision })
                      : intl.formatMessage(bvv.earlierAlone, { revision: copy.revision })}
                  </strong>
                  {members !== 'READ_ONLY' ? <> {intl.formatMessage(bv.earlierNoPrint)}</> : null}
                </>,
                currentRevision !== undefined ? (
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      const current = versions.find((v) => v.current)
                      if (current) props.onVersion(current)
                    }}
                  >
                    {intl.formatMessage(bv.openIt)}
                  </Button>
                ) : null,
              )
            : null}
          <div className="relative flex min-h-0 flex-1">
            {phone ? null : side}
            {pages}
            {phone ? side : null}
            <p aria-live="polite" className="sr-only">
              {said}
            </p>
            <div ref={setOverlay} className="contents" />
          </div>
          <Suspense fallback={null}>
            <Annotate
              key={copy.copyId}
              meetingId={copy.meetingId}
              meeting={meeting}
              copy={copy}
              mayDownload={mayDownload}
              notesFromLink={notesFromLink}
              phone={phone}
              pages={pageViews}
              page={shownAt?.page ?? 1}
              toolSlot={toolSlot}
              overlay={overlay}
              panelSlot={panel === 'notes' ? notesSlot : null}
              bandSlot={bandSlot}
              outline={outline?.entries ?? []}
              versions={versions}
              goPage={(page) => {
                ownMove?.()
                jumpTo.current?.(page)
                if (phone) setPanel('none')
              }}
              onOpenVersion={(version) => {
                const chosen = versions.find((v) => v.copyId === version.copyId)
                if (chosen) props.onVersion(chosen)
              }}
              onTrouble={props.onTrouble}
              api={annotate}
              onReady={setAnnotating}
              onTool={(tool) => {
                // A tool other than Read is the reader's own work on the pages: following pauses (design §7).
                if (tool !== 'read') ownMove?.()
              }}
            />
          </Suspense>
          {printStep === 'print' ? (
            <PrintDialog
              pages={copy.pages}
              at={shownAt?.page ?? 1}
              item={itemAt(copy.items, shownAt?.page ?? 1, outline?.entries)}
              notes={annotating}
              onPrint={onPrint}
              onClose={() => {
                setPrintStep('none')
              }}
            />
          ) : null}
          {printStep === 'notAllowed' ? (
            <NotPrintableDialog
              committee={committee}
              earlier={!copy.current}
              onClose={() => {
                setPrintStep('none')
              }}
            />
          ) : null}
          {preparing ? (
            <PreparingDialog
              label={preparing.label}
              done={preparing.done}
              total={preparing.total}
              onCancel={cancelPreparing}
            />
          ) : null}
        </>
      )
    }
    const status = (inner: ReactNode) => (
      <div
        ref={attach}
        role="region"
        aria-label={intl.formatMessage(dv.pages)}
        tabIndex={-1}
        className="flex flex-1 flex-col items-center justify-center gap-3.5 bg-muted p-6 text-center outline-none"
      >
        <div role="status" className="flex max-w-[460px] flex-col items-center gap-2.5 text-base">
          {inner}
        </div>
      </div>
    )
    const icon = 'size-5.5 text-muted-foreground'
    switch (view.state) {
      case 'opening':
        return status(<span>{intl.formatMessage(words.opening)}</span>)
      case 'preparing':
        return status(
          <>
            <Clock aria-hidden="true" className={icon} />
            <strong className="font-semibold">{intl.formatMessage(words.making)}</strong>
            <span className="text-sm text-text-2">{intl.formatMessage(bv.preparingMore)}</span>
          </>,
        )
      case 'idle':
        return status(
          <>
            <Timer aria-hidden="true" className={icon} />
            <strong className="font-semibold">{intl.formatMessage(bvv.idleClosed, { minutes: idleMinutes })}</strong>
            <span className="text-sm text-text-2">{intl.formatMessage(bv.idleCleared)}</span>
            <Button onClick={props.onOpenAgain}>{intl.formatMessage(bv.openAgain)}</Button>
          </>,
        )
      case 'notAvailable':
        return status(
          <>
            <Lock aria-hidden="true" className={icon} />
            <strong className="font-semibold">{intl.formatMessage(words.notAvailable)}</strong>
            <span className="text-sm text-text-2">{intl.formatMessage(bv.goneMore)}</span>
            <Button variant="outline" onClick={dialog.close}>
              {intl.formatMessage(words.back, terms)}
            </Button>
          </>,
        )
      case 'signedOut':
        return status(<span className="text-sm text-text-2">{intl.formatMessage(bv.signedOut)}</span>)
      case 'failed':
        return status(
          <>
            <span>{intl.formatMessage(words.failed)}</span>
            <Button variant="outline" onClick={props.onTryAgain}>
              {intl.formatMessage(dv.tryAgain)}
            </Button>
          </>,
        )
    }
  })()

  // What the browser's own print shows while the viewer is open, in place of the pages (design §4.4).
  const blocked =
    copy && !copy.current ? (
      intl.formatMessage(bv.earlierNoPrint)
    ) : members === 'READ_ONLY' ? (
      <>
        <strong>{intl.formatMessage(bp.notAllowedTitle)}</strong>
        <br />
        {intl.formatMessage(bpv.notAllowed, { committee })}
      </>
    ) : (
      intl.formatMessage(bp.usePrint)
    )

  return (
    <>
      <PrintOut out={printOut} blocked={blocked} />
      <Dialog
        open={dialog.open}
        onOpenChange={dialog.onOpenChange}
        title={title}
        size="full"
        initialFocus={column}
        bar={{
          start: (
            <Button variant="outline" size={phone ? 'lg' : 'default'} onClick={dialog.close}>
              <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
              {intl.formatMessage(words.back, terms)}
            </Button>
          ),
          end: phone ? phoneEnd : desktopEnd,
          after: phone ? (
            <>
              <FollowChip follow={follow} />
              {counter}
            </>
          ) : (
            versionsMenu
          ),
          stacked: phone,
        }}
      >
        {body}
      </Dialog>
    </>
  )
}
