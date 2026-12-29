import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { moved, viewAround, widened, type Grip } from './crop'
import type { Box } from './ink'
import { ag } from './messages'

const corners: readonly (Grip & { look: string })[] = [
  { x: -1, y: -1, look: '-top-6 -left-6 cursor-nwse-resize' },
  { x: 1, y: -1, look: '-top-6 -right-6 cursor-nesw-resize' },
  { x: -1, y: 1, look: '-bottom-6 -left-6 cursor-nesw-resize' },
  { x: 1, y: 1, look: '-right-6 -bottom-6 cursor-nwse-resize' },
]
const sides: readonly (Grip & { name: (typeof ag)[keyof typeof ag]; look: string; bar: string })[] = [
  { x: -1, y: 0, name: ag.frameLeft, look: 'inset-y-0 -left-5 w-8 cursor-ew-resize', bar: 'h-6 w-1.5' },
  { x: 0, y: -1, name: ag.frameTop, look: 'inset-x-0 -top-5 h-8 cursor-ns-resize', bar: 'h-1.5 w-6' },
  { x: 1, y: 0, name: ag.frameRight, look: 'inset-y-0 -right-5 w-8 cursor-ew-resize', bar: 'h-6 w-1.5' },
  { x: 0, y: 1, name: ag.frameBottom, look: 'inset-x-0 -bottom-5 h-8 cursor-ns-resize', bar: 'h-1.5 w-6' },
]
const ARROWS: Record<string, readonly [number, number] | undefined> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/**
 * The picture a person chose, with a frame around the part that is kept. The sides and corners are dragged with a mouse,
 * pen or finger; each side also moves with the arrow keys. Only the part of the picture around the frame is shown, and more
 * of it once the frame is moved to its edge.
 */
export function CropFrame({
  picture,
  frame,
  onFrame,
  room,
  describedBy,
}: {
  picture: HTMLCanvasElement
  frame: Box
  onFrame: (frame: Box) => void
  /** How high it may be, in rem. */
  room: number
  describedBy: string
}) {
  const intl = useIntl()
  const canvas = useRef<HTMLCanvasElement>(null)
  const held = useRef<{ x: number; y: number; frame: Box }>(undefined)
  const [view, setView] = useState(() => viewAround(frame, picture))
  const least = Math.max(16, view.width * 0.05)

  useEffect(() => {
    const target = canvas.current
    if (!target) return
    target.width = view.width
    target.height = view.height
    target.getContext('2d')?.drawImage(picture, -view.left, -view.top)
  }, [picture, view])

  const grab = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    event.currentTarget.setPointerCapture(event.pointerId)
    held.current = { x: event.clientX, y: event.clientY, frame }
  }
  const drag = (event: PointerEvent<HTMLElement>, grip: Grip) => {
    const from = held.current
    const shown = canvas.current?.getBoundingClientRect().width
    if (!from || !shown || !event.isPrimary) return
    const scale = view.width / shown
    const dx = (event.clientX - from.x) * scale
    const dy = (event.clientY - from.y) * scale
    onFrame(moved(from.frame, grip, dx, dy, picture, least))
  }
  const drop = () => {
    if (!held.current) return
    held.current = undefined
    setView(widened(view, frame, picture))
  }
  const press = (event: KeyboardEvent, grip: Grip) => {
    const [x, y] = ARROWS[event.key] ?? [0, 0]
    // A side moves only across itself.
    if (x * grip.x === 0 && y * grip.y === 0) return
    event.preventDefault()
    const step = Math.max(1, view.width * 0.02)
    const next = moved(frame, grip, x * step, y * step, picture, least)
    onFrame(next)
    setView(widened(view, next, picture))
  }
  const gripping = (grip: Grip) => ({
    onPointerDown: grab,
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      drag(event, grip)
    },
    onPointerUp: drop,
    onPointerCancel: drop,
  })
  const share = (part: number, whole: number) => `${String((part / whole) * 100)}%`
  const place = {
    left: share(frame.left - view.left, view.width),
    top: share(frame.top - view.top, view.height),
    width: share(frame.width, view.width),
    height: share(frame.height, view.height),
  }
  /** Where a side is, from the left or, for the top and bottom ones, from below: the arrow up makes it more. */
  const valueOf = (grip: Grip) =>
    Math.round(
      grip.x
        ? ((frame.left + (grip.x > 0 ? frame.width : 0)) / picture.width) * 100
        : 100 - ((frame.top + (grip.y > 0 ? frame.height : 0)) / picture.height) * 100,
    )

  return (
    <div className="flex size-full items-center justify-center p-6">
      <div
        className="relative"
        style={{
          width: `min(100%, ${String((room * view.width) / view.height)}rem)`,
          aspectRatio: `${String(view.width)} / ${String(view.height)}`,
        }}
      >
        <canvas
          ref={canvas}
          role="img"
          aria-label={intl.formatMessage(ag.chosen)}
          className="absolute inset-0 size-full"
        />
        {/* What is outside the frame is paler. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute shadow-[0_0_0_200rem_rgb(250_250_250/0.7)]" style={place} />
        </div>
        <div
          role="group"
          aria-label={intl.formatMessage(ag.frame)}
          aria-describedby={describedBy}
          className="absolute border border-neutral-900"
          style={place}
        >
          {sides.map(({ x, y, name, look, bar }) => (
            <div
              key={name.id}
              role="slider"
              tabIndex={0}
              aria-label={intl.formatMessage(name)}
              aria-orientation={x ? 'horizontal' : 'vertical'}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={valueOf({ x, y })}
              className={cn('group absolute flex touch-none items-center justify-center outline-none', look)}
              onKeyDown={(event) => {
                press(event, { x, y })
              }}
              {...gripping({ x, y })}
            >
              <span
                className={cn(
                  'rounded-full border border-white bg-neutral-900 group-focus-visible:ring-[3px] group-focus-visible:ring-blue-600',
                  bar,
                )}
              />
            </div>
          ))}
          {corners.map(({ x, y, look }) => (
            <div
              key={look}
              aria-hidden="true"
              className={cn('absolute flex size-11 touch-none items-center justify-center', look)}
              {...gripping({ x, y })}
            >
              <span className="size-3 rounded-full border border-white bg-neutral-900" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
