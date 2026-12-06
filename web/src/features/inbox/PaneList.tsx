import { useEffect, useRef, type KeyboardEvent } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { InboxItem } from '@/api/generated/types.gen'
import type { ShowMoreState } from '@/components/page/DataTable'
import { Button } from '@/components/ui/button'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles } from '@/features/memo/memo-messages'
import { cn } from '@/lib/utils'
import { fm } from './inbox-messages'
import { km } from './my-tasks-messages'
import { pnm, pnmv } from './pane-messages'

const ACTION = {
  APPROVE: km.actionAPPROVE,
  RECOMMEND: km.actionRECOMMEND,
  GIVE_OPINION: km.actionGIVE_OPINION,
  ANSWER: km.actionANSWER,
} as const

const DAY = 86_400_000

/** The row's short due (the `InboxReading` board): "Overdue 2d", "Overdue", "Today" or "Due 28 Nov"; overdue in red. */
function shortDue(intl: IntlShape, dueAt: string, now = new Date()): { words: string; overdue: boolean } {
  const due = new Date(dueAt)
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (due.getTime() < now.getTime()) {
    const days = Math.round((day(now) - day(due)) / DAY)
    return {
      words: days < 1 ? intl.formatMessage(pnm.overdueToday) : intl.formatMessage(pnmv.overdueDays, { days }),
      overdue: true,
    }
  }
  if (day(due) === day(now)) return { words: intl.formatMessage(pnm.dueToday), overdue: false }
  return {
    words: intl.formatMessage(pnmv.dueOn, { date: intl.formatDate(due, { day: 'numeric', month: 'short' }) }),
    overdue: false,
  }
}

/**
 * The reading pane's list (redesign E04 design §7, the `InboxReading` board): 380 px on the start side, a row per task
 * with the unread dot, the subject and its short due, then "{ref} · {action} · from {name}". The selected row has the
 * active background and `aria-current`. ↓ and ↑ move the selection and Enter opens the full page while the focus is in
 * the list; under it, "{n} left · J K to move" and Show more, as in the table. A restricted memo's row is listed but
 * cannot be chosen.
 */
export function PaneList({
  items,
  selected,
  total,
  more,
  onSelect,
  onMove,
  onOpen,
}: {
  items: InboxItem[]
  selected: string | undefined
  total: number | undefined
  more: ShowMoreState
  onSelect: (taskId: string) => void
  onMove: (step: 1 | -1) => void
  onOpen: () => void
}) {
  const intl = useIntl()
  const list = useRef<HTMLUListElement>(null)

  // The selected row stays in view as J and K move it.
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[aria-current="true"]')
    row?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const keys = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      onMove(e.key === 'ArrowDown' ? 1 : -1)
      // The focus follows the selection, so the list reads the row it landed on.
      requestAnimationFrame(() => {
        list.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus()
      })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      onOpen()
    }
  }

  return (
    <div className="flex min-h-0 w-[380px] shrink-0 flex-col border-e">
      <ul
        ref={list}
        aria-label={intl.formatMessage(fm.tabTasks)}
        onKeyDown={keys}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {items.map((item) => (
          <li key={item.taskId} className="border-b last:border-b-0">
            <Row item={item} current={item.taskId === selected} onSelect={onSelect} />
          </li>
        ))}
        {more.hasMore ? (
          <li className="p-2">
            <Button variant="ghost" className="w-full" disabled={more.loading} onClick={more.onShowMore}>
              {intl.formatMessage(pnm.showMore)}
            </Button>
          </li>
        ) : null}
      </ul>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        {intl.formatMessage(pnmv.left, { count: total ?? items.length })}
      </p>
    </div>
  )
}

function Row({ item, current, onSelect }: { item: InboxItem; current: boolean; onSelect: (taskId: string) => void }) {
  const intl = useIntl()
  const reference = referenceOf(intl, item.memo.reference)
  const action = intl.formatMessage(ACTION[item.action])
  const line = item.from
    ? intl.formatMessage(pnmv.lineFrom, { reference, action, name: item.from.name })
    : intl.formatMessage(pnmv.line, { reference, action })
  const due = item.dueAt ? shortDue(intl, item.dueAt) : undefined
  // On the active background the muted grey is too faint (WCAG 1.4.3): the selected row's quiet text is a step darker.
  const quiet = current ? 'text-text-2' : 'text-muted-foreground'
  const subject = item.memo.restricted ? intl.formatMessage(memoTitles.restricted) : (item.memo.subject ?? reference)
  return (
    <button
      type="button"
      aria-current={current ? 'true' : undefined}
      disabled={item.memo.restricted}
      onClick={() => {
        onSelect(item.taskId)
      }}
      className={cn(
        'flex w-full items-start gap-2 px-3 py-2.5 text-start hover:bg-muted/60 focus-visible:outline-offset-[-2px] disabled:cursor-default disabled:opacity-70',
        current && 'bg-active hover:bg-active',
      )}
    >
      {item.unread ? (
        <>
          <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
          <span className="sr-only">{intl.formatMessage(pnm.unread)}</span>
        </>
      ) : (
        <span aria-hidden="true" className="w-2 shrink-0" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start gap-2">
          <span
            dir="auto"
            className={cn(
              'min-w-0 flex-1 truncate text-sm [text-align:match-parent]',
              item.unread ? 'font-semibold' : 'font-medium',
            )}
          >
            {subject}
          </span>
          {due ? (
            <span
              className={cn(
                'shrink-0 text-xs whitespace-nowrap',
                due.overdue ? 'font-medium text-status-danger-fg' : quiet,
              )}
            >
              {due.words}
            </span>
          ) : null}
        </span>
        <span className={cn('truncate text-xs', quiet)}>{line}</span>
      </span>
    </button>
  )
}
