import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useMediaQuery, usePhone, VIEWER_NARROW_QUERY } from '@/lib/use-media-query'
import type { AnnotateApi } from './annotate/MarkPages'
import type { Tool } from './annotate/colours'
import { PageViews } from './page-views'
import { typing, useZoomKeys, type Zoom } from './zoom'

/**
 * How much room a viewer has (feature updates, item 10): `wide`, the buttons with their words and the panels beside the
 * pages; `narrow` (a tablet held upright), icons only and the panels over the pages; `phone`, the main buttons at the
 * bottom and everything else in sheets.
 */
export type ViewerSize = 'wide' | 'narrow' | 'phone'

export function useViewerSize(): ViewerSize {
  const phone = usePhone()
  const narrow = useMediaQuery(VIEWER_NARROW_QUERY)
  return phone ? 'phone' : narrow ? 'narrow' : 'wide'
}

/** What opens at the start side (sheets on phones). `markup`, `more` and `versions` are the phone's own sheets. */
export type StartPanel = 'bookmarks' | 'changes' | 'info' | 'search' | 'markup' | 'more' | 'versions'
export type ViewerPanel = StartPanel | 'notes'

const PHONE_ONLY: ReadonlySet<StartPanel> = new Set(['markup', 'more', 'versions'])

export interface Viewer {
  size: ViewerSize
  /** The pages' scrolling region: its ref, and the element once there. */
  attach: (element: HTMLDivElement | null) => void
  column: RefObject<HTMLDivElement | null>
  scroller: HTMLDivElement | null
  toPages: () => void
  zoom: Zoom
  setZoom: (zoom: Zoom) => void
  setFit: (scale: number) => void
  scale: number
  /** The panel at the start side, and whether Notes is open at the end side (both only on a wide window). */
  panel: StartPanel | undefined
  notes: boolean
  isOpen: (which: ViewerPanel) => boolean
  open: (which: ViewerPanel) => void
  toggle: (which: ViewerPanel) => void
  close: (which: ViewerPanel) => void
  /** The reader chose where to go from a panel: over the pages, it closes, and the pages have the keys. */
  leavePanel: () => void
  /** The search's words are marked on the pages (while its panel is open, and after a result was chosen). */
  marking: boolean
  setMarking: (on: boolean) => void
  searchInput: RefObject<HTMLInputElement | null>
  /** The marking tool in use, as `Annotate` says. */
  tool: Tool
  setTool: (tool: Tool) => void
  annotate: RefObject<AnnotateApi | undefined>
  pageViews: PageViews
  jumpTo: RefObject<((page: number) => void) | undefined>
}

/**
 * What the board book viewer and the memo's reading page share: the pages' region and zoom, the panels on either side,
 * the marking tools' handle, and the keys while [reading]. Escape closes what the marks have open (a note being written,
 * a card, a tool), then the panel, before it closes the viewer; F or Ctrl+F opens Search; Ctrl+P asks [onPrint], when
 * given. None of them while a dialog over the viewer has the keys ([covered]).
 */
export function useViewer({
  reading,
  first,
  firstWide,
  covered,
  onPrint,
}: {
  reading: boolean
  /** The panel open at first (from the address), and the one a wide window opens with otherwise. */
  first: ViewerPanel | undefined
  firstWide?: StartPanel | undefined
  covered: boolean
  onPrint?: (() => void) | undefined
}): Viewer {
  const size = useViewerSize()
  const column = useRef<HTMLDivElement>(null)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const attach = useCallback((element: HTMLDivElement | null) => {
    column.current = element
    setScroller(element)
  }, [])
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [fit, setFit] = useState(1)
  const scale = zoom === 'fit' ? fit : zoom
  const [startPanel, setStartPanel] = useState<StartPanel | undefined>(
    first === 'notes' ? undefined : (first ?? (size === 'wide' ? firstWide : undefined)),
  )
  const [notes, setNotes] = useState(first === 'notes')
  const [marking, setMarking] = useState(false)
  const [tool, setTool] = useState<Tool>('read')
  const searchInput = useRef<HTMLInputElement>(null)
  const annotate = useRef<AnnotateApi | undefined>(undefined)
  const [pageViews] = useState(() => new PageViews())
  const jumpTo = useRef<((page: number) => void) | undefined>(undefined)

  // On a wide window both sides may be open; otherwise one panel at a time, over the pages.
  const wide = size === 'wide'
  const panel =
    startPanel === undefined || (PHONE_ONLY.has(startPanel) && size !== 'phone') || (notes && !wide)
      ? undefined
      : startPanel

  const isOpen = (which: ViewerPanel) => (which === 'notes' ? notes : panel === which)
  const open = (which: ViewerPanel) => {
    if (which === 'notes') {
      setNotes(true)
      if (!wide) setStartPanel(undefined)
    } else {
      setStartPanel(which)
      setMarking(which === 'search')
      if (!wide) setNotes(false)
    }
  }
  const close = (which: ViewerPanel) => {
    if (which === 'notes') setNotes(false)
    else {
      // The search's marks go with its panel (its results stay for next time).
      setStartPanel(undefined)
      setMarking(false)
    }
  }
  const toggle = (which: ViewerPanel) => {
    if (isOpen(which)) close(which)
    else open(which)
  }
  const toPages = () => {
    column.current?.focus()
  }
  const leavePanel = () => {
    if (wide) return
    setStartPanel(undefined)
    setNotes(false)
  }

  const coveredNow = useRef(covered)
  useEffect(() => {
    coveredNow.current = covered
  })
  const coveredByAny = useCallback(() => coveredNow.current || annotate.current?.covers() === true, [])
  useZoomKeys(scale, setZoom, coveredByAny)

  const latest = useRef<{ openPanel: ViewerPanel | undefined; close: typeof close; search: () => void }>({
    openPanel: undefined,
    close,
    search: () => undefined,
  })
  const printTo = useRef(onPrint)
  useEffect(() => {
    printTo.current = onPrint
    latest.current = {
      openPanel: notes ? 'notes' : panel,
      close,
      search: () => {
        open('search')
        searchInput.current?.focus()
        searchInput.current?.select()
      },
    }
  })
  useEffect(() => {
    if (!reading) return
    const inMenu = () => {
      const active = document.activeElement
      return active instanceof Element && active.closest('[role="menu"]') !== null
    }
    const take = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
    }
    const onEscape = (event: KeyboardEvent) => {
      if (coveredNow.current || inMenu()) return
      const marks = annotate.current?.escape() ?? 'none'
      if (marks === 'covered') return
      const shown = latest.current.openPanel
      if (marks === 'none' && !shown) return
      take(event)
      if (marks === 'handled' || !shown) return
      latest.current.close(shown)
      column.current?.focus()
    }
    // In the capture phase, before the dialog's own Escape and the browser's print and find.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onEscape(event)
        return
      }
      const key = event.key.toLowerCase()
      const command = (event.ctrlKey || event.metaKey) && !event.altKey
      if (command && key === 'p' && printTo.current) {
        take(event)
        if (!coveredByAny()) printTo.current()
        return
      }
      if (key !== 'f' || coveredByAny()) return
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey
      if (!command && !(plain && !typing(event.target))) return
      if (plain && inMenu()) return
      take(event)
      latest.current.search()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [reading, coveredByAny])

  return {
    size,
    attach,
    column,
    scroller,
    toPages,
    zoom,
    setZoom,
    setFit,
    scale,
    panel,
    notes,
    isOpen,
    open,
    toggle,
    close,
    leavePanel,
    marking,
    setMarking,
    searchInput,
    tool,
    setTool,
    annotate,
    pageViews,
    jumpTo,
  }
}
