import { ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { useIntl, type IntlShape } from 'react-intl'
import type { ItemProgressResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { cn } from '@/lib/utils'
import { itemElement, useLiveAgenda, type LiveAgenda, type LiveItem } from './live-agenda'
import { lvm, lvmv } from './messages'

/** "Now: item 5 — Credit facility, ABC Ltd" (or "Now: Welcome" for an item without a number). */
function nowLine(intl: IntlShape, item: LiveItem): string {
  return item.ref === item.title
    ? intl.formatMessage(lvmv.nowTitle, { title: item.title })
    : intl.formatMessage(lvmv.nowNumbered, { number: item.ref, title: item.title })
}

/** "Moved by the chair, 09:57", "Moved by Nasrin Akter, 09:25", "Moved by you, 09:58". */
function movedLine(intl: IntlShape, live: LiveAgenda, current: ItemProgressResponse): string | undefined {
  const time = intl.formatTime(current.startedAt, { hour: 'numeric', minute: '2-digit', timeZone: live.timeZone })
  if (live.movedHere) return intl.formatMessage(lvmv.movedByYou, { time })
  const by = current.by
  if (!by) return undefined
  if (by.role === 'CHAIR') return intl.formatMessage(lvmv.movedByChair, { time })
  if (by.role === 'VICE_CHAIR') return intl.formatMessage(lvmv.movedByViceChair, { time })
  return intl.formatMessage(lvmv.movedBy, { name: by.name, time })
}

/** "The chair moved to item 6." / "Nasrin Akter, the secretary, moved to item 6.": who made the move that won. */
function staleHead(intl: IntlShape, current: ItemProgressResponse | null, item: string): string {
  const by = current?.by
  switch (by?.role) {
    case 'CHAIR':
      return intl.formatMessage(lvmv.staleChair, { item })
    case 'VICE_CHAIR':
      return intl.formatMessage(lvmv.staleViceChair, { item })
    case 'SECRETARY':
      return intl.formatMessage(lvmv.staleSecretary, { name: by.name, item })
    case 'MANAGER':
      return intl.formatMessage(lvmv.staleOther, { name: by.name, item })
    default:
      return intl.formatMessage(lvmv.staleChair, { item })
  }
}

/**
 * The presenter strip (design §9 L1, board B8) for the secretaries and the chair presiding, above the agenda while the
 * meeting runs: "Now: item 5 — …" with who moved it and when, Previous item and Next item. A move is one press (no
 * confirmation); it carries the move on screen as If-Match, so a move made after someone else's is refused, never lost.
 */
export function PresenterStrip() {
  const intl = useIntl()
  const live = useLiveAgenda()
  // A chair recused from the item in progress does not preside over it (the server's rule): a plain note, no controls.
  if (live?.presidingRecused) {
    return (
      <p className="flex gap-2 rounded-md border bg-muted/50 px-3.5 py-2.5 text-sm print:hidden">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span>{intl.formatMessage(lvm.presidingRecused)}</span>
      </p>
    )
  }
  if (!live?.presenter) return null
  const { items, current } = live
  const at = current ? items.findIndex((i) => i.id === current.itemId) : -1
  const item = at >= 0 ? items[at] : undefined
  const previous = at > 0 ? items[at - 1] : undefined
  const next = at < 0 ? items[0] : items[at + 1]
  const moved = current && item ? movedLine(intl, live, current) : undefined
  return (
    <>
      <section
        aria-label={intl.formatMessage(lvm.strip)}
        className="sticky top-14 z-[3] flex flex-col gap-x-4 gap-y-2.5 rounded-[10px] border border-info-border bg-card px-4 py-3 shadow-[0_4px_12px_rgba(0,0,0,0.06)] sm:flex-row sm:items-center sm:justify-between print:hidden"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-base font-semibold" dir="auto">
            {item ? nowLine(intl, item) : intl.formatMessage(lvm.noneYet)}
          </p>
          {moved ? <p className="text-xs text-muted-foreground">{moved}</p> : null}
        </div>
        <div className="flex gap-2 max-sm:w-full">
          <Button
            variant="outline"
            className="data-disabled:opacity-60 max-sm:flex-1"
            disabled={!previous}
            focusableWhenDisabled
            onClick={() => {
              if (previous) void live.move(previous.id)
            }}
          >
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
            {intl.formatMessage(lvm.previous)}
          </Button>
          <Button
            className="data-disabled:opacity-60 max-sm:flex-1"
            disabled={!next}
            focusableWhenDisabled
            onClick={() => {
              if (next) void live.move(next.id)
            }}
          >
            {intl.formatMessage(lvm.next)}
            <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
      </section>
      {live.stale && item ? (
        <div
          role="alert"
          className="flex gap-2.5 print:hidden rounded-md border border-status-warn-border bg-status-warn-bg px-3.5 py-2.5 text-sm"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-warn-fg" />
          <div className="flex flex-col gap-0.5">
            <p className="font-semibold">{staleHead(intl, current, item.ref)}</p>
            <p className="text-meta text-text-2">{intl.formatMessage(lvmv.staleLine, { item: item.ref })}</p>
          </div>
        </div>
      ) : null}
      <FormRefusal sentences={live.refusal ? [live.refusal] : []} />
      {live.chairing ? (
        <p className="text-xs text-muted-foreground print:hidden">
          {intl.formatMessage(live.chairing === 'CHAIR' ? lvm.chairing : lvm.presiding)}
        </p>
      ) : null}
    </>
  )
}

/** "Make this the current item", on every other item's card for a presenter. */
export function MakeCurrent({ itemId, className }: { itemId: string; className?: string }) {
  const intl = useIntl()
  const live = useLiveAgenda()
  if (!live?.presenter || live.current?.itemId === itemId) return null
  const item = live.items.find((i) => i.id === itemId)
  if (!item) return null
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn('print:hidden', className)}
      aria-label={intl.formatMessage(lvmv.makeNamed, { item: item.ref })}
      onClick={() => {
        // This button goes once its item is current: focus goes to the item's card, not to the top of the page.
        void live.move(itemId).then((moved) => {
          if (moved) itemElement(itemId)?.focus({ preventScroll: true })
        })
      }}
    >
      {intl.formatMessage(lvm.make)}
    </Button>
  )
}
