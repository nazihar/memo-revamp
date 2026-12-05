import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listWatchingInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import { unwatchMemo } from '@/api/generated/sdk.gen'
import type { WatchingItem } from '@/api/generated/types.gen'
import { BulkBarAction } from '@/components/page/BulkBar'
import type { DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import { referenceOf } from '@/features/memo/memo-fields'
import { statusLabels } from '@/features/memo/memo-messages'
import { statusTone } from '@/features/memo/memo-status'
import { usePhone } from '@/lib/use-media-query'
import { im } from './inbox-messages'
import { InboxList, SubjectCell } from './InboxList'
import { wm, wmv } from './watching-messages'
import { shortWhen } from './when'

const REASON = {
  MANUAL: wm.reasonMANUAL,
  INITIATED: wm.reasonINITIATED,
  ACTED: wm.reasonACTED,
  MENTIONED: wm.reasonMENTIONED,
}

/**
 * The Watching tab (redesign E04 T7, design §4.4): the memos I watch, newest first, on `InboxList` with Memo, Status
 * (the memo's status badge in words), Why you watch it, Watching since and ⋯ (Stop watching); Stop watching in bulk;
 * the footer's note, or "{n} of {total} selected" with the server's total. On phones each memo is a card: the subject
 * and its status, the reference, then "{reason} · since {date}". A watched memo is always one the person may read (the
 * server's rule), so there is no restricted row. A memo changed since the person last read it carries the unread
 * marker (design §8), cleared by the memo page's visit.
 */
export function WatchingTab() {
  const intl = useIntl()
  const phone = usePhone()
  const toast = useToast()
  const queryClient = useQueryClient()
  const list = useShowMore(
    (limit) => listWatchingInfiniteOptions({ query: { limit } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  // The server counts on the first page only.
  const total = list.query.data?.pages[0]?.total ?? undefined
  const [stopping, setStopping] = useState<string>()

  // The list, and each memo page's Watch toggle.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [{ _id: 'listWatching' }] }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'getMemoWatch' }] }),
    ])

  const stop = async (item: WatchingItem) => {
    setStopping(item.memoId)
    try {
      await unwatchMemo({ path: { id: item.memoId }, throwOnError: true })
      toast.show(intl.formatMessage(wm.stopped))
      await refresh()
    } catch {
      toast.show(intl.formatMessage(im.failed), 'error')
    } finally {
      setStopping(undefined)
    }
  }

  const columns: DataTableColumn<WatchingItem>[] = [
    {
      id: 'memo',
      phone: 'title',
      header: intl.formatMessage(wm.colMemo),
      cell: ({ row }) => (
        <SubjectCell
          memoId={row.original.memoId}
          subject={row.original.subject}
          unread={row.original.unread}
          detail={referenceOf(intl, row.original.reference)}
        />
      ),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(wm.colStatus),
      cell: ({ row }) => (
        <Badge tone={statusTone[row.original.status]}>{intl.formatMessage(statusLabels[row.original.status])}</Badge>
      ),
    },
    {
      id: 'reason',
      phone: 'meta',
      header: intl.formatMessage(wm.colReason),
      cell: ({ row }) => <span className="whitespace-nowrap">{intl.formatMessage(REASON[row.original.reason])}</span>,
    },
    {
      id: 'since',
      phone: 'meta',
      header: intl.formatMessage(wm.colSince),
      cell: ({ row }) => (
        <time dateTime={row.original.since} className="whitespace-nowrap tabular-nums">
          {phone
            ? intl.formatMessage(wmv.since, {
                date: intl.formatDate(row.original.since, { day: 'numeric', month: 'short' }),
              })
            : shortWhen(intl, row.original.since)}
        </time>
      ),
    },
  ]

  return (
    <InboxList<WatchingItem>
      caption={intl.formatMessage(im.tabWatching)}
      list={list.table}
      columns={columns}
      getRowId={(item) => item.memoId}
      rowName={(item) => `${referenceOf(intl, item.reference)} · ${item.subject}`}
      noun={intl.formatMessage(wm.noun)}
      bulk={{
        onDone: refresh,
        actions: ({ selected, busy, perform, nameOf }) => (
          <BulkBarAction
            disabled={busy}
            onClick={() =>
              void perform(
                'UNWATCH',
                selected.map((item) => item.memoId),
                Object.fromEntries(selected.map((item) => [item.memoId, nameOf(item)])),
              )
            }
          >
            {intl.formatMessage(wm.stop)}
          </BulkBarAction>
        ),
      }}
      menu={(item) => [
        <ResponsiveMenuItem key="stop" disabled={stopping === item.memoId} onSelect={() => void stop(item)}>
          {intl.formatMessage(wm.stop)}
        </ResponsiveMenuItem>,
      ]}
      note={intl.formatMessage(wm.note)}
      total={total}
      empty={<EmptyState title={intl.formatMessage(wm.empty)} description={intl.formatMessage(wm.emptyText)} />}
    />
  )
}

export default WatchingTab
