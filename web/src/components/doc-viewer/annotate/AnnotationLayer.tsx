import { Highlighter, MessageSquareText, StickyNote } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { PageView } from '../page-views'
import { an, anv } from './annotate-messages'
import { colourOf, type Tool } from './colours'
import { AuthorBadge } from './NoteCard'
import { FRAME, svgHeight, svgY, toFrame, type FramePoint, type FrameRect } from './frame'
import { sharedPlace } from './shared-notes'
import { StrokeRecorder, strokePath } from './tools'
import type { Colour, Mark, SharedMark, Stroke } from './use-annotations'

/**
 * A note shared with the reader (board A2): the author's initials in a dashed circle, read only; it opens the note's
 * card. 28 px target (44 px on phones).
 */
function SharedMarker({
  mark,
  phone,
  label,
  onOpen,
}: {
  mark: SharedMark
  phone: boolean
  label: string
  onOpen: () => void
}) {
  const [x, y] = sharedPlace(mark)
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      data-shared-marker=""
      data-mark-id={mark.id}
      className={cn(
        'pointer-events-auto absolute z-3 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring',
        phone ? 'size-11' : 'size-7',
      )}
      style={{ left: `${String(x / 100)}%`, top: `${String(y / 100)}%` }}
      onClick={onOpen}
    >
      <AuthorBadge name={mark.author.name} />
    </button>
  )
}

/** A note's marker: a 22 px face in the note's colour, centred on its point, with a 28 px target (44 px on phones). */
function Marker({
  id,
  point,
  colour,
  label,
  phone,
  ring,
  focusOn,
  onOpen,
  onMove,
  onMoved,
  onKey,
}: {
  /** The mark's id, for the focus to come back to it. */
  id?: string | undefined
  point: FramePoint
  colour: Colour
  label: string
  phone: boolean
  ring?: boolean | undefined
  /** Takes the focus when this changes to true (a new note placed from the keyboard). */
  focusOn?: boolean | undefined
  onOpen: () => void
  /** While dragged: the point under the pointer. */
  onMove: (point: FramePoint) => void
  /** Dragged and let go. */
  onMoved: () => void
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void
}) {
  const { fill, ink } = colourOf(colour)
  const self = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | undefined>(undefined)
  // A drag ends with a click on the marker: that click does not open it.
  const dragged = useRef(false)
  useEffect(() => {
    if (focusOn) self.current?.focus()
  }, [focusOn])
  const pointOf = (event: PointerEvent<HTMLButtonElement>): FramePoint | undefined => {
    const frame = self.current?.closest<HTMLElement>('[data-page]')
    if (!frame) return undefined
    const box = frame.getBoundingClientRect()
    return toFrame(event.clientX - box.left, event.clientY - box.top, box)
  }
  return (
    <button
      ref={self}
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      data-note-marker=""
      data-mark-id={id}
      className={cn(
        'pointer-events-auto absolute z-3 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer touch-none items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
        phone ? 'size-11' : 'size-7',
      )}
      style={{ left: `${String(point[0] / 100)}%`, top: `${String(point[1] / 100)}%` }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, y: event.clientY, moved: false }
      }}
      onPointerMove={(event) => {
        const was = drag.current
        if (!was) return
        if (!was.moved && Math.hypot(event.clientX - was.x, event.clientY - was.y) < 5) return
        was.moved = true
        const at = pointOf(event)
        if (at) onMove(at)
      }}
      onPointerUp={() => {
        const was = drag.current
        drag.current = undefined
        if (was?.moved) {
          dragged.current = true
          onMoved()
        }
      }}
      onPointerCancel={() => {
        drag.current = undefined
      }}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false
          return
        }
        onOpen()
      }}
      onKeyDown={onKey}
    >
      <span
        aria-hidden="true"
        className="flex size-[22px] items-center justify-center rounded-[5px] border-[1.5px] text-[#14532d]"
        style={{
          background: fill,
          borderColor: ink,
          ...(ring ? { boxShadow: '0 0 0 2px #fff, 0 0 0 4px #2563eb' } : {}),
        }}
      >
        <StickyNote className="size-[13px]" />
      </span>
    </button>
  )
}

/** The drawing surface over a page while Draw is on: strokes from a pen, a mouse or a finger. */
function DrawSurface({ view, ink, onStroke }: { view: PageView; ink: string; onStroke: (stroke: Stroke) => void }) {
  const path = useRef<SVGPathElement>(null)
  const recorder = useRef<StrokeRecorder | undefined>(undefined)
  const add = (event: PointerEvent<HTMLDivElement>) => {
    const rec = recorder.current
    if (!rec) return
    const box = event.currentTarget.getBoundingClientRect()
    const native = event.nativeEvent
    const all = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
    for (const e of all.length ? all : [native]) {
      if (!rec.add(e.clientX - box.left, e.clientY - box.top, box)) break
    }
    path.current?.setAttribute('d', strokePath(rec.points, view.size))
  }
  const end = (keep: boolean) => {
    const rec = recorder.current
    recorder.current = undefined
    path.current?.setAttribute('d', '')
    if (keep && rec && rec.points.length >= 2) onStroke(rec.stroke())
  }
  return (
    <div
      data-draw-surface=""
      className="pointer-events-auto absolute inset-0 z-4 cursor-crosshair touch-none"
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        recorder.current = new StrokeRecorder()
        add(event)
      }}
      onPointerMove={add}
      onPointerUp={() => {
        end(true)
      }}
      onPointerCancel={() => {
        end(false)
      }}
    >
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${String(FRAME)} ${String(svgHeight(view.size))}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path ref={path} fill="none" stroke={ink} strokeWidth={30} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

/** A new note being placed: where it is, and whether it is being moved (from the keyboard) or written. */
export interface FreshNote {
  page: number
  point: FramePoint
  stage: 'moving' | 'writing'
}

/**
 * One page's marks (board A2), drawn into the page's marks element while the page is near the screen: highlights in
 * their colour over the words, drawings, and each note's marker (a button: Enter opens it, the arrow keys move it, a
 * pointer drags it). While Draw is on, a drawing surface takes the pointer; while Note is on, a click places a note.
 * The selection's bar ("Highlight", "Highlight and add a note") and a mark's card on desktop sit here too, by the words.
 * Notes shared with the reader (E04 T6) are drawn in a dashed outline with the author's initials, read only, unless the
 * reader hid them ([shared] empty).
 */
export function AnnotationLayer({
  view,
  marks,
  shared,
  moved,
  tool,
  colour,
  phone,
  fresh,
  freshColour,
  focusFresh,
  card,
  selection,
  sharedLabel: labelOf,
  onOpen,
  onOpenShared,
  onMove,
  onMoved,
  onNoteKey,
  onFreshKey,
  onFreshOpen,
  onFreshMove,
  onPlace,
  onStroke,
  onPick,
  onHighlight,
  onHighlightAndNote,
}: {
  view: PageView
  marks: readonly Mark[]
  /** Notes shared with the reader on this page (none while they are hidden). */
  shared: readonly SharedMark[]
  /** Notes being moved: their points until the move is saved. */
  moved: ReadonlyMap<string, FramePoint>
  tool: Tool
  colour: Colour
  phone: boolean
  fresh?: FreshNote | undefined
  freshColour: Colour
  focusFresh: boolean
  /** A mark's card on desktop, and where (the mark's place in the frame). */
  card?: { at: FramePoint; node: ReactNode } | undefined
  /** The selection's bar, at the selection's first rectangle on this page. */
  selection?: FrameRect | undefined
  /** The name of somebody else's mark, where it is not "shared with you" (a memo's sent comment). */
  sharedLabel?: ((mark: SharedMark) => string) | undefined
  onOpen: (mark: Mark) => void
  onOpenShared: (mark: SharedMark) => void
  onMove: (mark: Mark, point: FramePoint) => void
  onMoved: (mark: Mark) => void
  onNoteKey: (mark: Mark, event: KeyboardEvent<HTMLButtonElement>) => void
  onFreshKey: (event: KeyboardEvent<HTMLButtonElement>) => void
  onFreshOpen: () => void
  onFreshMove: (point: FramePoint) => void
  onPlace: (point: FramePoint) => void
  onStroke: (stroke: Stroke) => void
  /** A click on the page (not on a marker): the frame point, to open a highlight or drawing under it. */
  onPick: (point: FramePoint) => void
  onHighlight: () => void
  onHighlightAndNote: () => void
}) {
  const intl = useIntl()
  const { page, size } = view
  const height = svgHeight(size)
  // A click on the page's words in Read or Highlight: a mark under it opens (not while words are being selected).
  const picked = useRef(onPick)
  useEffect(() => {
    picked.current = onPick
  })
  useEffect(() => {
    const frame = view.frame
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null
      if (target?.closest('button, [role="dialog"], [role="toolbar"], [data-draw-surface]')) return
      const chosen = frame.ownerDocument.getSelection()
      if (chosen && !chosen.isCollapsed) return
      const box = frame.getBoundingClientRect()
      picked.current(toFrame(event.clientX - box.left, event.clientY - box.top, box))
    }
    frame.addEventListener('click', onClick)
    return () => {
      frame.removeEventListener('click', onClick)
    }
  }, [view.frame])

  const highlights = marks.filter((m) => m.type === 'HIGHLIGHT')
  const drawings = marks.filter((m) => m.type === 'INK')
  const sharedHighlights = shared.filter((m) => m.type === 'HIGHLIGHT')
  const sharedDrawings = shared.filter((m) => m.type === 'INK')
  const sharedLabel = (m: SharedMark) =>
    labelOf?.(m) ??
    intl.formatMessage(
      m.type === 'NOTE' ? anv.sharedNote : m.type === 'HIGHLIGHT' ? anv.sharedHighlight : anv.sharedDrawing,
      { name: m.author.name },
    )
  const notes = marks.filter((m) => m.type === 'NOTE' && m.point)
  const pct = (n: number) => `${String(n / 100)}%`

  return (
    <>
      {/* Highlights multiply with the drawn page, so the words show through them; drawings lie over it. */}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${String(FRAME)} ${String(height)}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible mix-blend-multiply"
      >
        <g>
          {highlights.map((m) =>
            (m.rects ?? []).map((r, i) => (
              <rect
                key={`${m.id}-${String(i)}`}
                data-mark={m.id}
                x={r[0]}
                y={svgY(r[1], size)}
                width={r[2]}
                height={svgY(r[3], size)}
                rx={8}
                fill={colourOf(m.colour).fill}
              />
            )),
          )}
          {sharedHighlights.map((m) =>
            (m.rects ?? []).map((r, i) => (
              <rect
                key={`${m.id}-${String(i)}`}
                data-shared={m.id}
                x={r[0]}
                y={svgY(r[1], size)}
                width={r[2]}
                height={svgY(r[3], size)}
                rx={8}
                fill={colourOf(m.colour).fill}
                stroke="#db2777"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            )),
          )}
        </g>
      </svg>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${String(FRAME)} ${String(height)}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        {sharedDrawings.map((m) => (
          <g key={m.id} data-shared={m.id} opacity={0.85}>
            {(m.strokes ?? []).map((s, i) => (
              <path
                key={String(i)}
                d={strokePath(s.points, size)}
                fill="none"
                stroke={colourOf(m.colour).ink}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>
        ))}
        {drawings.map((m) => (
          <g key={m.id} data-mark={m.id}>
            {(m.strokes ?? []).map((s, i) => (
              <path
                key={String(i)}
                d={strokePath(s.points, size)}
                fill="none"
                stroke={colourOf(m.colour).ink}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>
        ))}
      </svg>
      {notes.map((m) => {
        const point = moved.get(m.id) ?? m.point ?? [0, 0]
        return (
          <Marker
            key={m.id}
            id={m.id}
            point={point}
            colour={m.colour}
            phone={phone}
            label={
              m.text
                ? intl.formatMessage(anv.noteMarker, { page, text: m.text })
                : intl.formatMessage(anv.noteMarkerEmpty, { page })
            }
            onOpen={() => {
              onOpen(m)
            }}
            onMove={(at) => {
              onMove(m, at)
            }}
            onMoved={() => {
              onMoved(m)
            }}
            onKey={(event) => {
              onNoteKey(m, event)
            }}
          />
        )
      })}
      {shared.map((m) => (
        <SharedMarker
          key={m.id}
          mark={m}
          phone={phone}
          label={sharedLabel(m)}
          onOpen={() => {
            onOpenShared(m)
          }}
        />
      ))}
      {fresh ? (
        <>
          <Marker
            point={fresh.point}
            colour={freshColour}
            phone={phone}
            ring
            focusOn={focusFresh}
            label={intl.formatMessage(anv.newMarker, { page })}
            onOpen={onFreshOpen}
            onMove={onFreshMove}
            onMoved={() => undefined}
            onKey={onFreshKey}
          />
          {fresh.stage === 'moving' ? (
            <div
              role="note"
              className="absolute z-4 max-w-[280px] rounded-lg border bg-card px-2.5 py-2 text-xs text-card-foreground shadow-lg"
              style={{
                top: `calc(${pct(fresh.point[1])} + 20px)`,
                ...(fresh.point[0] > FRAME / 2
                  ? { right: pct(FRAME - fresh.point[0]) }
                  : { left: pct(fresh.point[0]) }),
              }}
            >
              {intl.formatMessage(phone ? an.movingTipPhone : an.movingTip)}
            </div>
          ) : null}
        </>
      ) : null}
      {tool === 'draw' ? <DrawSurface view={view} ink={colourOf(colour).ink} onStroke={onStroke} /> : null}
      {tool === 'note' && !fresh ? (
        <div
          data-draw-surface=""
          className="pointer-events-auto absolute inset-0 z-2 cursor-copy"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            onPlace(toFrame(event.clientX - box.left, event.clientY - box.top, box))
          }}
        />
      ) : null}
      {selection ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(an.selected)}
          className={cn(
            'pointer-events-auto absolute z-4 flex gap-0.5 rounded-[10px] border bg-card p-1 shadow-lg',
            phone && 'inset-x-[2%]',
          )}
          style={{
            top: `max(0px, calc(${pct(selection[1])} - ${phone ? '56px' : '44px'}))`,
            ...(phone ? {} : { left: pct(Math.min(selection[0], FRAME * 0.6)) }),
          }}
          onPointerDown={(event) => {
            // Keeps the words selected while a button is pressed.
            event.preventDefault()
          }}
        >
          <Button variant="outline" size={phone ? 'lg' : 'default'} onClick={onHighlight}>
            <Highlighter aria-hidden="true" />
            {intl.formatMessage(an.highlight)}
          </Button>
          <Button variant="outline" size={phone ? 'lg' : 'default'} onClick={onHighlightAndNote}>
            <MessageSquareText aria-hidden="true" />
            {intl.formatMessage(an.highlightAndNote)}
          </Button>
        </div>
      ) : null}
      {card ? (
        <div
          className="absolute z-5"
          style={{
            top: `calc(${pct(card.at[1])} + 18px)`,
            ...(card.at[0] > FRAME / 2
              ? { right: pct(Math.max(FRAME - card.at[0] - 200, 0)) }
              : { left: pct(card.at[0]) }),
          }}
        >
          {card.node}
        </div>
      ) : null}
    </>
  )
}
