import { Minus, Plus } from 'lucide-react'
import { useCallback, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import DocPages from '@/components/doc-viewer/DocPages'
import { dv, dvPage } from '@/components/doc-viewer/doc-viewer-messages'
import { PageViews, type PageView } from '@/components/doc-viewer/page-views'
import type { Opening } from '@/components/doc-viewer/use-pdf-document'
import { zoomIn, zoomOut, ZOOM_MAX, ZOOM_MIN, type Zoom } from '@/components/doc-viewer/zoom'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { sm } from './signature-messages'

/** A page is not drawn wider than this by itself; the zoom goes further. */
const WIDEST = 1.35

/**
 * The memo's document page by page (its PDF), with something drawn over the pages ([over]) and a page of ours after them
 * ([after]). Loaded only by the pages that show signatures (PDF.js with it).
 */
export default function MemoPages({
  fileId,
  versionId,
  over,
  after,
  className,
  scrollerRef,
  onPage,
  ...pointer
}: {
  fileId: string
  versionId: string
  over: (views: ReadonlyMap<number, PageView>) => ReactNode
  after?: ReactNode
  className?: string
  /** The scrolling column, for a page that works on the pages in it. */
  scrollerRef?: (element: HTMLDivElement | null) => void
  /** The page most in view, from 1. */
  onPage?: (page: number) => void
} & Pick<React.ComponentProps<'div'>, 'onClick' | 'onPointerMove' | 'onPointerLeave'>) {
  const intl = useIntl()
  const [views] = useState(() => new PageViews())
  const drawn = useSyncExternalStore(views.subscribe, views.snapshot)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [fit, setFit] = useState(1)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [at, setAt] = useState<{ page: number; pages: number }>()
  const scale = zoom === 'fit' ? Math.min(fit, WIDEST) : zoom
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      setScroller(element)
      scrollerRef?.(element)
    },
    [scrollerRef],
  )
  const open = useCallback(
    (): Promise<Opening> =>
      Promise.resolve({ state: 'ready', url: `/api/v1/files/${fileId}/versions/${versionId}/renditions/pdf` }),
    [fileId, versionId],
  )
  const moved = useCallback(
    (now: { page: number; pages: number }) => {
      setAt(now)
      onPage?.(now.page)
    },
    [onPage],
  )
  return (
    <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', className)}>
      {at ? (
        <div
          role="group"
          aria-label={intl.formatMessage(sm.zoom)}
          className="flex shrink-0 items-center justify-center gap-1 border-b bg-background px-3 py-1"
        >
          <span className="px-2 text-sm text-muted-foreground tabular-nums">
            <span aria-hidden="true">{intl.formatMessage(dvPage.counter, at)}</span>
            <span className="sr-only">{intl.formatMessage(dvPage.page, at)}</span>
          </span>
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
            size="sm"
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
        </div>
      ) : null}
      {/* The pointer handlers are an addition: whatever they do has a button of its own beside the pages. */}
      <div
        ref={attach}
        role="region"
        aria-label={intl.formatMessage(dv.pages)}
        // Scrolls with the keyboard.
        tabIndex={0}
        className="relative min-h-0 flex-1 overflow-auto bg-muted px-3 py-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
        {...pointer}
      >
        <DocPages
          use="memo"
          open={open}
          attempt={attempt}
          scroller={scroller}
          scale={scale}
          onFit={setFit}
          onAt={moved}
          onTryAgain={() => {
            setAt(undefined)
            setAttempt((n) => n + 1)
          }}
          views={views}
        />
        {at && after ? (
          <div
            className="mx-auto mt-4 bg-white shadow-sm"
            style={
              {
                width: `${String(Math.floor(595 * scale))}px`,
                minHeight: `${String(Math.floor(420 * scale))}px`,
                padding: `${String(Math.floor(48 * scale))}px`,
                '--scale-factor': String(scale),
              } as CSSProperties
            }
          >
            {after}
          </div>
        ) : null}
        {over(drawn)}
      </div>
    </div>
  )
}
