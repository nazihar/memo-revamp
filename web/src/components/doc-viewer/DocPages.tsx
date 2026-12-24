import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from 'pdfjs-dist'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { OutlineEntry } from './DocOutline'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { dv, dvPage, reasonWords, recordMaking, RETRYABLE, wordsOf, type DocUse } from './doc-viewer-messages'
import { statusOf, usePdfDocument, type Opening } from './use-pdf-document'
import { canMark, paintMarks, rangesIn } from './search-marks'
import type { PageViews } from './page-views'
import { findInPdf, type Found } from './pdf-search'
import { typing, ZOOM_MAX } from './zoom'
import './doc-viewer.css'

// Each page carries PDF.js's text layer, so its words can be selected and read by screen readers: it passed the CSP
// fixture and axe in T3 (research R7). Each page is a group named "Page n of m".

/** At most this many pages keep a canvas; the rest are empty frames of the right size (design §7). */
const MAX_ALIVE = 8
/** Browsers refuse larger canvases (Safari's limit); a page past it draws at a lower pixel ratio. */
const MAX_CANVAS_PIXELS = 16_777_216
/** A4 in PDF points, for the frames until page 1's size is known. */
const A4 = { width: 595, height: 842 }
const SHOWN_STEPS = Array.from({ length: 11 }, (_, i) => i / 10)

/** Scrolls the column (jsdom has no `Element.scrollTo`). */
function scrollTo(scroller: HTMLElement, top: number) {
  scroller.scrollTop = top
}

interface Size {
  width: number
  height: number
}

/** Moves the pages to where an outline entry goes. */
export type GoTo = (entry: OutlineEntry) => void

/**
 * The viewer's body (DocViewer, lazy with PDF.js): while the document is asked for, being made or refused, the use's
 * words, with Try again where it may help; then the pages. With [onOutline], the PDF's outline once it has loaded, and
 * the way to move the pages to an entry of it (resolved only when chosen: no page tree read ahead).
 */
export default function DocPages({
  use,
  open,
  attempt,
  scroller,
  scale,
  onFit,
  onAt,
  onOpened,
  onTryAgain,
  onOutline,
  start,
  jumpTo,
  onTrouble,
  marks,
  draw: drawRef,
  find: findRef,
  views,
}: {
  use: DocUse
  open: () => Promise<Opening>
  attempt: number
  scroller: HTMLElement | null
  scale: number
  onFit: (scale: number) => void
  onAt: (at: { page: number; pages: number }) => void
  onOpened?: (() => void) | undefined
  onTryAgain: () => void
  onOutline?: ((entries: OutlineEntry[], goTo: GoTo) => void) | undefined
  /** The page shown first, once the document has loaded (the book opened at an item or a page; E03 T5). */
  start?: number | undefined
  /** Set to the way to move the pages to a page, for a viewer that moves them itself (E03 T5). */
  jumpTo?: RefObject<((page: number) => void) | undefined> | undefined
  /**
   * The document could not be loaded, or a page of it could not be read afterwards (a range refused: the copy withdrawn,
   * or the session ended), with the HTTP status when PDF.js had one (E03 T5).
   */
  onTrouble?: ((status: number | undefined) => void) | undefined
  /** Words to mark on the pages drawn, folded as the search folds them (`search-marks.ts`; E03 T6). */
  marks?: string | undefined
  /** Set to the way to draw a page as a JPEG for printing, while the document is loaded (E03 T6). */
  draw?: RefObject<((page: number) => Promise<string>) | undefined> | undefined
  /** Set to the way to look for words in the document's own text, while it is loaded (a memo's; no server search). */
  find?: RefObject<((words: string) => Promise<Found>) | undefined> | undefined
  /** Told of each page drawn near the screen and released again, for the annotations drawn over it (E04 T5). */
  views?: PageViews | undefined
}) {
  const intl = useIntl()
  const loaded = usePdfDocument(open, attempt, onOpened)
  const pdf = loaded.state === 'ready' ? loaded.pdf : undefined
  useEffect(() => {
    if (!pdf || !drawRef) return
    const drawn = (page: number) => printImage(pdf, page)
    drawRef.current = drawn
    return () => {
      if (drawRef.current === drawn) drawRef.current = undefined
    }
  }, [pdf, drawRef])
  useEffect(() => {
    if (!pdf || !findRef) return
    const look = (words: string) => findInPdf(pdf, words)
    findRef.current = look
    return () => {
      if (findRef.current === look) findRef.current = undefined
    }
  }, [pdf, findRef])
  const ownJump = useRef<((page: number) => void) | undefined>(undefined)
  const jumpRef = jumpTo ?? ownJump
  const troubleTo = useRef(onTrouble)
  useEffect(() => {
    troubleTo.current = onTrouble
  })
  const refused = loaded.state === 'notAvailable' || loaded.state === 'failed'
  useEffect(() => {
    if (refused) troubleTo.current?.(undefined)
  }, [refused])
  const outlineTo = useRef(onOutline)
  useEffect(() => {
    outlineTo.current = onOutline
  })
  const wanted = Boolean(onOutline)
  useEffect(() => {
    if (!pdf || !wanted) return
    let live = true
    const goTo: GoTo = (entry) => {
      void pageOf(pdf, entry.dest).then((page) => {
        if (live && page) jumpRef.current?.(page)
      })
    }
    pdf.getOutline().then(
      (items) => {
        if (live) outlineTo.current?.(outlineEntries(items), goTo)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [pdf, wanted, jumpRef])
  if (loaded.state === 'ready') {
    return (
      <Pages
        pdf={loaded.pdf}
        scroller={scroller}
        scale={scale}
        onFit={onFit}
        onAt={onAt}
        jumpRef={jumpRef}
        start={start}
        troubleTo={troubleTo}
        marks={marks}
        views={views}
      />
    )
  }
  const words = wordsOf[use]
  const said =
    loaded.state === 'asking'
      ? words.opening
      : loaded.state === 'making'
        ? loaded.record
          ? recordMaking
          : words.making
        : loaded.state === 'notReady'
          ? words.notReady
          : loaded.state === 'notAvailable'
            ? words.notAvailable
            : loaded.reason
              ? reasonWords[loaded.reason]
              : words.failed
  const again =
    loaded.state === 'notReady' || (loaded.state === 'failed' && (!loaded.reason || RETRYABLE.has(loaded.reason)))
  return (
    <div className="mx-auto flex max-w-prose flex-col items-start gap-4 py-8">
      <p role="status" className="text-base">
        {intl.formatMessage(said)}
      </p>
      {again ? (
        <Button variant="outline" onClick={onTryAgain}>
          {intl.formatMessage(dv.tryAgain)}
        </Button>
      ) : null}
    </div>
  )
}

/** pdf.js's outline as entries, numbered by place so equal titles keep distinct keys. */
function outlineEntries(
  items: readonly { title: string; dest: unknown; items: readonly unknown[] }[] | null,
  prefix = '',
): OutlineEntry[] {
  return (items ?? []).map((item, i) => {
    const key = `${prefix}${String(i)}`
    return {
      key,
      title: item.title,
      dest: item.dest,
      items: outlineEntries(item.items as { title: string; dest: unknown; items: unknown[] }[], `${key}.`),
    }
  })
}

/** Printed pages are drawn at this many dots per inch (`log/plan.md` Q3). */
const PRINT_DPI = 150

/**
 * Page [page] drawn on a canvas of its own at [PRINT_DPI] (within the browsers' canvas limit) and returned as a JPEG
 * `data:` URL, for the print-only container (E03 T6, design §4.4). The canvas is released before it returns.
 */
async function printImage(pdf: PDFDocumentProxy, page: number): Promise<string> {
  const got = await pdf.getPage(page)
  const canvas = document.createElement('canvas')
  try {
    const wanted = got.getViewport({ scale: PRINT_DPI / 72 })
    const shrink = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, wanted.width * wanted.height)))
    const viewport = shrink === 1 ? wanted : got.getViewport({ scale: (PRINT_DPI / 72) * shrink })
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    await got.render({ canvas, viewport, background: '#ffffff' }).promise
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    canvas.width = 0
    canvas.height = 0
    got.cleanup()
  }
}

/** The page (from 1) an outline entry's destination is on: a named one looked up, then its page reference. */
async function pageOf(pdf: PDFDocumentProxy, dest: unknown): Promise<number | undefined> {
  try {
    const explicit: unknown = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
    const target: unknown = Array.isArray(explicit) ? explicit[0] : undefined
    if (typeof target === 'number') return target + 1
    if (target && typeof target === 'object') {
      return (await pdf.getPageIndex(target as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1
    }
  } catch {
    // A broken destination goes nowhere.
  }
  return undefined
}

/**
 * Every page as a frame of its size in one column; only the frames near the viewport (one window above and below) draw
 * on a canvas, at the device's pixel ratio, and at most [MAX_ALIVE] of them; a canvas is released as its page moves
 * away. "n / m" follows the page most in view; PageUp, PageDown, Home and End move by pages and say where they went, as
 * does an outline entry chosen ([jumpRef] is set to the way there).
 */
function Pages({
  pdf,
  scroller,
  scale,
  onFit,
  onAt,
  jumpRef,
  start,
  troubleTo,
  marks,
  views,
}: {
  pdf: PDFDocumentProxy
  scroller: HTMLElement | null
  scale: number
  onFit: (scale: number) => void
  onAt: (at: { page: number; pages: number }) => void
  jumpRef: RefObject<((page: number) => void) | undefined>
  start: number | undefined
  troubleTo: RefObject<((status: number | undefined) => void) | undefined>
  marks: string | undefined
  views: PageViews | undefined
}) {
  const intl = useIntl()
  const count = pdf.numPages
  const [base, setBase] = useState<Size>(A4)
  // Page 1's own size is known: the frames are where they will stay, so a jump lands where it should.
  const [measured, setMeasured] = useState(false)
  const [sizes, setSizes] = useState<ReadonlyMap<number, Size>>(() => new Map())
  const frames = useRef(new Map<number, HTMLDivElement>())
  // Without an IntersectionObserver (tests), the first pages are near (or those around the page it opens at).
  const first = Math.min(Math.max((start ?? 1) - 1, 1), Math.max(count - 2, 1))
  const [near, setNear] = useState<ReadonlySet<number>>(
    () => new Set(Array.from({ length: Math.min(3, count) }, (_, i) => first + i)),
  )
  const [current, setCurrent] = useState(() => Math.min(Math.max(start ?? 1, 1), count))
  const at = useRef({ page: 1, ratio: 0 })
  const [said, setSaid] = useState('')

  useEffect(() => {
    onAt({ page: current, pages: count })
    at.current.page = current
  }, [current, count, onAt])

  // Page 1's size stands for every page until a page's own is known.
  useEffect(() => {
    let live = true
    pdf.getPage(1).then(
      (page) => {
        const viewport = page.getViewport({ scale: 1 })
        if (!live) return
        setBase({ width: viewport.width, height: viewport.height })
        setMeasured(true)
      },
      (error: unknown) => {
        if (live) troubleTo.current?.(statusOf(error))
      },
    )
    return () => {
      live = false
    }
  }, [pdf, troubleTo])

  // Fit width: the column's width inside its padding, as the window changes.
  useEffect(() => {
    if (!scroller) return
    const measure = () => {
      const style = getComputedStyle(scroller)
      const inner = scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      if (inner > 0) onFit(Math.min(Math.max(inner / base.width, 0.25), ZOOM_MAX))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => {
      observer.disconnect()
    }
  }, [scroller, base.width, onFit])

  // Which pages are near (to draw) and which is most in view (for "n / m").
  useEffect(() => {
    if (!scroller || typeof IntersectionObserver === 'undefined') return
    const pageOf = (entry: IntersectionObserverEntry) => Number((entry.target as HTMLElement).dataset.page)
    const nearNow = new Set<number>()
    const nearby = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) nearNow.add(pageOf(entry))
          else nearNow.delete(pageOf(entry))
        }
        setNear(new Set(nearNow))
      },
      { root: scroller, rootMargin: '100% 0px' },
    )
    const shown = new Map<number, number>()
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) shown.set(pageOf(entry), entry.intersectionRect.height)
          else shown.delete(pageOf(entry))
        }
        // At either end, the end's page, though a shorter last page may show less than the one before it.
        const scrollable = scroller.scrollHeight > scroller.clientHeight
        if (scrollable && scroller.scrollTop <= 0) {
          setCurrent(1)
          return
        }
        if (scrollable && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
          setCurrent(count)
          return
        }
        let best = 0
        let most = -1
        for (const [page, height] of shown) {
          if (height > most || (height === most && page < best)) {
            best = page
            most = height
          }
        }
        if (best) setCurrent(best)
      },
      { root: scroller, threshold: SHOWN_STEPS },
    )
    for (const frame of frames.current.values()) {
      nearby.observe(frame)
      seen.observe(frame)
    }
    return () => {
      nearby.disconnect()
      seen.disconnect()
    }
  }, [scroller, count])

  // How far into the current page the view is, to keep it there when the zoom changes.
  useEffect(() => {
    if (!scroller) return
    const onScroll = () => {
      const frame = frames.current.get(at.current.page)
      if (frame?.offsetHeight) at.current.ratio = (scroller.scrollTop - frame.offsetTop) / frame.offsetHeight
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
    }
  }, [scroller])
  const zoomed = useRef(scale)
  useLayoutEffect(() => {
    if (zoomed.current === scale || !scroller) return
    zoomed.current = scale
    const frame = frames.current.get(at.current.page)
    if (frame) scrollTo(scroller, frame.offsetTop + at.current.ratio * frame.offsetHeight)
  }, [scale, scroller])

  /** Shows [to]'s page at the top of the column and says where it is (on request only: scrolling stays quiet). */
  const go = useCallback(
    (to: number) => {
      if (!scroller) return
      const page = Math.min(Math.max(to, 1), count)
      const frame = frames.current.get(page)
      if (frame)
        scrollTo(scroller, page === 1 ? 0 : frame.offsetTop - parseFloat(getComputedStyle(scroller).paddingTop || '0'))
      at.current = { page, ratio: 0 }
      setCurrent(page)
      setSaid(intl.formatMessage(dvPage.page, { page, pages: count }))
    },
    [scroller, count, intl],
  )

  // An outline entry chosen: its page.
  useEffect(() => {
    jumpRef.current = go
  }, [jumpRef, go])

  // The page asked for at the start, once the frames have their sizes (only once: later moves are the viewer's).
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !measured || !scroller) return
    started.current = true
    if (start === undefined || start <= 1) return
    // Quietly: the viewer says why it opened there when it needs to.
    const page = Math.min(start, count)
    const frame = frames.current.get(page)
    if (frame) scrollTo(scroller, frame.offsetTop - parseFloat(getComputedStyle(scroller).paddingTop || '0'))
    at.current = { page, ratio: 0 }
  }, [measured, scroller, start, count])

  const onTrouble = useCallback(
    (status: number | undefined) => {
      troubleTo.current?.(status)
    },
    [troubleTo],
  )

  // The text layers drawn now, and the search's words marked on them (E03 T6).
  const [layers, setLayers] = useState<ReadonlyMap<number, HTMLElement>>(() => new Map())
  const onLayer = useCallback((page: number, layer: HTMLElement | undefined) => {
    setLayers((known) => {
      if (known.get(page) === layer) return known
      const next = new Map(known)
      if (layer) next.set(page, layer)
      else next.delete(page)
      return next
    })
  }, [])
  useEffect(() => {
    if (!marks || !canMark()) return
    paintMarks([...layers.values()].flatMap((layer) => rangesIn(layer, marks)))
    return () => {
      paintMarks([])
    }
  }, [layers, marks])

  // The keys that move by pages, anywhere in the viewer (DocViewer has the zoom keys), but not in a field.
  useEffect(() => {
    if (!scroller) return
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return
      const to =
        event.key === 'PageDown'
          ? current + 1
          : event.key === 'PageUp'
            ? current - 1
            : event.key === 'Home'
              ? 1
              : event.key === 'End'
                ? count
                : undefined
      if (to === undefined) return
      event.preventDefault()
      go(to)
    }
    // In the capture phase: the dialog's focus handling stops some keys (End) on their way up.
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
    }
  }, [scroller, current, count, go])

  const onSize = useCallback((page: number, size: Size) => {
    setSizes((known) => {
      const had = known.get(page)
      if (had && Math.abs(had.width - size.width) < 0.5 && Math.abs(had.height - size.height) < 0.5) return known
      return new Map(known).set(page, size)
    })
  }, [])

  const alive = new Set(
    [...near].sort((a, b) => Math.abs(a - current) - Math.abs(b - current) || a - b).slice(0, MAX_ALIVE),
  )

  return (
    <>
      <div className="flex w-max min-w-full flex-col items-center gap-4">
        {Array.from({ length: count }, (_, i) => {
          const page = i + 1
          const size = sizes.get(page) ?? base
          const label = intl.formatMessage(dvPage.page, { page, pages: count })
          return (
            <div
              key={page}
              ref={(element) => {
                if (element) frames.current.set(page, element)
                else frames.current.delete(page)
              }}
              data-page={page}
              role="group"
              aria-label={label}
              className="relative shrink-0 bg-white shadow-sm"
              style={
                {
                  width: `${String(Math.floor(size.width * scale))}px`,
                  height: `${String(Math.floor(size.height * scale))}px`,
                  '--scale-factor': String(scale),
                  '--user-unit': '1',
                  '--total-scale-factor': String(scale),
                  '--scale-round-x': '1px',
                  '--scale-round-y': '1px',
                } as CSSProperties
              }
            >
              {alive.has(page) ? (
                <PageCanvas
                  pdf={pdf}
                  page={page}
                  scale={scale}
                  onSize={onSize}
                  onTrouble={onTrouble}
                  onLayer={onLayer}
                  views={views}
                />
              ) : null}
            </div>
          )
        })}
      </div>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </>
  )
}

/** One page drawn at [scale] and the device's pixel ratio, with its text layer; released when it goes. */
function PageCanvas({
  pdf,
  page,
  scale,
  onSize,
  onTrouble,
  onLayer,
  views,
}: {
  pdf: PDFDocumentProxy
  page: number
  scale: number
  onSize: (page: number, size: Size) => void
  onTrouble: (status: number | undefined) => void
  /** The page's text layer once its words are placed, and undefined as it goes. */
  onLayer: (page: number, layer: HTMLElement | undefined) => void
  views: PageViews | undefined
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const marked = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = canvas.current
    const layer = text.current
    const over = marked.current
    if (!target) return
    let cancelled = false
    let proxy: PDFPageProxy | undefined
    let task: RenderTask | undefined
    let words: TextLayer | undefined
    pdf.getPage(page).then(
      (got) => {
        if (cancelled) return
        proxy = got
        const viewport = got.getViewport({ scale })
        onSize(page, { width: viewport.width / scale, height: viewport.height / scale })
        const ratio = Math.min(
          window.devicePixelRatio || 1,
          Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height)),
        )
        target.width = Math.floor(viewport.width * ratio)
        target.height = Math.floor(viewport.height * ratio)
        task = got.render({
          canvas: target,
          viewport,
          ...(ratio === 1 ? {} : { transform: [ratio, 0, 0, ratio, 0, 0] }),
        })
        // Cancelled as the page goes: the frame stays blank. Failed (a range refused): the viewer is told.
        task.promise.catch((error: unknown) => {
          if (!cancelled && (error as { name?: unknown } | null)?.name !== 'RenderingCancelledException') {
            onTrouble(statusOf(error))
          }
        })
        if (layer) {
          words = new TextLayer({ textContentSource: got.streamTextContent(), container: layer, viewport })
          words.render().then(
            () => {
              if (cancelled) return
              onLayer(page, layer)
              const frame = target.parentElement
              if (views && over && frame) {
                views.set(page, {
                  page,
                  frame,
                  layer,
                  marks: over,
                  size: { width: viewport.width / scale, height: viewport.height / scale },
                })
              }
            },
            () => undefined,
          )
        }
      },
      (error: unknown) => {
        if (!cancelled) onTrouble(statusOf(error))
      },
    )
    return () => {
      cancelled = true
      task?.cancel()
      words?.cancel()
      onLayer(page, undefined)
      views?.set(page, undefined)
      layer?.replaceChildren()
      // Released now rather than when the garbage collector gets to it (memory on long papers).
      target.width = 0
      target.height = 0
      proxy?.cleanup()
    }
  }, [pdf, page, scale, onSize, onTrouble, onLayer, views])
  return (
    <>
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
      <div ref={text} className="doc-viewer-text" />
      {views ? <div ref={marked} className="doc-viewer-marks" /> : null}
    </>
  )
}
