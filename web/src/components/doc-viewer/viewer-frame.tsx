import { ChevronRight, Lock, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { dv, dvPage } from './doc-viewer-messages'
import { bvv } from './book-viewer-messages'
import type { ViewerSize } from './use-viewer'
import { zoomIn, zoomOut, ZOOM_MAX, ZOOM_MIN, type Zoom } from './zoom'

/**
 * The parts every reading page with marks is made of (feature updates, item 10; boards 1, 3, 4 and 5 of
 * `docs/design/web-ui/feature-updates/viewer.mjs`): the row of tools under the bar, its buttons, the panels on either
 * side, and the phone's bar at the bottom. The board book viewer and the memo's reading page differ in which buttons
 * they pass, not in how these look.
 */

/**
 * A button of the viewer's bars: outlined with its words on a wide window, its icon alone (44 px on touch screens, the
 * words as its name and tooltip) on a narrow one. [on] shades it: its panel is open, or its tool is in use.
 */
export function BarButton({
  icon: Icon,
  label,
  size,
  on,
  panelId,
  pressed,
  disabled,
  onClick,
}: {
  icon: LucideIcon
  label: string
  size: ViewerSize
  on?: boolean
  /** The panel it opens (it says whether that is open). */
  panelId?: string
  /** A tool that stays on until pressed again. */
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  const words = size === 'wide'
  return (
    <Button
      variant={words ? 'outline' : 'ghost'}
      size={words ? 'default' : 'icon'}
      className={cn(words && 'touch:px-3', on && 'bg-active aria-expanded:bg-active')}
      disabled={disabled}
      {...(words ? {} : { 'aria-label': label })}
      {...(panelId ? { 'aria-expanded': Boolean(on) } : {})}
      {...(panelId && on ? { 'aria-controls': panelId } : {})}
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      {words ? label : null}
    </Button>
  )
}

/** The row under the bar: finding one's place at the start, zoom and the page in the middle, marking at the end. */
export function ToolsBar({ start, middle, end }: { start: ReactNode; middle: ReactNode; end: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b bg-card px-3 py-1.5 sm:px-4">
      <div className="flex flex-1 items-center gap-1.5">{start}</div>
      <div className="flex shrink-0 items-center gap-0.5">{middle}</div>
      <div className="flex flex-1 items-center justify-end gap-1.5">{end}</div>
    </div>
  )
}

/** "5 / 17", read out as "Page 5 of 17". */
export function PageCounter({ at }: { at: { page: number; pages: number } | undefined }) {
  const intl = useIntl()
  if (!at) return null
  return (
    <span className="px-1 text-sm whitespace-nowrap text-muted-foreground tabular-nums">
      <span aria-hidden="true">{intl.formatMessage(dvPage.counter, at)}</span>
      <span className="sr-only">{intl.formatMessage(dvPage.page, at)}</span>
    </span>
  )
}

/** Zoom out, Fit width, Zoom in. */
export function ZoomButtons({
  zoom,
  scale,
  onZoom,
}: {
  zoom: Zoom
  /** The scale shown now (Fit width comes to one). */
  scale: number
  onZoom: (zoom: Zoom) => void
}) {
  const intl = useIntl()
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={intl.formatMessage(dv.zoomOut)}
        disabled={scale <= ZOOM_MIN}
        onClick={() => {
          onZoom(zoomOut(scale))
        }}
      >
        <Minus aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        className="touch:px-3"
        aria-pressed={zoom === 'fit'}
        onClick={() => {
          onZoom('fit')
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
          onZoom(zoomIn(scale))
        }}
      >
        <Plus aria-hidden="true" />
      </Button>
    </>
  )
}

/**
 * A panel of the viewer: beside the pages on a wide window (264 px at the start, 300 px at the end), over them on a
 * narrow one, and a bottom sheet over them on phones (with a dimmed backdrop that closes it). Its heading and a close
 * button; over the pages it takes the focus as it opens.
 */
export function PanelFrame({
  id,
  title,
  size,
  side = 'start',
  onClose,
  children,
}: {
  id: string
  title: string
  size: ViewerSize
  side?: 'start' | 'end'
  onClose: () => void
  children: ReactNode
}) {
  const intl = useIntl()
  const phone = size === 'phone'
  const headingId = `${id}-title`
  const frame = useRef<HTMLElement>(null)
  // Over the pages it takes the focus, unless something in it already has it (Search's field; E03 T6).
  useEffect(() => {
    if (size !== 'wide' && !frame.current?.contains(document.activeElement)) frame.current?.focus()
  }, [size])
  const close = intl.formatMessage(bvv.closePanel, { panel: title })
  const head = (
    <div
      className={cn(
        'flex shrink-0 items-center justify-between gap-2',
        phone ? 'ps-4 pe-2 pb-2' : 'ps-4 pe-2 pt-2.5 pb-1.5',
      )}
    >
      <h2 id={headingId} className="text-base font-semibold">
        {title}
      </h2>
      <Button variant="ghost" size={phone ? 'icon' : 'icon-sm'} aria-label={close} onClick={onClose}>
        <X aria-hidden="true" />
      </Button>
    </div>
  )
  const body = <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3">{children}</div>
  if (phone) {
    return (
      <>
        <button
          type="button"
          tabIndex={-1}
          aria-label={close}
          className="absolute inset-0 z-10 cursor-default bg-black/40"
          onClick={onClose}
        />
        <section
          ref={frame}
          id={id}
          tabIndex={-1}
          aria-labelledby={headingId}
          className="absolute inset-x-0 bottom-0 z-11 flex max-h-[78%] flex-col rounded-t-2xl bg-card pt-2 shadow-xl outline-none"
        >
          <span aria-hidden="true" className="mb-1 h-1 w-10 self-center rounded-full bg-chip" />
          {head}
          {body}
        </section>
      </>
    )
  }
  return (
    <section
      ref={frame}
      id={id}
      tabIndex={-1}
      aria-labelledby={headingId}
      className={cn(
        'flex min-h-0 shrink-0 flex-col bg-background outline-none',
        side === 'start' ? 'w-66 border-e' : 'w-75 border-s',
        size === 'narrow' && ['absolute inset-y-0 z-10 max-w-[85%] shadow-xl', side === 'start' ? 'start-0' : 'end-0'],
      )}
    >
      {head}
      {body}
    </section>
  )
}

/** One button of the phone's bar. */
export interface PhoneBarItem {
  key: string
  icon: LucideIcon
  label: string
  on: boolean
  onClick: () => void
}

/** The phone's main buttons at the bottom, near the thumb: an icon over its word, the one whose sheet is open shaded. */
export function PhoneBar({ items, label, panelId }: { items: PhoneBarItem[]; label: string; panelId: string }) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex shrink-0 gap-0.5 border-t bg-card px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      {items.map(({ key, icon: Icon, label: words, on, onClick }) => (
        <button
          key={key}
          type="button"
          aria-expanded={on}
          {...(on ? { 'aria-controls': panelId } : {})}
          onClick={onClick}
          className={cn(
            'flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-xs font-medium',
            on && 'bg-chip',
          )}
        >
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          <span className="max-w-full truncate">{words}</span>
        </button>
      ))}
    </div>
  )
}

/** A row of a phone sheet (Mark up, More): its icon, words and what it does under them; [more] opens another list. */
export function SheetRow({
  icon: Icon,
  label,
  hint,
  more = false,
  current,
  onClick,
}: {
  icon: LucideIcon
  label: string
  hint?: string | undefined
  more?: boolean
  /** The one shown now, in a list of versions. */
  current?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      {...(current ? { 'aria-current': 'true' as const } : {})}
      onClick={onClick}
      className={cn(
        'flex min-h-12 w-full cursor-pointer items-center gap-3 border-t px-1 py-2 text-start text-base first:border-t-0',
        current && 'font-semibold',
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{label}</span>
        {hint ? <span className="text-sm font-normal text-muted-foreground">{hint}</span> : null}
      </span>
      {more ? <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" /> : null}
    </button>
  )
}

/** Who sees the marks, with its lock: under the Notes heading and in the Mark up sheet. */
export function PrivateLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-meta text-muted-foreground">
      <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

/** A band under the bars: a newer version is ready, or this is an earlier one, with the way to the other. */
export function ViewerNotice({
  phone,
  tone,
  icon,
  action,
  children,
}: {
  phone: boolean
  tone: 'info' | 'warn'
  icon: ReactNode
  action: ReactNode
  children: ReactNode
}) {
  return (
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
        <span>{children}</span>
      </p>
      {action}
    </div>
  )
}
