import { ArrowLeft, Minus, Plus } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useClosable } from '@/features/meetings/page/closable'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { dv, dvPage, wordsOf, type DocUse } from './doc-viewer-messages'
import type { Opening } from './use-pdf-document'
import { zoomIn, zoomOut, ZOOM_MAX, ZOOM_MIN, type Zoom } from './zoom'

export type { DocUse } from './doc-viewer-messages'
export type { Opening } from './use-pdf-document'

// PDF.js and the pages load with the first viewer opened, in a chunk of their own (NFR P5).
const DocPages = lazy(() => import('./DocPages'))

export interface DocViewerProps {
  /** A paper, a reader's copy of the minutes, the record or the committee type's template with a sample meeting. */
  use: DocUse
  title: string
  /**
   * Where the bytes are: a paper's address at once; a copy asks the server first (202 or 409 while it is made). Called
   * as the viewer opens, again after the `Retry-After` while it is being made, and on Try again.
   */
  open: () => Promise<Opening>
  /** After the viewer has closed itself, focus back on what opened it. */
  onClose: () => void
  /** Once the PDF has loaded (the agenda's "Opened" tick). */
  onOpened?: () => void
}

/**
 * The committee pages' document viewer (redesign E09 T3, design §5, research R7): the whole window, one way out (Back
 * with the use's words), the title, "n / m" and, on desktop, zoom −, Fit width and +. The pages scroll as one column
 * and render near the viewport only (DocPages). No download and no print. Focus starts on the pages; in the viewer PageUp,
 * PageDown, Home, End, +, − and 0 (fit) work; Escape is Back, and focus goes back to the opener. `PdfViewer` stays for
 * the memo pages.
 */
export function DocViewer({ use, title, open, onClose, onOpened }: DocViewerProps) {
  const intl = useIntl()
  const phone = usePhone()
  const dialog = useClosable(onClose)
  const words = wordsOf[use]
  const terms = useTerms()
  const column = useRef<HTMLDivElement>(null)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const attach = useCallback((element: HTMLDivElement | null) => {
    column.current = element
    setScroller(element)
  }, [])
  const [attempt, setAttempt] = useState(0)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [fit, setFit] = useState(1)
  const [at, setAt] = useState<{ page: number; pages: number }>()
  const scale = zoom === 'fit' ? fit : zoom

  // The zoom keys anywhere in the viewer (a modal: the focus cannot be elsewhere while it is open).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === '+' || event.key === '=') setZoom(zoomIn(scale))
      else if (event.key === '-' || event.key === '−') setZoom(zoomOut(scale))
      else if (event.key === '0') setZoom('fit')
      else return
      event.preventDefault()
    }
    // In the capture phase: the dialog's focus handling stops some keys (End) on their way up.
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
    }
  }, [scale])

  return (
    <Dialog
      open={dialog.open}
      onOpenChange={dialog.onOpenChange}
      title={title}
      size="full"
      initialFocus={column}
      bar={{
        start: (
          <Button
            variant="outline"
            size="room"
            onClick={() => {
              dialog.close()
            }}
          >
            <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
            {intl.formatMessage(words.back, terms)}
          </Button>
        ),
        end: at ? (
          <div className="flex shrink-0 items-center gap-1">
            <span className="px-1 text-sm text-muted-foreground tabular-nums">
              <span aria-hidden="true">{intl.formatMessage(dvPage.counter, at)}</span>
              <span className="sr-only">{intl.formatMessage(dvPage.page, at)}</span>
            </span>
            {phone ? null : (
              <>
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
                  variant="ghost"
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
              </>
            )}
          </div>
        ) : null,
      }}
    >
      <div
        ref={attach}
        role="region"
        aria-label={intl.formatMessage(dv.pages)}
        tabIndex={0}
        className="relative min-h-0 flex-1 overflow-auto bg-muted px-3 py-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
      >
        <Suspense fallback={<p role="status">{intl.formatMessage(words.opening)}</p>}>
          <DocPages
            use={use}
            open={open}
            attempt={attempt}
            scroller={scroller}
            scale={scale}
            onFit={setFit}
            onAt={setAt}
            onOpened={onOpened}
            onTryAgain={() => {
              setAt(undefined)
              setAttempt((n) => n + 1)
            }}
          />
        </Suspense>
      </div>
    </Dialog>
  )
}
