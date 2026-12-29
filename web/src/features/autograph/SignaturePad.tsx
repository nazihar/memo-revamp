import { Eraser, ImageUp, RotateCcw } from 'lucide-react'
import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { useIntl } from 'react-intl'
import { Button, buttonVariants } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { CropFrame } from './CropFrame'
import { sameBox } from './crop'
import {
  croppedPicture,
  drawn,
  drawnPicture,
  InkError,
  paint,
  photographedSignature,
  type Box,
  type Found,
  type Stroke,
} from './ink'
import { ag } from './messages'
import type { Ink } from './saved'

const PEN = 3
const MAX_BYTES = 15 * 1024 * 1024

/**
 * Where a person draws their signature, or chooses a picture of it (the "Saving your signature" board). [onInk] is told what
 * there is to save, and undefined when there is nothing. The picture is made in the browser: only its ink is sent.
 */
export function SignaturePad({
  onInk,
  large = false,
  error,
}: {
  onInk: (ink: Ink | undefined) => void
  /** The phone's page: more room to sign in. */
  large?: boolean
  /** What is wrong with what is there now. */
  error?: string | undefined
}) {
  const intl = useIntl()
  const errorId = useId()
  const [way, setWay] = useState<'draw' | 'upload'>('draw')
  return (
    <Tabs
      value={way}
      onValueChange={(next) => {
        setWay(next === 'upload' ? 'upload' : 'draw')
        onInk(undefined)
      }}
    >
      <TabsList look="segmented" aria-label={intl.formatMessage(ag.how)}>
        <TabsTrigger value="draw">{intl.formatMessage(ag.draw)}</TabsTrigger>
        <TabsTrigger value="upload">{intl.formatMessage(ag.upload)}</TabsTrigger>
      </TabsList>
      <TabsContent value="draw">
        <Draw large={large} onInk={onInk} describedBy={error ? errorId : undefined} />
      </TabsContent>
      <TabsContent value="upload">
        <Choose large={large} onInk={onInk} describedBy={error ? errorId : undefined} />
      </TabsContent>
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </Tabs>
  )
}

interface WayProps {
  large: boolean
  onInk: (ink: Ink | undefined) => void
  describedBy: string | undefined
}

/** The space's own look: paper on every theme. */
const paper = 'relative w-full rounded-lg border border-input bg-neutral-50'

function Draw({ large, onInk, describedBy }: WayProps) {
  const intl = useIntl()
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const [empty, setEmpty] = useState(true)

  /** The canvas at the screen's own resolution, with everything drawn so far. */
  const repaint = () => {
    const target = canvas.current
    const context = target?.getContext('2d')
    if (!target || !context) return
    const ratio = window.devicePixelRatio || 1
    const { width, height } = target.getBoundingClientRect()
    target.width = Math.round(width * ratio)
    target.height = Math.round(height * ratio)
    context.scale(ratio, ratio)
    paint(context, strokes.current, PEN)
  }
  useEffect(() => {
    repaint()
    if (!canvas.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(repaint)
    observer.observe(canvas.current)
    return () => {
      observer.disconnect()
    }
  }, [])

  const at = (event: PointerEvent, x = event.clientX, y = event.clientY) => {
    const box = event.currentTarget.getBoundingClientRect()
    return { x: x - box.left, y: y - box.top }
  }
  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    strokes.current.push([at(event)])
    setEmpty(false)
    repaint()
  }
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const stroke = strokes.current[strokes.current.length - 1]
    // Every point the pen went through, not only the last of this frame.
    const all = event.nativeEvent.getCoalescedEvents()
    for (const e of all.length ? all : [event.nativeEvent]) stroke?.push(at(event, e.clientX, e.clientY))
    repaint()
  }
  const end = () => {
    const now = strokes.current.map((s) => [...s])
    onInk(drawn(now) ? () => drawnPicture(now, PEN) : undefined)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={cn(paper, large ? 'h-72' : 'h-40')}>
        <span aria-hidden="true" className="absolute inset-x-[10%] bottom-[24%] border-b border-neutral-400" />
        <canvas
          ref={canvas}
          role="img"
          aria-label={intl.formatMessage(ag.space)}
          aria-describedby={describedBy}
          className="absolute inset-0 size-full cursor-crosshair touch-none"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            strokes.current = []
            setEmpty(true)
            onInk(undefined)
            repaint()
          }}
          disabled={empty}
        >
          <Eraser aria-hidden="true" />
          {intl.formatMessage(ag.clear)}
        </Button>
        <span className="text-xs text-muted-foreground">{intl.formatMessage(ag.onLine)}</span>
      </div>
    </div>
  )
}

function Choose({ large, onInk, describedBy }: WayProps) {
  const intl = useIntl()
  const hint = useId()
  const problemId = useId()
  const hintOfFrame = useId()
  const [found, setFound] = useState<Found>()
  const [frame, setFrame] = useState<Box>()
  // Another picture, or Reset: the frame's view starts again.
  const [round, setRound] = useState(0)
  const [problem, setProblem] = useState<string>()

  const keep = ({ picture }: Found, next: Box) => {
    setFrame(next)
    onInk(() => croppedPicture(picture, next))
  }
  const start = (next: Found) => {
    setFound(next)
    setRound((n) => n + 1)
    keep(next, next.frame)
  }

  const read = async (file: File) => {
    setProblem(undefined)
    setFound(undefined)
    onInk(undefined)
    if (file.size > MAX_BYTES) {
      setProblem(intl.formatMessage(ag.tooLarge))
      return
    }
    try {
      start(await photographedSignature(file))
    } catch (e) {
      setProblem(intl.formatMessage(e instanceof InkError && e.reason === 'noInk' ? ag.noInk : ag.unreadable))
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={cn(paper, 'flex items-center justify-center', large ? 'h-72' : found ? 'h-56' : 'h-40')}>
        {found && frame ? (
          <CropFrame
            key={round}
            picture={found.picture}
            frame={frame}
            onFrame={(next) => {
              keep(found, next)
            }}
            room={large ? 15 : 11}
            describedBy={hintOfFrame}
          />
        ) : (
          <p id={hint} className="max-w-sm p-4 text-center text-sm text-neutral-600">
            {intl.formatMessage(ag.chooseHint)}
          </p>
        )}
      </div>
      {found ? (
        <p id={hintOfFrame} className="text-xs text-muted-foreground">
          {intl.formatMessage(ag.frameHint)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <label
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'cursor-pointer has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
          )}
        >
          <ImageUp aria-hidden="true" />
          {intl.formatMessage(ag.choose)}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-describedby={[found ? undefined : hint, problem ? problemId : undefined, describedBy]
              .filter(Boolean)
              .join(' ')}
            aria-invalid={problem ? true : undefined}
            onChange={(e) => {
              const file = e.target.files?.item(0)
              if (file) void read(file)
              e.target.value = ''
            }}
          />
        </label>
        {found && frame ? (
          <Button
            type="button"
            variant="outline"
            disabled={sameBox(frame, found.frame)}
            onClick={() => {
              start(found)
            }}
          >
            <RotateCcw aria-hidden="true" />
            {intl.formatMessage(ag.reset)}
          </Button>
        ) : null}
      </div>
      {problem ? (
        <p id={problemId} role="alert" className="text-xs font-medium text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  )
}
