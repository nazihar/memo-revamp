import { ChevronDown, Highlighter, Keyboard, PenLine, StickyNote, Undo2, type LucideIcon } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { ViewerSize } from '../use-viewer'
import { BarButton } from '../viewer-frame'
import { an, anv } from './annotate-messages'
import { allowed, COLOURS, colourOf, type Tool } from './colours'
import { ColourChoice } from './NoteCard'
import type { Colour } from './use-annotations'

type MarkTool = Exclude<Tool, 'read'>

const HINTS = { highlight: an.hintHighlight, note: an.hintNote, draw: an.hintDraw } as const
const PHONE_HINTS = { highlight: an.hintHighlightPhone, note: an.hintNotePhone, draw: an.hintDrawPhone } as const
const NAMES = { highlight: an.highlight, note: an.note, draw: an.draw } as const
const TOOLS: readonly { tool: MarkTool; icon: LucideIcon }[] = [
  { tool: 'highlight', icon: Highlighter },
  { tool: 'note', icon: StickyNote },
  { tool: 'draw', icon: PenLine },
]

interface ToolProps {
  colour: Colour
  onTool: (tool: Tool) => void
  onColour: (colour: Colour) => void
  onAddNote: () => void
  onUndo: () => void
  canUndo: boolean
}

/** A colour's dot: the fill (the ink for drawings) with the ink as its border. */
function Dot({ colour, tool, className }: { colour: Colour; tool: Tool; className?: string }) {
  const { fill, ink } = colourOf(colour)
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-3.5 shrink-0 rounded-full border-[1.5px]', className)}
      style={{ background: tool === 'draw' ? ink : fill, borderColor: ink }}
    />
  )
}

/**
 * The marking tools in the viewer's row (feature updates, item 10, boards 1 to 3): Highlight, Note, Draw and the colour.
 * The tool in use is shaded; pressing it again goes back to reading.
 */
export function ToolButtons({
  tool,
  size,
  colour,
  onTool,
  onColour,
}: Pick<ToolProps, 'colour' | 'onTool' | 'onColour'> & { tool: Tool; size: ViewerSize }) {
  const intl = useIntl()
  return (
    <div role="group" aria-label={intl.formatMessage(an.markThePage)} className="flex items-center gap-1.5">
      {TOOLS.map(({ tool: which, icon }) => (
        <BarButton
          key={which}
          icon={icon}
          label={intl.formatMessage(NAMES[which])}
          size={size}
          on={tool === which}
          pressed={tool === which}
          onClick={() => {
            onTool(tool === which ? 'read' : which)
          }}
        />
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              data-icon-tip=""
              className="gap-0.5 px-1.5 touch:px-2"
              aria-label={intl.formatMessage(anv.colourNamed, { colour: intl.formatMessage(an[colour]) })}
            />
          }
        >
          <Dot colour={colour} tool={tool} />
          <ChevronDown aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label={intl.formatMessage(an.colour)} className="min-w-56">
          <DropdownMenuRadioGroup
            value={colour}
            onValueChange={(value) => {
              const next = value as Colour
              if (allowed(tool, next)) onColour(next)
            }}
          >
            {COLOURS.map((c) => {
              const off = !allowed(tool, c.key)
              return (
                <DropdownMenuRadioItem key={c.key} value={c.key} disabled={off}>
                  <Dot colour={c.key} tool={tool} className={cn(off && 'opacity-40')} />
                  <span className="flex-1">{intl.formatMessage(an[c.key])}</span>
                  {off ? (
                    <span className="text-xs text-muted-foreground">{intl.formatMessage(an.notForHighlights)}</span>
                  ) : null}
                </DropdownMenuRadioItem>
              )
            })}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/**
 * What to do with the tool in use, floating over the top of the pages, so nothing moves when a tool is pressed (board 2):
 * Note adds "Add without a mouse" (the keyboard's way), Draw "Undo last line"; Done goes back to reading.
 */
export function ToolHint({
  tool,
  onTool,
  onAddNote,
  onUndo,
  canUndo,
}: Pick<ToolProps, 'onTool' | 'onAddNote' | 'onUndo' | 'canUndo'> & { tool: MarkTool }) {
  const intl = useIntl()
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2.5 z-8 flex justify-center">
      <div
        role="group"
        aria-label={intl.formatMessage(NAMES[tool])}
        className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[10px] border border-info-border bg-card py-1.5 ps-3.5 pe-1.5 text-sm text-card-foreground shadow-lg"
      >
        <p role="status">{intl.formatMessage(HINTS[tool])}</p>
        <span className="flex items-center gap-1.5">
          {tool === 'note' ? (
            <Button variant="outline" size="sm" onClick={onAddNote}>
              <Keyboard aria-hidden="true" />
              {intl.formatMessage(an.addNoMouse)}
            </Button>
          ) : null}
          {tool === 'draw' ? (
            <Button variant="outline" size="sm" disabled={!canUndo} onClick={onUndo}>
              <Undo2 aria-hidden="true" />
              {intl.formatMessage(an.undoStroke)}
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onTool('read')
            }}
          >
            {intl.formatMessage(an.done)}
          </Button>
        </span>
      </div>
    </div>
  )
}

/**
 * Phones (board 4): while a tool is in use, what to do, the colours as 44 px swatches and Done take the place of the bar
 * at the bottom; Note adds Add a note to this page, Draw Undo last line.
 */
export function ToolStrip({
  tool,
  colour,
  onTool,
  onColour,
  onAddNote,
  onUndo,
  canUndo,
}: ToolProps & { tool: MarkTool }) {
  const intl = useIntl()
  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(NAMES[tool])}
      className="flex shrink-0 flex-col gap-1 border-t bg-card px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p role="status" className="min-w-0 text-base font-medium">
          {intl.formatMessage(PHONE_HINTS[tool])}
        </p>
        {tool === 'note' ? (
          <Button variant="ghost" size="icon" aria-label={intl.formatMessage(an.addNoteHere)} onClick={onAddNote}>
            <Keyboard aria-hidden="true" />
          </Button>
        ) : null}
        {tool === 'draw' ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(an.undoStroke)}
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Undo2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2">
        <ColourChoice
          value={colour}
          forType={tool === 'highlight' ? 'HIGHLIGHT' : tool === 'draw' ? 'INK' : 'NOTE'}
          onChange={onColour}
          label={intl.formatMessage(an.colour)}
          phone
        />
        <Button
          size="lg"
          onClick={() => {
            onTool('read')
          }}
        >
          {intl.formatMessage(an.done)}
        </Button>
      </div>
    </div>
  )
}
