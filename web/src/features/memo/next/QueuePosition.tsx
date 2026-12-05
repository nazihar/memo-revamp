import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { queueState } from '@/features/inbox/queue'
import type { MemoFrom } from '../page/memo-search'
import { nm, nmv } from './next-messages'
import { useNextTaskContext, type QueueTask } from './useNextTask'
import { useTaskKeys } from './useTaskKeys'

/**
 * The header's queue slot (redesign E05 T13, design §8; the `Memo` board): "1 of 7 in My tasks" between Previous task
 * and Next task, each a link to its memo that carries the queue in history state, and J and K for the same. Nothing for
 * a memo not opened from My tasks, or once the list no longer holds its task.
 */
export function QueuePosition({ from }: { from?: MemoFrom | undefined }) {
  const intl = useIntl()
  const nextTask = useNextTaskContext()
  const queue = nextTask?.queue
  const place = nextTask?.place
  const opener = (task: QueueTask | undefined) =>
    nextTask && task
      ? () => {
          nextTask.open(task.item)
        }
      : undefined
  useTaskKeys({ onNext: opener(place?.next), onPrevious: opener(place?.previous) })
  if (!place || !queue) return null

  const step = (task: QueueTask | undefined, which: 'previous' | 'next') => {
    const Icon = which === 'next' ? ChevronRight : ChevronLeft
    const icon = <Icon aria-hidden="true" className="rtl:rotate-180" />
    const shortcut = which === 'next' ? 'J' : 'K'
    if (!task) {
      return (
        <Button
          variant="ghost"
          size="icon-sm"
          disabled
          aria-label={intl.formatMessage(which === 'next' ? nm.noNext : nm.noPrevious)}
        >
          {icon}
        </Button>
      )
    }
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={intl.formatMessage(which === 'next' ? nmv.next : nmv.previous, { subject: task.subject })}
        aria-keyshortcuts={shortcut}
        render={
          <Link
            to="/memos/$memoId"
            params={{ memoId: task.item.memo.id }}
            search={from ? { from } : {}}
            state={queueState(queue)}
          />
        }
      >
        {icon}
      </Button>
    )
  }

  return (
    <nav aria-label={intl.formatMessage(nm.nav)} className="flex items-center gap-0.5 text-sm text-muted-foreground">
      {step(place.previous, 'previous')}
      <span className="px-1 tabular-nums">
        {intl.formatMessage(nmv.position, { position: place.position, total: place.total })}
      </span>
      {step(place.next, 'next')}
    </nav>
  )
}
