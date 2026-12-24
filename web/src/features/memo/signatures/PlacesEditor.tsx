import { useNavigate } from '@tanstack/react-router'
import { Check, TriangleAlert } from 'lucide-react'
import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import type { MemoSignaturesView, MemoSignatureView, MemoView } from '@/api/generated/types.gen'
import type { PageView } from '@/components/doc-viewer/page-views'
import { EditorBar, EditorFrame, EditorStatus } from '@/components/page/EditorFrame'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import MemoPages from './MemoPages'
import { inside, keyMove, nextUnplaced, under, type Place } from './places'
import { sm, smv } from './signature-messages'
import { usePlaces } from './use-places'
import './signature-layer.css'

/** The page under a point of the window, with where on it, as shares of it. */
function pageAt(event: { clientX: number; clientY: number }): { place: Place; frame: HTMLElement } | undefined {
  for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
    const frame = element.closest<HTMLElement>('[data-page]')
    if (!frame) continue
    const box = frame.getBoundingClientRect()
    return {
      frame,
      place: {
        page: Number(frame.dataset.page) - 1,
        x: (event.clientX - box.left) / box.width,
        y: (event.clientY - box.top) / box.height,
      },
    }
  }
  return undefined
}

/**
 * Choosing where each approver signs: choose a step, then click on the page; drag a place to move it. Without a mouse, a
 * step is put on the page shown with its button and moved with the arrow keys. Every change saves itself.
 */
export default function PlacesEditor({ memo, signatures }: { memo: MemoView; signatures: MemoSignaturesView }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const ids = useId()
  const all = signatures.signatures
  const { places, state, change, flush } = usePlaces(memo, signatures)
  const [chosen, setChosen] = useState<string | undefined>(() => (all.find((s) => !s.spot) ?? all[0])?.slot)
  const [ghost, setGhost] = useState<Place>()
  const [page, setPage] = useState(1)
  const [said, setSaid] = useState('')
  const views = useRef<ReadonlyMap<number, PageView>>(new Map())
  const scroller = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ slot: string; dx: number; dy: number; moved: boolean } | undefined>(undefined)

  /** Where a signature is now: where it was put, or where the template has it. */
  const placeOf = useCallback(
    (s: MemoSignatureView): Place | undefined =>
      places.get(s.slot) ?? (s.spot && !s.chosen ? { page: s.spot.page, x: s.spot.x, y: s.spot.y } : undefined),
    [places],
  )
  const missing = all.filter((s) => !placeOf(s)).length
  const current = all.find((s) => s.slot === chosen)
  const sizeOf = (n: number) => views.current.get(n + 1)?.size ?? { width: 595, height: 842 }

  const put = (s: MemoSignatureView, place: Place) => {
    change(s.slot, place)
    setSaid(intl.formatMessage(smv.onPage, { page: place.page + 1 }))
  }
  const focusPlace = (slot: string) => {
    requestAnimationFrame(() => {
      const box = scroller.current?.querySelector<HTMLElement>(`[data-slot-key="${CSS.escape(slot)}"]`)
      box?.focus()
    })
  }

  const click = (event: MouseEvent) => {
    // The end of a drag, or a press on a place that is there already.
    if (drag.current?.moved || (event.target as Element).closest('[data-slot-key]')) {
      drag.current = undefined
      return
    }
    const at = current ? pageAt(event) : undefined
    if (!current || !at) return
    put(current, under(at.place, sizeOf(at.place.page)))
    setGhost(undefined)
    const next = nextUnplaced(
      all,
      (slot) => slot === current.slot || all.some((s) => s.slot === slot && placeOf(s)),
      current.slot,
    )
    if (next) setChosen(next)
  }
  const hover = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || drag.current || !current || placeOf(current)) {
      if (ghost) setGhost(undefined)
      return
    }
    const at = (event.target as Element).closest('[data-slot-key]') ? undefined : pageAt(event)
    setGhost(at ? under(at.place, sizeOf(at.place.page)) : undefined)
  }

  const grab = (s: MemoSignatureView, place: Place) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    const at = pageAt(event)
    if (!at) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { slot: s.slot, dx: at.place.x - place.x, dy: at.place.y - place.y, moved: false }
    setChosen(s.slot)
  }
  const pull = (s: MemoSignatureView) => (event: PointerEvent<HTMLElement>) => {
    const held = drag.current
    if (held?.slot !== s.slot || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const at = pageAt(event)
    if (!at) return
    held.moved = true
    const { page: on, x, y } = at.place
    change(s.slot, inside({ page: on, x: x - held.dx, y: y - held.dy }, sizeOf(on)))
  }
  const nudge = (s: MemoSignatureView, place: Place) => (event: KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      change(s.slot, undefined)
      return
    }
    const by = keyMove(event.key, event.shiftKey)
    if (!by) return
    event.preventDefault()
    change(s.slot, inside({ page: place.page, x: place.x + by.x, y: place.y + by.y }, sizeOf(place.page)))
    setSaid(intl.formatMessage(smv.moved, { page: place.page + 1 }))
  }

  const leave = async () => {
    if (await flush()) await navigate({ to: '/memos/$memoId', params: { memoId: memo.id } })
  }
  const attach = useMemo(
    () => (element: HTMLDivElement | null) => {
      scroller.current = element
    },
    [],
  )

  return (
    <EditorFrame labelledBy={`${ids}-title`}>
      <EditorBar
        back={{
          to: `/memos/${memo.id}`,
          label: intl.formatMessage(memo.status === 'DRAFT' ? sm.backToDraft : sm.back),
          onClick: (event) => {
            if (state === 'saved') return
            event.preventDefault()
            void leave()
          },
        }}
        titleId={`${ids}-title`}
        title={intl.formatMessage(smv.title, { subject: memo.subject })}
      >
        {state === 'saved' || state === 'saving' ? (
          <EditorStatus working={state === 'saving'}>
            {intl.formatMessage(state === 'saving' ? sm.saving : sm.saved)}
          </EditorStatus>
        ) : null}
        <Button onClick={() => void leave()}>{intl.formatMessage(sm.done)}</Button>
      </EditorBar>
      {state === 'failed' ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {intl.formatMessage(sm.notSaved)}
            <Button variant="outline" size="sm" onClick={() => void flush()}>
              {intl.formatMessage(sm.tryAgain)}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <MemoPages
          fileId={memo.document?.fileId ?? ''}
          versionId={signatures.documentVersionId ?? ''}
          scrollerRef={attach}
          onPage={setPage}
          className={current && !placeOf(current) ? '[&_[data-page]]:cursor-crosshair' : ''}
          onClick={click}
          onPointerMove={hover}
          onPointerLeave={() => {
            setGhost(undefined)
          }}
          over={(drawn) => {
            views.current = drawn
            const ghostView = ghost && drawn.get(ghost.page + 1)
            return (
              <>
                {all.map((s) => {
                  const place = placeOf(s)
                  const view = place && drawn.get(place.page + 1)
                  if (!place || !view) return null
                  return createPortal(
                    <button
                      type="button"
                      data-slot-key={s.slot}
                      aria-label={intl.formatMessage(smv.place, { n: s.order, title: s.title })}
                      aria-pressed={s.slot === chosen}
                      className="memo-sign pointer-events-auto cursor-move touch-none"
                      style={{ left: `${String(place.x * 100)}%`, top: `${String(place.y * 100)}%` }}
                      onPointerDown={grab(s, place)}
                      onPointerMove={pull(s)}
                      onPointerCancel={() => {
                        drag.current = undefined
                      }}
                      onKeyDown={nudge(s, place)}
                      onClick={() => {
                        setChosen(s.slot)
                      }}
                    >
                      <span className="memo-sign-box" data-look={s.slot === chosen ? 'chosen' : undefined}>
                        {intl.formatMessage(smv.step, { n: s.order })}
                      </span>
                      <strong className="memo-sign-name" dir="auto">
                        {s.title}
                      </strong>
                    </button>,
                    view.marks,
                    s.slot,
                  )
                })}
                {ghost && ghostView && current
                  ? createPortal(
                      <div
                        aria-hidden="true"
                        className="memo-sign"
                        style={{ left: `${String(ghost.x * 100)}%`, top: `${String(ghost.y * 100)}%` }}
                      >
                        <span className="memo-sign-box" data-look="chosen">
                          {intl.formatMessage(smv.clickHere, { n: current.order })}
                        </span>
                      </div>,
                      ghostView.marks,
                      'ghost',
                    )
                  : null}
              </>
            )
          }}
        />
        <aside
          aria-labelledby={`${ids}-who`}
          className="flex shrink-0 flex-col gap-3 overflow-y-auto border-s bg-background p-4 max-md:max-h-[45%] max-md:border-s-0 max-md:border-t md:w-80"
        >
          <h2 id={`${ids}-who`} className="text-base font-semibold">
            {intl.formatMessage(sm.whoSigns)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage(sm.how)} {intl.formatMessage(sm.howKeys)}
          </p>
          <ol className="flex flex-col gap-2">
            {all.map((s) => {
              const place = placeOf(s)
              const on = s.slot === chosen
              return (
                <li key={s.slot} className="flex flex-col gap-2">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setChosen(s.slot)
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-start',
                      on ? 'border-info-fg bg-info-bg ring-1 ring-info-fg' : 'bg-card hover:bg-muted',
                    )}
                  >
                    <span className="text-sm font-semibold tabular-nums">{s.order}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-medium break-words">{s.title}</span>
                      <span className={cn('text-xs break-words', on ? 'text-foreground' : 'text-muted-foreground')}>
                        {s.holders.length
                          ? intl.formatMessage(smv.now, { names: intl.formatList(s.holders.map((h) => h.name)) })
                          : intl.formatMessage(sm.nobody)}
                      </span>
                    </span>
                    {place ? (
                      <Badge tone="ok" icon={Check}>
                        {intl.formatMessage(sm.placed)}
                      </Badge>
                    ) : on ? (
                      <span className="shrink-0 text-xs">{intl.formatMessage(sm.clickPage)}</span>
                    ) : (
                      <Badge tone="warn" icon={TriangleAlert}>
                        {intl.formatMessage(sm.noPlace)}
                      </Badge>
                    )}
                  </button>
                  {on ? (
                    <div className="flex flex-wrap gap-2">
                      {place?.page === page - 1 ? null : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            // Low on the page and to the start, a step further along for each one there already.
                            const there = all.filter((o) => o !== s && placeOf(o)?.page === page - 1).length
                            put(s, inside({ page: page - 1, x: 0.1 + 0.3 * (there % 3), y: 0.8 }, sizeOf(page - 1)))
                            focusPlace(s.slot)
                          }}
                        >
                          {intl.formatMessage(sm.putHere)}
                        </Button>
                      )}
                      {places.has(s.slot) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            change(s.slot, undefined)
                          }}
                        >
                          {intl.formatMessage(sm.takeOff)}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ol>
          <p className="text-sm text-muted-foreground">{intl.formatMessage(sm.belongs)}</p>
          {missing ? (
            <p
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-status-warn-border bg-status-warn-bg p-3 text-sm text-status-warn-fg"
            >
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {intl.formatMessage(smv.missing, { count: missing })}
            </p>
          ) : null}
          <p aria-live="polite" className="sr-only">
            {said}
          </p>
        </aside>
      </div>
    </EditorFrame>
  )
}
