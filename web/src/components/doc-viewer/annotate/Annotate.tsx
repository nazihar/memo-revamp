import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import { useConfirm } from '@/components/ui/confirm'
import { ToastContext } from '@/components/ui/toast-context'
import type { BookCopy } from '../book-viewer-panels'
import type { OutlineEntry } from '../DocOutline'
import type { PageViews } from '../page-views'
import { fold, rangesIn } from '../search-marks'
import { an, anv } from './annotate-messages'
import { AnnotationLayer, type FreshNote } from './AnnotationLayer'
import { allowed, FIRST_COLOUR, type Tool } from './colours'
import { nudged, onRect, type FramePoint, type FrameRect } from './frame'
import { NoteCard, type CardSubject } from './NoteCard'
import { NotesPanel, type OpenableVersion } from './NotesPanel'
import { fitsInDrawing, inkBounds, quoteOf, rangeRects, selectionHighlights, type PageHighlight } from './tools'
import { ToolRow, ToolStrip } from './ToolRow'
import { useAnnotations, type Colour, type Mark, type Stroke } from './use-annotations'

/** What the viewer asks of the annotations (they are a lazy chunk of their own). */
export interface AnnotateApi {
  /**
   * Escape: `handled` when it closed something of the annotations (a note being written, a card, the selection's bar,
   * a tool), `covered` when a dialog of theirs has the key, `none` otherwise (the viewer closes its panel, then itself).
   */
  escape: () => 'handled' | 'covered' | 'none'
  setTool: (tool: Tool) => void
  /** "Highlight this" (board A5): a search result's words, its [nth] match on [page], highlighted once drawn. */
  highlightHit: (page: number, words: string, nth: number) => void
}

export interface AnnotateProps {
  meetingId: string
  copy: BookCopy
  phone: boolean
  pages: PageViews
  /** The page most in view (for Add a note to this page). */
  page: number
  /** Where the tool row goes (desktop, under the bar). */
  toolSlot: HTMLElement | null
  /** Over the pages: the phone's tool strip and cards, and the polite announcements. */
  overlay: HTMLElement | null
  /** The Notes panel's body, while it is open. */
  panelSlot: HTMLElement | null
  outline: readonly OutlineEntry[]
  versions: readonly OpenableVersion[]
  /** Moves the pages to [page] (on phones the panel's sheet closes). */
  goPage: (page: number) => void
  onOpenVersion: (version: OpenableVersion) => void
  onTrouble: (status: number) => void
  api: RefObject<AnnotateApi | undefined>
  /** The marks are read, so the tools can be offered (Highlight this, the phone's menu). */
  onReady: (ready: boolean) => void
}

/** A mark's card: which mark, and whether it is being edited. */
interface Card {
  id: string
  editing: boolean
}

/** Where a mark's card sits on desktop: by a note's point, under a highlight's first line or a drawing. */
function cardPlace(mark: Mark): FramePoint {
  if (mark.point) return mark.point
  const first = mark.rects?.[0]
  if (first) return [first[0], first[1] + first[3]]
  const box = mark.strokes ? inkBounds(mark.strokes) : undefined
  return box ? [box[0], box[1] + box[3]] : [0, 0]
}

/** The mark under frame point [p] on a page: the last drawn first (highlights, then drawings). */
function markAt(marks: readonly Mark[], p: FramePoint): Mark | undefined {
  for (let i = marks.length - 1; i >= 0; i -= 1) {
    const m = marks[i]
    if (!m) continue
    if (m.type === 'HIGHLIGHT' && (m.rects ?? []).some((r) => onRect(p, r))) return m
    if (m.type === 'INK') {
      const box = m.strokes ? inkBounds(m.strokes) : undefined
      if (box && onRect(p, box, 80)) return m
    }
  }
  return undefined
}

/** A note moved from the keyboard is saved once the arrows rest this long. */
const MOVE_SAVE_MS = 700

/**
 * The reader's marks in the book viewer (Phase 5 E04 T5, boards A1, A2, A3, A5 and A7), a lazy chunk of its own: the
 * marks over each page drawn, the tools (desktop: a row under the bar; phones: a strip at the bottom), a mark's card,
 * the selection's bar, the Notes panel, and the keyboard's way (Add a note to this page, the arrow keys, Highlight
 * this). Only the reader's current copy can be marked; an earlier one shows its marks and lists them.
 */
export default function Annotate(props: AnnotateProps) {
  const {
    meetingId,
    copy,
    phone,
    pages,
    page: pageInView,
    toolSlot,
    overlay,
    panelSlot,
    outline,
    versions,
    goPage,
    onOpenVersion,
    onTrouble,
    api: apiRef,
    onReady,
  } = props
  const intl = useIntl()
  const toast = useContext(ToastContext)
  const [confirm, confirmDialog] = useConfirm()
  const notes = useAnnotations(meetingId, copy.copyId, onTrouble)
  const { store } = notes
  const views = useSyncExternalStore(pages.subscribe, pages.snapshot)
  const live = copy.current && notes.ready

  const [tool, setToolNow] = useState<Tool>('read')
  const [colours, setColours] = useState<Record<Exclude<Tool, 'read'>, Colour>>(FIRST_COLOUR)
  const [card, setCard] = useState<Card>()
  const [fresh, setFresh] = useState<FreshNote>()
  const [moved, setMoved] = useState<ReadonlyMap<string, FramePoint>>(() => new Map())
  const [selection, setSelection] = useState<{ highlights: PageHighlight[] }>()
  const [said, setSaid] = useState('')
  // Draw: this session's drawing on each page, and the strokes to undo (newest last).
  const drawing = useRef(new Map<number, string>())
  const [undo, setUndo] = useState<string[]>([])
  const moveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const toolColour: Colour = tool === 'read' ? colours.highlight : colours[tool]
  const say = (text: string) => {
    setSaid('')
    setTimeout(() => {
      setSaid(text)
    }, 30)
  }

  useEffect(() => {
    onReady(live)
  }, [live, onReady])

  // A new copy (or the book closed): nothing of the last one's tools stays.
  useEffect(
    () => () => {
      for (const timer of moveTimers.current.values()) clearTimeout(timer)
      moveTimers.current.clear()
    },
    [copy.copyId],
  )

  const setTool = useCallback((next: Tool) => {
    setToolNow((was) => {
      if (was === 'draw' && next !== 'draw') {
        drawing.current.clear()
        setUndo([])
      }
      return next
    })
    setSelection(undefined)
  }, [])

  /**
   * Puts the focus back on a note's marker, or else on the pages. Two frames on: the card that had the focus is gone
   * by then, and the viewer's dialog has taken the focus back to itself (its focus manager does so in the next frame).
   */
  const focusBack = (id?: string) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const marker = id ? document.querySelector<HTMLElement>(`[data-mark-id="${CSS.escape(id)}"]`) : null
        if (marker) {
          marker.focus()
          return
        }
        const region = [...views.values()][0]?.frame.closest<HTMLElement>('[role="region"]')
        region?.focus()
      })
    })
  }

  // ------------------------------------------------------------------------------------------- highlights from words
  const makeHighlights = (highlights: PageHighlight[], withNote: boolean) => {
    let first: string | undefined
    for (const h of highlights) {
      const id = store.create({
        type: 'HIGHLIGHT',
        page: h.page,
        colour: colours.highlight,
        rects: h.rects,
        quote: h.quote,
      })
      first ??= id
    }
    document.getSelection()?.removeAllRanges()
    setSelection(undefined)
    const page = highlights[0]?.page
    if (page !== undefined) toast?.show(intl.formatMessage(anv.highlightAdded, { page }))
    if (withNote && first) setCard({ id: first, editing: true })
  }

  // The words selected on the pages: in Highlight they are highlighted at once; in Read the bar offers it.
  const state = useRef({ tool, live, views, make: makeHighlights })
  useEffect(() => {
    state.current = { tool, live, views, make: makeHighlights }
  })
  useEffect(() => {
    const check = () => {
      setTimeout(() => {
        const now = state.current
        const chosen = document.getSelection()
        if (!now.live || !chosen || chosen.isCollapsed || !chosen.rangeCount) {
          setSelection(undefined)
          return
        }
        const found = selectionHighlights(chosen.getRangeAt(0), now.views.values())
        if (!found.length) {
          setSelection(undefined)
          return
        }
        if (now.tool === 'highlight') now.make(found, false)
        else if (now.tool === 'read') setSelection({ highlights: found })
      }, 0)
    }
    const collapsed = () => {
      const chosen = document.getSelection()
      if (!chosen || chosen.isCollapsed) setSelection(undefined)
    }
    document.addEventListener('pointerup', check, true)
    document.addEventListener('keyup', check, true)
    document.addEventListener('selectionchange', collapsed)
    return () => {
      document.removeEventListener('pointerup', check, true)
      document.removeEventListener('keyup', check, true)
      document.removeEventListener('selectionchange', collapsed)
    }
  }, [])

  // ---------------------------------------------------------------------------------------------------- notes
  const addNoteHere = () => {
    const page = pageInView
    setTool('read')
    setCard(undefined)
    setFresh({ page, point: [9400, 500], stage: 'moving' })
    say(intl.formatMessage(anv.movingSaid, { page }))
  }
  const saveFresh = (text: string, colour: Colour) => {
    if (!fresh) return
    const id = store.create({ type: 'NOTE', page: fresh.page, colour, point: fresh.point, text })
    setFresh(undefined)
    setColours((was) => ({ ...was, note: colour }))
    toast?.show(intl.formatMessage(anv.noteAdded, { page: fresh.page }))
    focusBack(id)
  }
  const commitMove = (id: string) => {
    const timer = moveTimers.current.get(id)
    if (timer) clearTimeout(timer)
    moveTimers.current.delete(id)
    setMoved((was) => {
      const point = was.get(id)
      if (!point) return was
      store.update(id, { point })
      const next = new Map(was)
      next.delete(id)
      return next
    })
  }
  const moveNote = (id: string, point: FramePoint) => {
    setMoved((was) => new Map(was).set(id, point))
  }
  const onNoteKey = (mark: Mark, event: KeyboardEvent<HTMLButtonElement>) => {
    const from = moved.get(mark.id) ?? mark.point
    if (!from) return
    const to = nudged(from, event.key, event.shiftKey)
    if (!to) return
    event.preventDefault()
    event.stopPropagation()
    moveNote(mark.id, to)
    const timer = moveTimers.current.get(mark.id)
    if (timer) clearTimeout(timer)
    moveTimers.current.set(
      mark.id,
      setTimeout(() => {
        commitMove(mark.id)
      }, MOVE_SAVE_MS),
    )
  }
  const onFreshKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!fresh) return
    if (event.key === 'Enter') {
      event.preventDefault()
      setFresh({ ...fresh, stage: 'writing' })
      return
    }
    const to = nudged(fresh.point, event.key, event.shiftKey)
    if (!to) return
    event.preventDefault()
    event.stopPropagation()
    setFresh({ ...fresh, point: to })
  }

  // ---------------------------------------------------------------------------------------------------- ink
  const onStroke = (page: number, stroke: Stroke) => {
    const id = drawing.current.get(page)
    const was = id ? store.get(id) : undefined
    if (id && was?.strokes && fitsInDrawing(was.strokes, stroke)) {
      store.update(id, { strokes: [...was.strokes, stroke] })
      setUndo((u) => [...u, id])
      return
    }
    const made = store.create({ type: 'INK', page, colour: colours.draw, strokes: [stroke] })
    drawing.current.set(page, made)
    setUndo((u) => [...u, made])
  }
  const undoStroke = () => {
    const id = undo[undo.length - 1]
    if (!id) return
    setUndo(undo.slice(0, -1))
    const mark = store.get(id)
    if (mark?.strokes && mark.strokes.length > 1) store.update(id, { strokes: mark.strokes.slice(0, -1) })
    else if (mark) {
      store.remove(id)
      for (const [page, which] of drawing.current) if (which === id) drawing.current.delete(page)
    }
    toast?.show(intl.formatMessage(an.strokeUndone))
  }

  // ---------------------------------------------------------------------------------------------------- cards
  const open = (mark: Mark) => {
    setFresh(undefined)
    setCard({ id: mark.id, editing: false })
  }
  const closeCard = () => {
    const id = card?.id
    setCard(undefined)
    focusBack(id)
  }
  const askDelete = (mark: Mark) => {
    const [title, done] =
      mark.type === 'NOTE'
        ? [an.deleteNote, an.noteDeleted]
        : mark.type === 'HIGHLIGHT'
          ? [an.deleteHighlight, an.highlightDeleted]
          : [an.deleteDrawing, an.drawingDeleted]
    confirm({
      title: intl.formatMessage(title),
      description: intl.formatMessage(mark.type === 'INK' && !mark.text ? an.deleteMark : an.deleteWords),
      confirmLabel: intl.formatMessage(an.delete),
      destructive: true,
      onConfirm: () => {
        store.remove(mark.id)
        setCard(undefined)
        toast?.show(intl.formatMessage(done))
        focusBack()
      },
    })
  }
  const copyText = (text: string | undefined) => {
    if (!text) return
    void navigator.clipboard.writeText(text).then(
      () => toast?.show(intl.formatMessage(an.copied)),
      () => undefined,
    )
  }

  const shown = card ? store.get(card.id) : undefined
  const cardNode = (() => {
    if (fresh?.stage === 'writing') {
      const subject: CardSubject = { type: 'NOTE', page: fresh.page, colour: colours.note }
      return {
        page: fresh.page,
        at: fresh.point,
        node: (
          <NoteCard
            key="fresh"
            subject={subject}
            state="new"
            editing
            phone={phone}
            onEdit={() => undefined}
            onSave={saveFresh}
            onCancel={() => {
              setFresh(undefined)
              focusBack()
            }}
            onDelete={() => undefined}
            onClose={() => {
              setFresh(undefined)
              focusBack()
            }}
            onCopy={() => undefined}
            onDiscard={() => undefined}
          />
        ),
      }
    }
    if (!card || !shown) return undefined
    const markState = store.stateOf(shown.id)
    return {
      page: shown.page,
      at: cardPlace(shown),
      node: (
        <NoteCard
          key={`${shown.id}-${card.editing ? 'edit' : 'view'}`}
          subject={shown}
          state={markState}
          code={store.codeOf(shown.id)}
          editing={card.editing && markState !== 'rejected'}
          phone={phone}
          onEdit={() => {
            setCard({ id: shown.id, editing: true })
          }}
          onSave={(text, colour) => {
            const patch: { text?: string; colour?: Colour } = {}
            if (shown.type !== 'INK' && text !== (shown.text ?? '')) patch.text = text
            if (colour !== shown.colour && allowed(shown.type === 'HIGHLIGHT' ? 'highlight' : 'note', colour)) {
              patch.colour = colour
            }
            if (patch.text !== undefined || patch.colour) store.update(shown.id, patch)
            setCard({ id: shown.id, editing: false })
            toast?.show(intl.formatMessage(an.noteSaved))
          }}
          onCancel={() => {
            setCard({ id: shown.id, editing: false })
          }}
          onDelete={() => {
            askDelete(shown)
          }}
          onClose={closeCard}
          onCopy={() => {
            copyText(shown.text)
          }}
          onDiscard={() => {
            store.discard(shown.id)
            setCard(undefined)
            focusBack()
          }}
        />
      ),
    }
  })()

  // ---------------------------------------------------------------------------------------------------- the viewer's asks
  const ask = useRef<AnnotateApi | undefined>(undefined)
  const asks: AnnotateApi = {
    escape: () => {
      if (document.querySelector('[role="alertdialog"]')) return 'covered'
      if (fresh) {
        setFresh(undefined)
        focusBack()
        return 'handled'
      }
      if (card) {
        if (card.editing) setCard({ ...card, editing: false })
        else closeCard()
        return 'handled'
      }
      if (selection) {
        document.getSelection()?.removeAllRanges()
        setSelection(undefined)
        return 'handled'
      }
      if (tool !== 'read') {
        setTool('read')
        return 'handled'
      }
      return 'none'
    },
    setTool: (next) => {
      setTool(next)
    },
    highlightHit: (page, words, nth) => {
      void pages.when(page).then((view) => {
        const found = view ? rangesIn(view.layer, fold(words)) : []
        const range = found[nth] ?? found[0]
        const rects: FrameRect[] = range && view ? rangeRects(range, view.frame) : []
        if (!range || !rects.length) {
          toast?.show(intl.formatMessage(an.hitNotFound), 'error')
          return
        }
        store.create({ type: 'HIGHLIGHT', page, colour: colours.highlight, rects, quote: quoteOf(range.toString()) })
        toast?.show(intl.formatMessage(anv.highlightAdded, { page }))
      })
    },
  }
  useEffect(() => {
    ask.current = asks
  })
  useEffect(() => {
    apiRef.current = {
      escape: () => ask.current?.escape() ?? 'none',
      setTool: (next) => ask.current?.setTool(next),
      highlightHit: (page, words, nth) => ask.current?.highlightHit(page, words, nth),
    }
    return () => {
      apiRef.current = undefined
    }
  }, [apiRef])

  // ---------------------------------------------------------------------------------------------------- drawing it
  const byPage = new Map<number, Mark[]>()
  for (const mark of notes.marks) {
    const list = byPage.get(mark.page)
    if (list) list.push(mark)
    else byPage.set(mark.page, [mark])
  }
  const portals = []
  for (const view of views.values()) {
    const onThis = byPage.get(view.page) ?? []
    const first = selection?.highlights[0]
    const selected = first?.page === view.page ? first.rects[0] : undefined
    portals.push(
      createPortal(
        <AnnotationLayer
          view={view}
          marks={onThis}
          moved={moved}
          tool={live ? tool : 'read'}
          colour={toolColour}
          phone={phone}
          fresh={fresh?.page === view.page ? fresh : undefined}
          freshColour={colours.note}
          focusFresh={fresh?.stage === 'moving'}
          card={!phone && cardNode?.page === view.page ? { at: cardNode.at, node: cardNode.node } : undefined}
          selection={selected}
          onOpen={open}
          onMove={(mark, point) => {
            moveNote(mark.id, point)
          }}
          onMoved={(mark) => {
            commitMove(mark.id)
          }}
          onNoteKey={onNoteKey}
          onFreshKey={onFreshKey}
          onFreshOpen={() => {
            if (fresh) setFresh({ ...fresh, stage: 'writing' })
          }}
          onFreshMove={(point) => {
            if (fresh) setFresh({ ...fresh, point })
          }}
          onPlace={(point) => {
            setCard(undefined)
            setFresh({ page: view.page, point, stage: 'writing' })
          }}
          onStroke={(stroke) => {
            onStroke(view.page, stroke)
          }}
          onPick={(point) => {
            if (tool !== 'read' && tool !== 'highlight') return
            const mark = markAt(onThis, point)
            if (mark) open(mark)
          }}
          onHighlight={() => {
            if (selection) makeHighlights(selection.highlights, false)
          }}
          onHighlightAndNote={() => {
            if (selection) makeHighlights(selection.highlights, true)
          }}
        />,
        view.marks,
        `${copy.copyId}-${String(view.page)}`,
      ),
    )
  }

  const toolProps = {
    colour: toolColour,
    onTool: setTool,
    onColour: (colour: Colour) => {
      if (tool === 'read' || tool === 'highlight') setColours((was) => ({ ...was, highlight: colour }))
      else setColours((was) => ({ ...was, [tool]: colour }))
      if (tool === 'draw') drawing.current.clear()
    },
    onAddNote: addNoteHere,
    onUndo: undoStroke,
    canUndo: undo.length > 0,
  }

  return (
    <>
      {portals}
      {toolSlot && live && !phone ? createPortal(<ToolRow tool={tool} {...toolProps} />, toolSlot) : null}
      {overlay
        ? createPortal(
            <>
              {phone && live && tool !== 'read' ? <ToolStrip tool={tool} {...toolProps} /> : null}
              {phone && cardNode ? (
                <>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={intl.formatMessage(an.closeNote)}
                    className="absolute inset-0 z-20 cursor-default bg-black/40"
                    onClick={() => {
                      if (fresh) setFresh(undefined)
                      else closeCard()
                    }}
                  />
                  {cardNode.node}
                </>
              ) : null}
              <p aria-live="polite" className="sr-only">
                {said}
              </p>
            </>,
            overlay,
          )
        : null}
      {panelSlot
        ? createPortal(
            <NotesPanel
              marks={notes.marks}
              stateOf={(id) => store.stateOf(id)}
              elsewhere={notes.elsewhere}
              items={copy.items}
              outline={outline}
              versions={versions}
              ready={notes.ready}
              failed={notes.failed}
              phone={phone}
              onChoose={(mark) => {
                goPage(mark.page)
                open(mark)
              }}
              onOpenVersion={onOpenVersion}
              onTryAgain={notes.retry}
            />,
            panelSlot,
          )
        : null}
      {confirmDialog}
    </>
  )
}
