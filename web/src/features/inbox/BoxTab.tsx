import { Link } from '@tanstack/react-router'
import { FilePlus2 } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listMyMemosInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { BoxItem } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles, mmv, statusLabels } from '@/features/memo/memo-messages'
import { statusTone } from '@/features/memo/memo-status'
import { usePhone } from '@/lib/use-media-query'
import { fm, fmv } from './inbox-messages'
import { inboxSearch, SENT_STATUSES, sentStatusOf, type SentStatus } from './inbox-params'
import type { TabProps } from './tabs'
import { relativeWhen, shortWhen } from './when'

export type Box = 'drafts' | 'sent' | 'closed'

/** Sent's filter when no status is chosen. */
const ALL = 'ALL' as const

const caption = { drafts: fm.tabDrafts, sent: fm.tabSent, closed: fm.tabClosed }
const empty = {
  drafts: [fm.emptyDrafts, fm.emptyDraftsText, true],
  sent: [fm.emptySent, fm.emptySentText, true],
  closed: [fm.emptyClosed, fm.emptyClosedText, false],
} as const

/**
 * Drafts, Sent and Closed (redesign E04 design §4.1): the memos I write, on `DataTable` with Memo, Status, With (Sent
 * only) and Updated; Show more by cursor (50 rows, 25 on phones); no selection. On phones each memo is a card: the
 * subject, its status, then "{ref} · {holders}" and how long ago it changed. Sent has All / Returned / In review above
 * it (the box's `status`, E04 T11), kept in the address.
 */
export function BoxTab({
  box,
  status,
  onStatus,
}: {
  box: Box
  /** Sent only: the memos returned to the person, or those in review; all when absent. */
  status?: SentStatus | undefined
  onStatus?: (status: SentStatus | undefined) => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const list = useShowMore(
    (limit) => listMyMemosInfiniteOptions({ query: { box, limit, ...(status ? { status } : {}) } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const holders = (item: BoxItem) =>
    item.withForum
      ? intl.formatMessage(fmv.withForum, { committee: item.withForum })
      : item.holders.map((h) => h.name).join(', ')

  const columns: DataTableColumn<BoxItem>[] = [
    {
      id: 'memo',
      phone: 'title',
      header: intl.formatMessage(fm.colMemo),
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col">
          <Link
            to="/memos/$memoId"
            params={{ memoId: row.original.id }}
            className="font-medium hover:underline focus-visible:underline"
          >
            {row.original.subject}
          </Link>
          {phone ? null : (
            <span className="text-xs text-muted-foreground">
              {intl.formatMessage(mmv.referenceRound, {
                reference: referenceOf(intl, row.original.reference),
                round: row.original.round,
              })}
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(fm.colStatus),
      cell: ({ row }) => (
        <Badge tone={statusTone[row.original.status]}>{intl.formatMessage(statusLabels[row.original.status])}</Badge>
      ),
    },
    // On phones the reference leads the card's second line.
    ...(phone
      ? [
          {
            id: 'reference',
            phone: 'meta',
            header: intl.formatMessage(fm.colMemo),
            cell: ({ row }) => referenceOf(intl, row.original.reference),
          } satisfies DataTableColumn<BoxItem>,
        ]
      : []),
    ...(box === 'sent'
      ? [
          {
            id: 'with',
            phone: 'meta',
            header: intl.formatMessage(fm.colWith),
            cell: ({ row }) => holders(row.original) || (phone ? '' : intl.formatMessage(fm.nobody)),
          } satisfies DataTableColumn<BoxItem>,
        ]
      : []),
    {
      id: 'updated',
      phone: 'meta',
      header: intl.formatMessage(fm.colUpdated),
      cell: ({ row }) => (
        <time dateTime={row.original.updatedAt} className="whitespace-nowrap">
          {phone ? relativeWhen(intl, row.original.updatedAt) : shortWhen(intl, row.original.updatedAt)}
        </time>
      ),
    },
  ]

  const [title, text, newMemo] =
    status === 'RETURNED' ? ([fm.emptyReturned, fm.emptyReturnedText, false] as const) : empty[box]
  const table = (
    <DataTable
      caption={intl.formatMessage(caption[box])}
      columns={columns}
      getRowId={(item) => item.id}
      {...list.table}
      empty={
        <EmptyState
          title={intl.formatMessage(title)}
          description={intl.formatMessage(text)}
          action={
            newMemo ? (
              <Button variant="outline" render={<Link to="/memos/new" />}>
                <FilePlus2 aria-hidden="true" />
                {intl.formatMessage(memoTitles.newMemo)}
              </Button>
            ) : undefined
          }
        />
      }
    />
  )
  if (!onStatus) return table
  // Sent's filter: segmented tabs (Rules §6), each an address, so the arrow keys move and Enter or Space chooses.
  const choice = status ?? ALL
  return (
    <Tabs
      value={choice}
      onValueChange={(next: typeof choice) => {
        onStatus(next === ALL ? undefined : next)
      }}
      className="gap-3"
    >
      <TabsList look="segmented" aria-label={intl.formatMessage(fm.sentFilter)} activateOnFocus={false}>
        {[ALL, ...SENT_STATUSES].map((s) => (
          <TabsTrigger key={s} value={s}>
            {intl.formatMessage(s === ALL ? fm.sentAll : statusLabels[s])}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={choice}>{table}</TabsContent>
    </Tabs>
  )
}

/** The Drafts tab. */
export function DraftsTab() {
  return <BoxTab box="drafts" />
}

/** The Sent tab, with All / Returned / In review from the address (`?tab=sent&status=RETURNED`). */
export function SentTab({ search, go }: TabProps) {
  return (
    <BoxTab
      box="sent"
      status={sentStatusOf(search)}
      onStatus={(status) => {
        go(inboxSearch('sent', { status }))
      }}
    />
  )
}

/** The Closed tab. */
export function ClosedTab() {
  return <BoxTab box="closed" />
}
