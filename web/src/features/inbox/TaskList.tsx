import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listMyTasksInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { InboxItem } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SimpleSelect } from '@/components/ui/select'
import { dueLabel, isOverdue } from '@/features/memo/due'
import { referenceOf } from '@/features/memo/memo-fields'
import { mm, mmv } from '@/features/memo/memo-messages'
import { cn } from '@/lib/utils'
import { useBulk, useSelection, type BulkAction } from './bulk'
import { BulkBar, BulkResults, BulkSpacer, SelectAll } from './BulkBar'
import { im } from './inbox-messages'
import type { TabProps } from './tabs'
import { Listing, ROW, SelectableItem } from './Listing'
import { memoName } from './team'

/**
 * My tasks as it was before the redesign, kept working inside the new frame until E04 T6 replaces it with the board's
 * table (`MyTasksTab`): by assignment or by due time, with Claim, Release and Watch in bulk (never a decision). It reads
 * `GET /inbox/tasks`, which orders by due time or newest first; T6 moves to `POST /inbox/tasks/query` with due first by
 * default, newest and oldest.
 */
export function TaskList({ search, go }: TabProps) {
  const byDue = search.sort === 'due'
  const intl = useIntl()
  const queryClient = useQueryClient()
  const page = { query: { limit: 25, ...(byDue ? { sort: 'due' } : {}) } }
  const list = useInfiniteQuery({
    ...listMyTasksInfiniteOptions(page),
    initialPageParam: page,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const selection = useSelection(items.map((i) => i.taskId))
  const bulk = useBulk(intl, async () => {
    selection.clear()
    await queryClient.invalidateQueries({ queryKey: [{ _id: 'listMyTasks' }] })
  })
  const chosen = items.filter((i) => selection.has(i.taskId))
  const act = (action: Exclude<BulkAction, 'WATCH' | 'UNWATCH' | 'REASSIGN'>) =>
    void bulk.perform(
      action,
      chosen.map((i) => i.taskId),
      Object.fromEntries(chosen.map((i) => [i.taskId, memoName(intl, i.memo)])),
    )
  const watch = () => {
    const memos = new Map(chosen.map((i) => [i.memo.id, memoName(intl, i.memo)]))
    void bulk.perform('WATCH', [...memos.keys()], Object.fromEntries(memos))
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <label htmlFor="inbox-sort" className="text-sm font-medium">
          {intl.formatMessage(im.sort)}
        </label>
        <SimpleSelect<'assigned' | 'due'>
          id="inbox-sort"
          className="w-auto"
          value={byDue ? 'due' : 'assigned'}
          onValueChange={(sort) => {
            go({ tab: 'tasks', ...(sort === 'due' ? { sort } : {}) })
          }}
          options={[
            { value: 'assigned', label: intl.formatMessage(im.sortAssigned) },
            { value: 'due', label: intl.formatMessage(im.sortDue) },
          ]}
        />
      </div>
      <BulkResults run={bulk.run} onDismiss={bulk.dismiss} />
      <BulkBar count={selection.selected.length} onClear={selection.clear}>
        <Button
          variant="outline"
          disabled={bulk.busy}
          onClick={() => {
            act('CLAIM')
          }}
        >
          {intl.formatMessage(im.claim)}
        </Button>
        <Button
          variant="outline"
          disabled={bulk.busy}
          onClick={() => {
            act('RELEASE')
          }}
        >
          {intl.formatMessage(im.release)}
        </Button>
        <Button variant="outline" disabled={bulk.busy} onClick={watch}>
          {intl.formatMessage(im.watch)}
        </Button>
      </BulkBar>
      <Listing
        pending={list.isPending}
        error={list.isError}
        onRetry={() => void list.refetch()}
        empty={items.length === 0 ? intl.formatMessage(mm.emptyTasks) : undefined}
        more={list.hasNextPage ? () => void list.fetchNextPage() : undefined}
        loadingMore={list.isFetchingNextPage}
        header={<SelectAll total={items.length} selected={selection.selected.length} onChange={selection.setAll} />}
      >
        {items.map((item) => (
          <SelectableItem
            key={item.taskId}
            name={memoName(intl, item.memo)}
            checked={selection.has(item.taskId)}
            onChange={(on) => {
              selection.toggle(item.taskId, on)
            }}
          >
            <TaskRow item={item} />
          </SelectableItem>
        ))}
      </Listing>
      <BulkSpacer count={selection.selected.length} />
    </>
  )
}

function TaskRow({ item }: { item: InboxItem }) {
  const intl = useIntl()
  const waiting = intl.formatMessage(mmv.assignedAt, {
    time: intl.formatDate(item.assignedAt, { dateStyle: 'medium', timeStyle: 'short' }),
  })
  if (item.memo.restricted) {
    return (
      <div className={cn(ROW, 'hover:bg-transparent')}>
        <span className="flex items-center gap-2 font-medium">
          <Lock aria-hidden="true" className="size-4" />
          {intl.formatMessage(mm.restricted)}
        </span>
        <span className="text-xs text-muted-foreground">{intl.formatMessage(mm.restrictedHint)}</span>
      </div>
    )
  }
  return (
    <Link to="/memos/$memoId" params={{ memoId: item.memo.id }} className={ROW}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{item.memo.subject}</span>
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(mmv.referenceRound, {
            reference: referenceOf(intl, item.memo.reference),
            round: item.round,
          })}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {item.stepName ? <span>{item.stepName}</span> : null}
        {item.kind === 'OPINION' ? <Badge tone="neutral">{intl.formatMessage(mm.kindOpinion)}</Badge> : null}
        {item.kind === 'CLARIFY' ? <Badge tone="neutral">{intl.formatMessage(mm.kindClarify)}</Badge> : null}
        {item.blocked ? <Badge tone="warn">{intl.formatMessage(mm.blocked)}</Badge> : null}
        {item.dueAt ? (
          <Badge tone={isOverdue(item.dueAt) ? 'danger' : 'neutral'}>{dueLabel(intl, item.dueAt)}</Badge>
        ) : null}
        {item.actingFor ? (
          <Badge tone="neutral">{intl.formatMessage(mmv.actingFor, { name: item.actingFor.name })}</Badge>
        ) : null}
        {item.claimedBy ? (
          <Badge tone="neutral">{intl.formatMessage(mmv.claimedBy, { name: item.claimedBy.name })}</Badge>
        ) : item.shared ? (
          <Badge tone="neutral">{intl.formatMessage(mm.sharedBadge)}</Badge>
        ) : null}
        <time dateTime={item.assignedAt}>{waiting}</time>
      </span>
    </Link>
  )
}

export default TaskList
