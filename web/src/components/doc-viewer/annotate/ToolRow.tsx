import { ChevronDown, Highlighter, Lock, MousePointer2, PenLine, Plus, StickyNote, Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'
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
import { an, anv } from './annotate-messages'
import { allowed, COLOURS, colourOf, type Tool } from './colours'
import { ColourChoice } from './NoteCard'
import type { Colour } from './use-annotations'

/** The tool's name and what to do with it (board A1), on desktop or phones. */
function hintOf(tool: Tool, phone: boolean) {
  if (tool === 'highlight') return phone ? an.hintHighlightPhone : an.hintHighlight
  if (tool === 'note') return phone ? an.hintNotePhone : an.hintNote
  return phone ? an.hintDrawPhone : an.hintDraw
}

const NAMES = { highlight: an.highlight, note: an.note, draw: an.draw } as const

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
 * The tools under the viewer's bar on desktop (board A1): Read (the default), Highlight, Note, Draw and the colour; then
 * what to do with the tool that is on, or in Read that notes are private; Note adds "Add a note to this page" (the
 * keyboard's way), Draw "Undo last stroke"; Done goes back to Read.
 */
export function ToolRow({
  tool,
  colour,
  onTool,
  onColour,
  onAddNote,
  onUndo,
  canUndo,
}: {
  tool: Tool
  colour: Colour
  onTool: (tool: Tool) => void
  onColour: (colour: Colour) => void
  onAddNote: () => void
  onUndo: () => void
  canUndo: boolean
}) {
  const intl = useIntl()
  const button = (which: Tool, icon: ReactNode, label: string) => (
    <Button
      variant="ghost"
      aria-pressed={tool === which}
      className={cn(tool === which && 'bg-active')}
      onClick={() => {
        onTool(which)
      }}
    >
      {icon}
      {label}
    </Button>
  )
  const name = intl.formatMessage(an[colour])
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b bg-card px-3 py-1">
      <div role="group" aria-label={intl.formatMessage(an.markThePage)} className="flex items-center gap-0.5">
        {button('read', <MousePointer2 aria-hidden="true" />, intl.formatMessage(an.read))}
        {button('highlight', <Highlighter aria-hidden="true" />, intl.formatMessage(an.highlight))}
        {button('note', <StickyNote aria-hidden="true" />, intl.formatMessage(an.note))}
        {button('draw', <PenLine aria-hidden="true" />, intl.formatMessage(an.draw))}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                className="gap-0.5 px-1.5"
                aria-label={intl.formatMessage(anv.colourNamed, { colour: name })}
                title={intl.formatMessage(anv.colourNamed, { colour: name })}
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
      <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
      <p role="status" className="flex min-w-0 flex-1 items-center gap-2 text-meta">
        {tool === 'read' ? (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
            {intl.formatMessage(an.private)}
          </span>
        ) : (
          <>
            <strong className="font-semibold">{intl.formatMessage(NAMES[tool])}</strong>
            <span className="text-text-2">{intl.formatMessage(hintOf(tool, false))}</span>
          </>
        )}
      </p>
      {tool === 'note' ? (
        <Button variant="outline" onClick={onAddNote}>
          <Plus aria-hidden="true" />
          {intl.formatMessage(an.addNoteHere)}
        </Button>
      ) : null}
      {tool === 'draw' ? (
        <Button variant="ghost" disabled={!canUndo} onClick={onUndo}>
          <Undo2 aria-hidden="true" />
          {intl.formatMessage(an.undoStroke)}
        </Button>
      ) : null}
      {tool === 'read' ? null : (
        <Button
          onClick={() => {
            onTool('read')
          }}
        >
          {intl.formatMessage(an.done)}
        </Button>
      )}
    </div>
  )
}

/**
 * Phones (board A1): while a tool is on, a strip at the bottom of the pages with its name and what to do, Done, the
 * colours as 44 px swatches, and Add a note to this page (Note) or Undo last stroke (Draw).
 */
export function ToolStrip({
  tool,
  colour,
  onTool,
  onColour,
  onAddNote,
  onUndo,
  canUndo,
}: {
  tool: Exclude<Tool, 'read'>
  colour: Colour
  onTool: (tool: Tool) => void
  onColour: (colour: Colour) => void
  onAddNote: () => void
  onUndo: () => void
  canUndo: boolean
}) {
  const intl = useIntl()
  const name = intl.formatMessage(NAMES[tool])
  return (
    <div
      role="toolbar"
      aria-label={name}
      className="pointer-events-auto absolute inset-x-2 bottom-2 z-8 flex flex-col gap-0.5 rounded-xl border bg-card py-1.5 ps-3 pe-2 shadow-xl"
    >
      <div className="flex items-center gap-2">
        <p role="status" className="flex min-w-0 flex-1 flex-col">
          <strong className="text-sm font-semibold">{name}</strong>
          <span className="text-meta text-text-2">{intl.formatMessage(hintOf(tool, true))}</span>
        </p>
        <Button
          size="lg"
          onClick={() => {
            onTool('read')
          }}
        >
          {intl.formatMessage(an.done)}
        </Button>
      </div>
      <div className="flex items-center justify-between">
        <ColourChoice
          value={colour}
          forType={tool === 'highlight' ? 'HIGHLIGHT' : tool === 'draw' ? 'INK' : 'NOTE'}
          onChange={onColour}
          label={intl.formatMessage(an.colour)}
          phone
        />
        {tool === 'note' ? (
          <Button variant="ghost" size="icon" aria-label={intl.formatMessage(an.addNoteHere)} onClick={onAddNote}>
            <Plus aria-hidden="true" />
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
    </div>
  )
}
