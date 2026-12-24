import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Clock,
  Download,
  Ellipsis,
  FileDiff,
  FileText,
  Highlighter,
  History,
  Info,
  ListTree,
  Lock,
  MessageSquareText,
  PenLine,
  Printer,
  Search,
  StickyNote,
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
import { useClosable } from '@/features/meetings/page/closable'
import { bkv } from '@/features/meetings/page/book-messages'
import { placeOf, type BookPlace } from '@/features/meetings/page/my-book'
import type { BookPanelName } from '@/features/meetings/page/search'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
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
import type { BookFollow } from './follow-meeting'
import { NowButton } from './NowButton'
import { AboutPanel, BookmarksPanel, ChangesPanel, type BookCopy, type Members } from './book-viewer-panels'
import { dv, wordsOf } from './doc-viewer-messages'
import type { OutlineEntry } from './DocOutline'
import type { GoTo } from './DocPages'
import type { PrintNotes } from './annotate/MarkPages'
import { an } from './annotate/annotate-messages'
import { useIdle } from './use-idle'
import { useViewer, type StartPanel } from './use-viewer'
import {
  BarButton,
  PageCounter,
  PanelFrame,
  PhoneBar,
  PrivateLine,
  SheetRow,
  ToolsBar,
  ZoomButtons,
  type PhoneBarItem,
} from './viewer-frame'
import { fold } from './search-marks'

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
 * The reader's board book viewer (Phase 5 E03 T5; the layout of feature updates, item 10): the whole window, as the
 * document viewer, on the reader's own watermarked copy.
 * - The bar: Back to the meeting, "Board book · {meeting}", the versions menu and "Now Item 5" in a live meeting; Print,
 *   Download and About this copy at the end.
 * - The row under it: Bookmarks, What changed and Search; zoom and "n / m"; Highlight, Note, Draw, the colour and Notes.
 *   On a tablet held upright both rows keep their places with icons only.
 * - Phones: Back, the title and "n / m"; the item being discussed under them; Bookmarks, Search, Mark up, Notes and More
 *   at the bottom.
 * - Panels beside the pages, Notes at the end side and the others at the start (Bookmarks open at first); over the pages
 *   on a narrow window, bottom sheets on phones. Escape closes the panel first, then the viewer.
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
  const terms = useTerms()
  const dialog = useClosable(onClose)
  const words = wordsOf.myBook
  const copy = view.state === 'reading' ? view.copy : undefined
  const reading = Boolean(copy)
  // Print (E03 T6): the dialogs, the pages being prepared, and where they are drawn.
  const [printStep, setPrintStep] = useState<PrintStep>('none')
  const [preparing, setPreparing] = useState<{ label: string; done: number; total: number }>()
  const askPrintNow = useRef<() => void>(() => undefined)
  const viewer = useViewer({
    reading,
    first: props.panel,
    firstWide: 'bookmarks',
    // A dialog over the viewer has the keys while it is open: the print's, or one of the annotations' (it says so).
    covered: printStep !== 'none' || preparing !== undefined,
    onPrint: () => {
      askPrintNow.current()
    },
  })
  const { size, attach, column, scroller, scale, panel, marking, setMarking, jumpTo, annotate, toPages } = viewer
  const phone = size === 'phone'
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
  const [shownAt, setShownAt] = useState<{ page: number; pages: number }>()
  const panelId = useId()
  const [outline, setOutline] = useState<{ entries: OutlineEntry[]; goTo: GoTo }>()
  const onOutline = useCallback((entries: OutlineEntry[], goTo: GoTo) => {
    setOutline({ entries, goTo })
  }, [])
  const toast = useContext(ToastContext)

  // Annotations (E04 T5): where the lazy chunk draws its tools, cards and Notes panel.
  const [annotating, setAnnotating] = useState(false)
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null)
  const [stripSlot, setStripSlot] = useState<HTMLDivElement | null>(null)
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null)
  const [notesSlot, setNotesSlot] = useState<HTMLDivElement | null>(null)
  const [bandSlot, setBandSlot] = useState<HTMLDivElement | null>(null)
  // The book opened at the Notes panel from its address (a share notice links there, E04 T6).
  const [notesFromLink] = useState(props.panel === 'notes')

  // Search (E03 T6): what was asked and found, kept while the copy is open; the words marked while it is shown.
  const [search, setSearch] = useState<BookSearch>(NO_SEARCH)
  const marked = markable(search)
  const marks = useMemo(() => (marking && marked ? fold(marked) : undefined), [marking, marked])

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
  }, [at, jumpTo])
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

  const goPage = (page: number) => {
    ownMove?.()
    jumpTo.current?.(page)
    viewer.leavePanel()
    toPages()
  }
  // Ctrl+P: Print when the copy may be printed, else why not; nothing while its pages are still loading.
  const askPrint = () => {
    if (printable && !mayPrint) return
    setPrintStep(mayPrint ? 'print' : 'notAllowed')
  }
  useEffect(() => {
    askPrintNow.current = askPrint
  })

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

  const title = intl.formatMessage(bkv.viewerTitle, { meeting })
  const revision = copy ? intl.formatMessage(copy.current ? bvv.versionCurrent : bvv.versionEarlier, copy) : ''
  const panelTitles: Record<StartPanel, string> = {
    bookmarks: intl.formatMessage(dv.contents),
    changes: copy ? intl.formatMessage(bkv.changesTitle, { revision: copy.revision }) : '',
    info: intl.formatMessage(bv.about),
    search: intl.formatMessage(bs.title),
    markup: intl.formatMessage(an.markUp),
    more: intl.formatMessage(bv.more),
    versions: intl.formatMessage(bv.versionsMenu),
  }
  const startId = `${panelId}-start`
  const notesId = `${panelId}-notes`

  const downloadMenu = (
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
  )
  // The bar's end: what the reader does with the copy as a whole.
  const barEnd =
    copy && !phone ? (
      <div className="flex shrink-0 items-center gap-1.5">
        {mayPrint ? (
          <BarButton icon={Printer} label={intl.formatMessage(bp.print)} size={size} onClick={askPrint} />
        ) : null}
        {mayDownload && annotating ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                size === 'wide' ? (
                  <Button variant="outline" />
                ) : (
                  <Button variant="ghost" size="icon" aria-label={intl.formatMessage(bp.download)} />
                )
              }
            >
              <Download aria-hidden="true" />
              {size === 'wide' ? (
                <>
                  {intl.formatMessage(bp.download)}
                  <ChevronDown aria-hidden="true" />
                </>
              ) : null}
            </DropdownMenuTrigger>
            {downloadMenu}
          </DropdownMenu>
        ) : mayDownload ? (
          <BarButton icon={Download} label={intl.formatMessage(bp.download)} size={size} onClick={download} />
        ) : null}
        <BarButton
          icon={Info}
          label={intl.formatMessage(bv.about)}
          size="narrow"
          on={panel === 'info'}
          panelId={startId}
          onClick={() => {
            viewer.toggle('info')
          }}
        />
      </div>
    ) : null

  const findButton = (which: 'bookmarks' | 'changes' | 'search', icon: typeof Info, label: string) => (
    <BarButton
      icon={icon}
      label={label}
      size={size}
      on={panel === which}
      panelId={startId}
      onClick={() => {
        viewer.toggle(which)
      }}
    />
  )
  const toolsBar =
    copy && !phone ? (
      <ToolsBar
        start={
          <>
            {findButton('bookmarks', ListTree, intl.formatMessage(dv.contents))}
            {findButton('changes', FileDiff, intl.formatMessage(bv.whatChanged))}
            {findButton('search', Search, intl.formatMessage(bs.title))}
          </>
        }
        middle={
          <>
            <ZoomButtons zoom={viewer.zoom} scale={scale} onZoom={viewer.setZoom} />
            <PageCounter at={shownAt} />
          </>
        }
        end={
          <>
            {copy.current ? (
              <>
                <div ref={setToolSlot} className="contents" />
                <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
              </>
            ) : null}
            <BarButton
              icon={MessageSquareText}
              label={intl.formatMessage(an.notes)}
              size={size}
              on={viewer.notes}
              panelId={notesId}
              onClick={() => {
                viewer.toggle('notes')
              }}
            />
          </>
        }
      />
    ) : null

  // Phones: the bar at the bottom, and the sheets of Mark up, More and Versions.
  const phoneItem = (key: StartPanel | 'notes', icon: typeof Info, label: string): PhoneBarItem => ({
    key,
    icon,
    label,
    on: key === 'more' ? panel === 'more' || panel === 'versions' : viewer.isOpen(key),
    onClick: () => {
      if (key === 'more' && panel === 'versions') viewer.close('versions')
      else viewer.toggle(key)
    },
  })
  const phoneBar =
    copy && phone && viewer.tool === 'read' ? (
      <PhoneBar
        label={intl.formatMessage(bv.bar)}
        panelId={viewer.notes ? notesId : startId}
        items={[
          phoneItem('bookmarks', ListTree, intl.formatMessage(dv.contents)),
          phoneItem('search', Search, intl.formatMessage(bs.title)),
          ...(annotating && copy.current ? [phoneItem('markup', PenLine, intl.formatMessage(an.markUp))] : []),
          phoneItem('notes', MessageSquareText, intl.formatMessage(an.notes)),
          phoneItem('more', Ellipsis, intl.formatMessage(bv.more)),
        ]}
      />
    ) : null
  const pickTool = (tool: 'highlight' | 'note' | 'draw') => () => {
    viewer.leavePanel()
    annotate.current?.setTool(tool)
  }
  const markUpSheet = (
    <div className="flex flex-col px-1">
      <SheetRow
        icon={Highlighter}
        label={intl.formatMessage(an.highlight)}
        hint={intl.formatMessage(an.sheetHighlight)}
        onClick={pickTool('highlight')}
      />
      <SheetRow
        icon={StickyNote}
        label={intl.formatMessage(an.note)}
        hint={intl.formatMessage(an.sheetNote)}
        onClick={pickTool('note')}
      />
      <SheetRow
        icon={PenLine}
        label={intl.formatMessage(an.draw)}
        hint={intl.formatMessage(an.sheetDraw)}
        onClick={pickTool('draw')}
      />
      <div className="pt-2">
        <PrivateLine>{intl.formatMessage(an.markUpPrivate)}</PrivateLine>
      </div>
    </div>
  )
  const fromMore = (then: () => void) => () => {
    viewer.leavePanel()
    then()
  }
  const moreSheet = (
    <div className="flex flex-col px-1">
      <SheetRow
        icon={FileDiff}
        label={intl.formatMessage(bv.whatChanged)}
        onClick={() => {
          viewer.open('changes')
        }}
      />
      <SheetRow
        icon={FileText}
        label={intl.formatMessage(bv.versionsRow)}
        hint={revision}
        more
        onClick={() => {
          viewer.open('versions')
        }}
      />
      {mayPrint ? <SheetRow icon={Printer} label={intl.formatMessage(bp.print)} onClick={fromMore(askPrint)} /> : null}
      {mayDownload ? (
        <SheetRow icon={Download} label={intl.formatMessage(bp.download)} onClick={fromMore(download)} />
      ) : null}
      {mayDownload && annotating ? (
        <SheetRow
          icon={MessageSquareText}
          label={intl.formatMessage(bp.downloadWithNotes)}
          onClick={fromMore(() => {
            annotate.current?.downloadWithNotes()
          })}
        />
      ) : null}
      <SheetRow
        icon={Info}
        label={intl.formatMessage(bv.about)}
        onClick={() => {
          viewer.open('info')
        }}
      />
    </div>
  )
  const issued = (v: BookVersion) =>
    intl.formatMessage(v.current ? bvv.issuedCurrent : bvv.issuedEarlier, { date: issuedOn(intl, v.issuedAt) })
  const versionsSheet = (
    <div className="flex flex-col px-1">
      {versions.map((v) => (
        <SheetRow
          key={v.copyId}
          icon={v.current ? FileText : History}
          label={intl.formatMessage(bvv.versionName, { revision: v.revision })}
          hint={issued(v)}
          current={v.copyId === copy?.copyId}
          onClick={fromMore(() => {
            if (v.copyId !== copy?.copyId) props.onVersion(v)
          })}
        />
      ))}
    </div>
  )

  const versionsMenu = copy ? (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        {size === 'wide' ? revision : intl.formatMessage(bvv.versionName, { revision: copy.revision })}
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
                <span className="text-xs text-muted-foreground">{issued(v)}</span>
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
            phone={size !== 'wide'}
            onChoose={(entry) => {
              ownMove?.()
              outline?.goTo(entry)
              viewer.leavePanel()
              toPages()
            }}
          />
        ) : panel === 'changes' ? (
          <ChangesPanel changes={copy.changes} phone={size !== 'wide'} onPage={goPage} />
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
              if (size !== 'wide') {
                viewer.leavePanel()
                toPages()
              }
            }}
            onTrouble={props.onTrouble}
            input={viewer.searchInput}
            phone={size !== 'wide'}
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
        ) : panel === 'markup' ? (
          markUpSheet
        ) : panel === 'more' ? (
          moreSheet
        ) : panel === 'versions' ? (
          versionsSheet
        ) : null
      const closeStart = () => {
        if (!panel) return
        viewer.close(panel)
        if (size !== 'wide') toPages()
      }
      const side = panel ? (
        <PanelFrame key={panel} id={startId} title={panelTitles[panel]} size={size} onClose={closeStart}>
          {panelBody}
        </PanelFrame>
      ) : null
      const notesSide = viewer.notes ? (
        <PanelFrame
          id={notesId}
          title={intl.formatMessage(an.notes)}
          size={size}
          side="end"
          onClose={() => {
            viewer.close('notes')
            if (size !== 'wide') toPages()
          }}
        >
          <div ref={setNotesSlot} className="contents" />
        </PanelFrame>
      ) : null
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
              onFit={viewer.setFit}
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
              views={viewer.pageViews}
            />
          </Suspense>
        </div>
      )
      return (
        <>
          {toolsBar}
          {phone && follow?.now ? (
            <div className="flex shrink-0 border-b border-info-border bg-info-bg px-3 py-1.5">
              <NowButton
                follow={follow}
                title={(follow.now.pages && itemAt(copy.items, follow.now.pages.first, outline?.entries)?.title) ?? ''}
              />
            </div>
          ) : null}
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
            <div className="relative flex min-h-0 min-w-0 flex-1">
              {pages}
              <p aria-live="polite" className="sr-only">
                {said}
              </p>
              <div ref={setOverlay} className="contents" />
            </div>
            {phone ? side : null}
            {notesSide}
          </div>
          {phoneBar}
          <div ref={setStripSlot} className="contents" />
          <Suspense fallback={null}>
            <Annotate
              key={copy.copyId}
              meetingId={copy.meetingId}
              meeting={meeting}
              copy={copy}
              mayDownload={mayDownload}
              notesFromLink={notesFromLink}
              size={size}
              pages={viewer.pageViews}
              page={shownAt?.page ?? 1}
              toolSlot={toolSlot}
              stripSlot={stripSlot}
              overlay={overlay}
              panelSlot={viewer.notes ? notesSlot : null}
              bandSlot={bandSlot}
              outline={outline?.entries ?? []}
              versions={versions}
              goPage={(page) => {
                ownMove?.()
                jumpTo.current?.(page)
                viewer.leavePanel()
              }}
              onOpenVersion={(version) => {
                const chosen = versions.find((v) => v.copyId === version.copyId)
                if (chosen) props.onVersion(chosen)
              }}
              onTrouble={props.onTrouble}
              api={annotate}
              onReady={setAnnotating}
              onTool={(tool) => {
                viewer.setTool(tool)
                // A tool in use is the reader's own work on the pages: following pauses (design §7).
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
          start: phone ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={intl.formatMessage(words.back, terms)}
              onClick={dialog.close}
            >
              <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          ) : size === 'narrow' ? (
            <Button
              variant="outline"
              size="icon"
              aria-label={intl.formatMessage(words.back, terms)}
              onClick={dialog.close}
            >
              <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          ) : (
            <Button variant="outline" onClick={dialog.close}>
              <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
              {intl.formatMessage(words.back, terms)}
            </Button>
          ),
          ...(phone
            ? { end: <PageCounter at={copy ? shownAt : undefined} /> }
            : {
                end: barEnd,
                after: (
                  <>
                    {versionsMenu}
                    <NowButton follow={follow} />
                  </>
                ),
              }),
        }}
      >
        {body}
      </Dialog>
    </>
  )
}
