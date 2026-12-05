import { useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import type { InboxItem, InboxPage, MemoView } from '@/api/generated/types.gen'
import { useListBatch } from '@/components/page/use-show-more'
import { ToastContext } from '@/components/ui/toast-context'
import {
  MY_TASKS_KEY,
  myTasksOptions,
  queueState,
  useMyTasksQueue,
  useOpenedFrom,
  type TaskQueue,
} from '@/features/inbox/queue'
import { PREFERENCE_KEYS, readPreference, removePreference, writePreference } from '@/lib/preferences'
import { DECISION_RULES, type DecisionKind } from '../decide/decision-kinds'
import { referenceOf } from '../memo-fields'
import { backTargetOf, type MemoFrom } from '../page/memo-search'
import { pm } from '../page/page-messages'
import { nm, nmv } from './next-messages'

/**
 * "Open my next task after this" (design §8): on by default and remembered per browser as `memo.nextTask`, where only
 * `off` is ever stored (E04 research R5; the key is E04 T5's, E05 adds none).
 */
export function useNextTaskChoice(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => readPreference(PREFERENCE_KEYS.nextTask) !== 'off')
  const choose = useCallback((next: boolean) => {
    setOn(next)
    if (next) removePreference(PREFERENCE_KEYS.nextTask)
    else writePreference(PREFERENCE_KEYS.nextTask, 'off')
  }, [])
  return [on, choose]
}

/** A task of the queue as the page names it: its row, its subject, and its place in the list when the list holds it. */
export interface QueueTask {
  item: InboxItem
  subject: string
  position?: number
  total?: number
}

/** What the decision dialogs that leave the task show (`DecisionDialog`'s `nextTask`, design §7). */
export interface NextTaskOffer {
  /** The box "Open my next task after this". */
  on: boolean
  onChange: (on: boolean) => void
  /** The task that would open next; null when this is the last one; undefined while the queue is still loading. */
  target: QueueTask | null | undefined
}

/** The memo's place in the queue it was opened from, for the header (design §8). */
export interface QueuePlace {
  position: number
  total: number
  previous?: QueueTask
  next?: QueueTask
}

export interface NextTask {
  /** The My tasks view the memo was opened from (history state), or null. */
  queue: TaskQueue | null
  /** Without a queue, or when the list does not hold the task (any more), there is none. */
  place?: QueuePlace
  /** Opens a task of the queue, carrying the queue in history state (never in the address). */
  open: (item: InboxItem) => void
  /** Only for a memo opened from My tasks. */
  offer?: NextTaskOffer
  /**
   * A decision went through: [before] is the memo as the dialog had it, [after] as the server answered. When the task
   * has left the reader, the next task opens (box ticked), or the toast offers it (unticked), or, after the last one,
   * the Inbox opens; without a queue the page goes back where the reader came from (§4.1). [kind] names the decision in
   * the toast; without it the task has left when the memo no longer gives the reader that task.
   */
  decided: (before: MemoView, after: MemoView, kind?: DecisionKind) => void
}

/** The memo page's next task, for its header's queue slot (`QueuePosition`) and its decisions. */
export const NextTaskContext = createContext<NextTask | null>(null)

export function useNextTaskContext(): NextTask | null {
  return useContext(NextTaskContext)
}

/**
 * Next task for the memo [view] (redesign E05 T13, design §8), on E04's queue (`features/inbox/queue.ts`): the queue the
 * memo was opened from (history state), the task's place in it, and what happens after a decision that leaves the task.
 * The task is the one the memo gave the reader when it loaded; it stays the same after the decision, when the memo no
 * longer has it, so the queue still knows which task came next.
 */
export function useNextTask(view: MemoView | undefined, from: MemoFrom | undefined): NextTask {
  const intl = useIntl()
  const navigate = useNavigate()
  const router = useRouter()
  const queryClient = useQueryClient()
  const toast = useContext(ToastContext)
  const queue = useOpenedFrom()
  const [on, choose] = useNextTaskChoice()

  const current = view?.myTask?.id
  const [taskId, setTaskId] = useState(current)
  if (current !== undefined && current !== taskId) setTaskId(current)

  const where = useMyTasksQueue(queue, taskId ?? '')
  const batch = useListBatch()
  const rows = queue
    ? (queryClient
        .getQueryData<InfiniteData<InboxPage>>(myTasksOptions(queue, batch).queryKey)
        ?.pages.flatMap((page) => page.items) ?? [])
    : []
  const total = where.total ?? rows.length
  const task = (item: InboxItem): QueueTask => {
    const index = rows.findIndex((row) => row.taskId === item.taskId)
    return {
      item,
      subject: item.memo.subject ?? referenceOf(intl, item.memo.reference),
      ...(index >= 0 ? { position: index + 1, total } : {}),
    }
  }

  const open = (item: InboxItem) => {
    void navigate({
      to: '/memos/$memoId',
      params: { memoId: item.memo.id },
      search: from ? { from } : {},
      state: queueState(queue ?? { sort: 'due', types: [] }),
    })
  }

  const place: QueuePlace | undefined =
    queue && where.position !== undefined
      ? {
          position: where.position,
          total,
          ...(where.previous ? { previous: task(where.previous) } : {}),
          ...(where.next ? { next: task(where.next) } : {}),
        }
      : undefined

  // The next task after this one; once none is left after it, the nearest before it (the reader skipped ahead).
  let target: QueueTask | null | undefined
  if (!queue) target = undefined
  else if (where.next) target = task(where.next)
  else if (where.pending) target = undefined
  else target = where.previous ? task(where.previous) : null

  const goBack = () => {
    const back = backTargetOf(from)
    switch (back.kind) {
      case 'search':
        if (router.history.canGoBack()) router.history.back()
        else void navigate({ to: '/search' })
        return
      case 'home':
        void navigate({ to: '/' })
        return
      case 'notifications':
        void navigate({ to: '/notifications' })
        return
      case 'committee':
        void navigate({ to: '/committees/$forumId', params: { forumId: back.forumId } })
        return
      case 'inbox':
        void navigate({ to: '/inbox', search: { tab: back.tab ?? 'tasks' } })
        return
    }
  }

  const settle = (done: string, next: QueueTask | null) => {
    // The decided task leaves the list: the next memo's place is counted again.
    void queryClient.invalidateQueries({ queryKey: MY_TASKS_KEY })
    if (!next) {
      toast?.show(`${done} ${intl.formatMessage(nm.lastToast)}`)
      void navigate({ to: '/inbox' })
    } else if (on) {
      toast?.show(`${done} ${intl.formatMessage(nmv.opening, { subject: next.subject })}`)
      open(next.item)
    } else {
      toast?.show(done, 'success', [
        {
          label: intl.formatMessage(nm.openNext),
          onClick: () => {
            open(next.item)
          },
        },
        {
          label: intl.formatMessage(pm.backInbox),
          onClick: () => void navigate({ to: '/inbox' }),
        },
      ])
    }
  }

  // A decision made while the queue was still loading waits for it.
  const waiting = useRef<string | null>(null)
  const ready = target !== undefined
  const finish = useEffectEvent(() => {
    const done = waiting.current
    if (done === null || target === undefined) return
    waiting.current = null
    settle(done, target)
  })
  useEffect(() => {
    if (ready) finish()
  }, [ready])

  const decided = (before: MemoView, after: MemoView, kind?: DecisionKind) => {
    const leaves = kind ? DECISION_RULES[kind].leavesTask : after.myTask?.id !== before.myTask?.id
    if (!leaves) return
    if (!queue) {
      goBack()
      return
    }
    const done = intl.formatMessage(nmv.done, { kind: kind ?? 'other', reference: referenceOf(intl, before.reference) })
    if (target === undefined) waiting.current = done
    else settle(done, target)
  }

  return {
    queue,
    ...(place ? { place } : {}),
    open,
    ...(queue ? { offer: { on, onChange: choose, target } } : {}),
    decided,
  }
}
