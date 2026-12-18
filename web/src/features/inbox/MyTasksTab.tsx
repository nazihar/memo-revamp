import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, MessageCircleQuestion, MessageSquare, ThumbsUp, Undo2 } from 'lucide-react'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { InboxItem, InboxPage, MyMemoPage, Named } from '@/api/generated/types.gen'
import { BulkBarAction } from '@/components/page/BulkBar'
import type { DataTableColumn } from '@/components/page/DataTable'
import { EmptyState, LoadingState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge, type Tone } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
import { AccountInitial } from '@/features/auth/AccountInitial'
import { useSession } from '@/features/auth/session'
import { referenceOf } from '@/features/memo/memo-fields'
import { usePhone } from '@/lib/use-media-query'
import { fm } from './inbox-messages'
import { InboxList, SubjectCell, type InboxBulk } from './InboxList'
import { asksOf, DEFAULT_TASK_SORT, inboxSearch, listParam, typeParam, wordsHash, type AskFilter } from './inbox-params'
import { memoListBody, myMemosOptions } from './memo-list'
import { km, kmv } from './my-tasks-messages'
import { pnm } from './pane-messages'
import { MY_TASKS_KEY, myTasksOptions, queueOf, queueState, type TaskQueue } from './queue'
import { isReturned, returnedRow, waitingRowId, withReturned, type WaitingRow } from './returned-rows'
import { TaskFilters, type TaskFilterChange } from './TaskFilters'
import { useTaskRowMenu } from './TaskRowMenu'
import type { TabProps } from './tabs'
import { useReadingPane } from './use-pane-keys'
import { memoName } from './team'
import { relativeWhen, shortWhen } from './when'

/** The list beside the reading pane, a chunk of its own: it brings the memo page's parts (design §13). */
const ReadingPane = lazy(() => import('./ReadingPane').then((m) => ({ default: m.ReadingPane })))

const ACTION = {
  APPROVE: km.actionAPPROVE,
  RECOMMEND: km.actionRECOMMEND,
  GIVE_OPINION: km.actionGIVE_OPINION,
  ANSWER: km.actionANSWER,
} as const

/** Each action's icon, as the `InboxTasks` board draws it before the words. */
const ACTION_ICON = {
  APPROVE: CircleCheck,
  RECOMMEND: ThumbsUp,
  GIVE_OPINION: MessageSquare,
  ANSWER: MessageCircleQuestion,
} as const

/** Each action's icon colour: approving green, the other asks blue; a memo sent back is amber. */
const ACTION_TONE = {
  APPROVE: 'text-status-ok-fg',
  RECOMMEND: 'text-info-fg',
  GIVE_OPINION: 'text-info-fg',
  ANSWER: 'text-info-fg',
} as const

/** How many memos sent back the list reads: an author rarely has more than a few back at once. */
const RETURNED_LIMIT = 100

const DAY = 86_400_000

/** Whole calendar days from [from] to [to], on the browser's calendar. */
function daysBetween(from: Date, to: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((end - start) / DAY)
}

/**
 * The due chip (design §4.3): solid "Overdue 2 days" (or "Overdue since 09:00" on the day) once past; amber "Due today,
 * 17:00", "Due tomorrow" or "Due in 3 days" when due before the page's `dueSoonBefore` (the server's "soon", the end of
 * the next working day, so the chip and the Due filter agree); otherwise neutral "Due in 4 days" or "Due 28 Nov".
 */
function dueChip(
  intl: IntlShape,
  dueAt: string,
  soonBefore: string | null | undefined,
  now: Date = new Date(),
): { words: string; tone: Tone } {
  const due = new Date(dueAt)
  const time = intl.formatTime(due, { hour: '2-digit', minute: '2-digit' })
  if (due.getTime() < now.getTime()) {
    const days = daysBetween(due, now)
    return {
      words: days < 1 ? intl.formatMessage(kmv.overdueSince, { time }) : intl.formatMessage(kmv.overdueDays, { days }),
      tone: 'overdue',
    }
  }
  const days = daysBetween(now, due)
  // Without the server's word (an older answer), today and tomorrow are soon.
  const soon = soonBefore ? due.getTime() < new Date(soonBefore).getTime() : days <= 1
  const words =
    days < 1
      ? intl.formatMessage(kmv.dueToday, { time })
      : days === 1
        ? intl.formatMessage(km.dueTomorrow)
        : days < 7
          ? intl.formatMessage(kmv.dueInDays, { days })
          : intl.formatMessage(kmv.dueOn, { date: intl.formatDate(due, { day: 'numeric', month: 'short' }) })
  return { words, tone: soon ? 'warn' : 'neutral' }
}

/** Who the task is with besides the person: acting for someone, claimed (by them or another), shared, or blocked. */
function noteOf(intl: IntlShape, item: InboxItem, me: string | undefined): string | undefined {
  if (item.blocked) return intl.formatMessage(km.blocked)
  if (item.actingFor) return intl.formatMessage(kmv.actingFor, { name: item.actingFor.name })
  if (item.claimedBy) {
    return item.claimedBy.id === me
      ? intl.formatMessage(km.claimedByYou)
      : intl.formatMessage(kmv.claimedBy, { name: item.claimedBy.name })
  }
  return item.shared ? intl.formatMessage(km.shared) : undefined
}

/**
 * The My tasks tab (redesign E04 T6, design §4.3; the InboxTasks boards): the person's open tasks from
 * `POST /inbox/tasks/query`, due first by default, filtered by the words (in the fragment, never in a URL), memo types
 * and Due, all three kept in the address. Memo, Your action, Type, From, Received, Due and ⋯ (Claim, Release, Watch or
 * Stop watching); Claim, Release and Watch in bulk; the server's total in the footer while rows are selected. Every
 * subject link carries the list's view (`queueState`), so the memo page knows the queue it was opened from (design §6).
 * A memo changed since the person last read it has the unread dot, a semibold subject and "Unread: " (design §8); the
 * memo page's visit refetches the list, so the marker is gone when they come back. At 1400 px and wider the Reading pane
 * switch (T13, design §7) shows the list as 380 px rows beside the selected memo (`ReadingPane`).
 */
export function MyTasksTab({ search, hash, go }: TabProps) {
  const intl = useIntl()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const me = useSession().data?.user?.id
  const queue = queueOf(search, hash)
  const memoTypes = useQuery(listMemoTypesOptions()).data ?? []
  const pane = useReadingPane()

  const list = useShowMore(
    (limit) => ({ ...myTasksOptions(queue, limit), placeholderData: keepPreviousData }),
    (page: InboxPage) => ({ items: page.items, next: page.nextCursor }),
  )
  // The server counts, and says what "soon" is, on the first page.
  const first = list.query.data?.pages[0]
  const total = first?.total ?? undefined
  const soonBefore = first?.dueSoonBefore

  // The lists a task or a watch changes: My tasks, Home's next tasks, the Ongoing and Ended bells and each memo page's
  // Watch toggle.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: MY_TASKS_KEY }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'listMyTasks' }] }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'queryMyMemos' }] }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'getMemoWatch' }] }),
    ])
  const menu = useTaskRowMenu(refresh)

  // "Asks you to" as the address has it: Change and resubmit is the memos sent back, above the tasks.
  const asks = asksOf(search)
  const show = (next: Omit<TaskQueue, 'asks'>, nextAsks: readonly AskFilter[], words: string) => {
    go(
      inboxSearch('tasks', {
        sort: next.sort === DEFAULT_TASK_SORT ? undefined : next.sort,
        type: typeParam(next.types),
        due: next.due,
        ask: listParam(nextAsks),
        from: next.from,
      }),
      { hash: words },
    )
  }
  const change = (filter: TaskFilterChange) => {
    const { due, from, ...rest } = { ...queue, ...filter }
    show({ ...rest, ...(due ? { due } : {}), ...(from ? { from } : {}) }, filter.asks ?? asks, hash)
  }
  const active =
    queue.types.length > 0 ||
    queue.due !== undefined ||
    queue.q !== undefined ||
    asks.length > 0 ||
    queue.from !== undefined
  // Only Change and resubmit asked for: the memos sent back, no task.
  const tasksShown = asks.length === 0 || asks.some((a) => a !== 'resubmit')
  // The memos sent back have no due time.
  const returnedShown = (asks.length === 0 || asks.includes('resubmit')) && !queue.due

  // The memos sent back to the reader (a return makes no task): rows of the same list, "Change and resubmit", with the
  // toolbar's words and memo types; From is who sent it back.
  const returnedQuery = useInfiniteQuery({
    ...myMemosOptions(memoListBody('RETURNED', search, hash, RETURNED_LIMIT)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: MyMemoPage) => last.nextCursor ?? undefined,
    enabled: returnedShown,
    placeholderData: keepPreviousData,
  })
  const returned = returnedShown
    ? (returnedQuery.data?.pages[0]?.items ?? [])
        .map(returnedRow)
        .filter((row) => !queue.from || row.from?.id === queue.from)
    : []
  const taskRows = tasksShown ? list.rows : []
  const more = tasksShown && list.table.more.hasMore
  const rows = withReturned(taskRows, returned, queue.sort, more)
  const listed = (tasksShown ? (total ?? list.rows.length) : 0) + returned.length

  // From: the people who handed the person the tasks loaded so far, and who sent memos back, remembered while the tab
  // is open.
  const [senders, setSenders] = useState<Named[]>([])
  const fresh = rows
    .map((item) => item.from)
    .filter(
      (p, i, all): p is Named =>
        !!p && !senders.some((s) => s.id === p.id) && all.findIndex((q) => q?.id === p.id) === i,
    )
  if (fresh.length > 0) setSenders([...senders, ...fresh])
  const state = queueState(queue)

  // The bulk actions are the tasks': a memo sent back is the reader's own, with no task to claim and always followed.
  const tasksOf = (selected: WaitingRow[]) => selected.filter((row): row is InboxItem => !isReturned(row))
  const act = (action: 'CLAIM' | 'RELEASE', selected: WaitingRow[], perform: InboxBulk<WaitingRow>['perform']) => {
    const tasks = tasksOf(selected)
    void perform(
      action,
      tasks.map((item) => item.taskId),
      Object.fromEntries(tasks.map((item) => [item.taskId, memoName(intl, item.memo)])),
    )
  }
  const watch = (selected: WaitingRow[], perform: InboxBulk<WaitingRow>['perform']) => {
    const memos = new Map(tasksOf(selected).map((item) => [item.memo.id, memoName(intl, item.memo)]))
    void perform('WATCH', [...memos.keys()], Object.fromEntries(memos))
  }

  const columns: DataTableColumn<WaitingRow>[] = [
    {
      id: 'memo',
      grow: true,
      phone: 'title',
      header: intl.formatMessage(km.colMemo),
      cell: ({ row }) => {
        const item = row.original
        const note = isReturned(item) ? undefined : noteOf(intl, item, me)
        const chip: ReactNode = note ? <Badge tone="neutral">{note}</Badge> : undefined
        const reference = referenceOf(intl, item.memo.reference)
        return (
          <SubjectCell
            memoId={item.memo.id}
            subject={item.memo.subject}
            unread={item.unread}
            detail={
              item.round > 1 ? intl.formatMessage(kmv.referenceRound, { reference, round: item.round }) : reference
            }
            note={chip}
            restricted={item.memo.restricted ? { badge: chip } : undefined}
            state={state}
          />
        )
      },
    },
    {
      id: 'action',
      phone: 'meta',
      header: intl.formatMessage(km.colAction),
      cell: ({ row }) => {
        const item = row.original
        // A memo sent back reads "Change and resubmit", "Returned to you" under it, its icon amber (the board).
        const returned = isReturned(item)
        const Icon = returned ? Undo2 : ACTION_ICON[item.action]
        const words = intl.formatMessage(returned ? km.askResubmit : ACTION[item.action])
        const step = returned ? intl.formatMessage(km.returnedToYou) : item.stepName
        const action = (
          <span className="flex items-center gap-1.5 font-medium whitespace-nowrap">
            <Icon
              aria-hidden="true"
              className={cn('size-3.5 shrink-0', returned ? 'text-status-warn-fg' : ACTION_TONE[item.action])}
            />
            {words}
          </span>
        )
        if (phone || !step) return action
        return (
          <div className="flex min-w-0 flex-col">
            {action}
            <span className="truncate text-xs text-muted-foreground">{step}</span>
          </div>
        )
      },
    },
    {
      id: 'type',
      phone: 'meta',
      header: intl.formatMessage(km.colType),
      cell: ({ row }) => {
        const type = row.original.memo.type?.name
        if (type) return <span className="truncate">{type}</span>
        return phone ? null : <span className="text-muted-foreground">{intl.formatMessage(km.none)}</span>
      },
    },
    {
      id: 'from',
      phone: 'meta',
      header: intl.formatMessage(km.colFrom),
      cell: ({ row }) => {
        const from = row.original.from
        if (!from) return phone ? null : <span className="text-muted-foreground">{intl.formatMessage(km.none)}</span>
        if (phone) return intl.formatMessage(kmv.from, { name: from.name })
        return (
          <div className="flex min-w-0 items-center gap-2">
            <AccountInitial name={from.name} />
            <span className="truncate">{from.name}</span>
          </div>
        )
      },
    },
    {
      id: 'received',
      phone: 'meta',
      header: intl.formatMessage(km.colReceived),
      cell: ({ row }) => {
        const at = isReturned(row.original) ? row.original.at : row.original.assignedAt
        return (
          <time dateTime={at} className="whitespace-nowrap tabular-nums">
            {phone ? relativeWhen(intl, at) : shortWhen(intl, at)}
          </time>
        )
      },
    },
    {
      id: 'due',
      phone: 'badge',
      header: intl.formatMessage(km.colDue),
      cell: ({ row }) => {
        const dueAt = isReturned(row.original) ? undefined : row.original.dueAt
        if (!dueAt)
          return phone ? null : (
            <span className="whitespace-nowrap text-muted-foreground">{intl.formatMessage(km.noDue)}</span>
          )
        const chip = dueChip(intl, dueAt, soonBefore)
        return (
          <Badge tone={chip.tone} className={phone ? undefined : 'whitespace-nowrap'}>
            {chip.words}
          </Badge>
        )
      },
    },
  ]

  const filters = (
    <TaskFilters
      queue={queue}
      asks={asks}
      memoTypes={memoTypes}
      senders={senders}
      total={total}
      onChange={change}
      onWords={(q) => {
        go(search, { hash: wordsHash(q), replace: true })
      }}
    />
  )
  // Only where there is room for it (1400 px and wider): narrower windows and phones open a memo as its page.
  const toolbar = pane.wide ? (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {filters}
      <Label className="text-sm font-normal">
        <Switch checked={pane.on} onCheckedChange={pane.choose} />
        {intl.formatMessage(pnm.toggle)}
      </Label>
    </div>
  ) : (
    filters
  )

  if (pane.shown) {
    return (
      <div className="flex flex-col gap-3">
        {toolbar}
        <Suspense fallback={<LoadingState />}>
          <ReadingPane
            list={{ rows: list.rows, more: list.table.more, total, loading: list.query.isPending }}
            queue={queue}
            task={search.task}
            onTask={(task) => {
              go({ ...search, task }, { hash })
            }}
          />
        </Suspense>
      </div>
    )
  }

  const clearFilters = () => {
    show({ sort: queue.sort, types: [] }, [], '')
  }
  return (
    <div className="flex flex-col gap-3">
      {toolbar}
      <InboxList<WaitingRow>
        caption={intl.formatMessage(fm.tabTasks)}
        list={{
          ...list.table,
          rows,
          // Waits for both reads; Show more is the tasks' while they are listed.
          state: tasksShown ? list.table.state : returnedQuery.isPending ? 'loading' : 'ready',
          more: { ...list.table.more, hasMore: more },
        }}
        columns={columns}
        getRowId={waitingRowId}
        rowName={(item) => memoName(intl, item.memo)}
        noun={intl.formatMessage(km.noun)}
        total={listed}
        bulk={{
          onDone: refresh,
          actions: ({ selected, busy, perform }) => (
            <>
              <BulkBarAction
                disabled={busy}
                onClick={() => {
                  act('CLAIM', selected, perform)
                }}
              >
                {intl.formatMessage(km.claim)}
              </BulkBarAction>
              <BulkBarAction
                disabled={busy}
                onClick={() => {
                  act('RELEASE', selected, perform)
                }}
              >
                {intl.formatMessage(km.release)}
              </BulkBarAction>
              <BulkBarAction
                disabled={busy}
                onClick={() => {
                  watch(selected, perform)
                }}
              >
                {intl.formatMessage(km.watch)}
              </BulkBarAction>
            </>
          ),
        }}
        menu={(item) => (isReturned(item) ? [] : menu(item))}
        empty={<EmptyState title={intl.formatMessage(km.empty)} description={intl.formatMessage(km.emptyText)} />}
        filters={{
          active,
          title: intl.formatMessage(km.noMatch),
          description: intl.formatMessage(km.noMatchText),
          onClear: clearFilters,
        }}
      />
    </div>
  )
}

export default MyTasksTab
