import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Bell, BellRing, FilePlus2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { unwatchMemo, watchMemo } from '@/api/generated/sdk.gen'
import type { MyMemoItem, MyMemoPage } from '@/api/generated/types.gen'
import type { DataTableColumn } from '@/components/page/DataTable'
import { BackLink } from '@/components/page/BackLink'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { WatchTip } from '@/features/memo/WatchTip'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles, mmv, statusLabels } from '@/features/memo/memo-messages'
import { statusIcon, statusTone } from '@/features/memo/memo-status'
import { useRestoreMemo } from '@/features/memo/page/use-restore'
import { usePhone } from '@/lib/use-media-query'
import {
  DRAFTS_BY,
  ENDED_WITHIN,
  inboxSearch,
  listParam,
  MAX_TYPES,
  ONGOING_STATUSES,
  ongoingStatusOf,
  OUTCOMES,
  outcomesOf,
  PART_FILTERS,
  typeParam,
  typesOf,
  UPDATES_FILTERS,
  wordsHash,
  wordsOf,
  type InboxSearch,
  type InboxTab,
} from './inbox-params'
import { fm } from './inbox-messages'
import { InboxList, SubjectCell } from './InboxList'
import { ListFilters, type ListFilter } from '@/components/page/ListFilters'
import { lm, lmv } from './memo-list-messages'
import { memoCountOptions, memoListBody, MY_MEMOS_KEY, myMemosOptions, type MemoListView } from './memo-list'
import type { TabProps } from './tabs'
import { relativeWhen, shortWhen } from './when'

type ListTab = Extract<InboxTab, 'drafts' | 'progress' | 'done'>

const VIEW: Record<ListTab, MemoListView> = { drafts: 'DRAFTS', progress: 'ONGOING', done: 'ENDED' }

const PART = {
  INITIATOR: lm.partINITIATOR,
  COAUTHOR: lm.partCOAUTHOR,
  APPROVER: lm.partAPPROVER,
  OPINION: lm.partOPINION,
  COPY: lm.partCOPY,
  SHARED: lm.partSHARED,
  NOTIFIED: lm.partNOTIFIED,
  COMMITTEE: lm.partCOMMITTEE,
} as const

const PART_FILTER = {
  wrote: lm.partWrote,
  decided: lm.partDecided,
  opinion: lm.partOpinion,
  copy: lm.partCopy,
  mentioned: lm.partMentioned,
  committee: lm.partCommittee,
} as const

const OUTCOME_STATUS = {
  approved: 'APPROVED',
  rejected: 'REJECTED',
  withdrawn: 'WITHDRAWN',
  cancelled: 'CANCELLED',
  closed: 'CLOSED',
} as const

const ENDED = { '30': lm.ended30, '90': lm.ended90, '365': lm.ended365 } as const

const day = (intl: IntlShape, at: string) => intl.formatDate(at, { day: 'numeric', month: 'short' })

/** The row's second word on the reader's part: waiting for them, what they last did and when, or a mention. */
function partDetail(intl: IntlShape, item: MyMemoItem): string | undefined {
  if (item.waiting) return intl.formatMessage(lm.waiting)
  if (item.lastAction && item.lastActionAt) {
    return intl.formatMessage(lmv.lastAction, { action: item.lastAction, date: day(intl, item.lastActionAt) })
  }
  return item.mentioned ? intl.formatMessage(lm.mentioned) : undefined
}

/** Where a memo in review is now: the committee, or the step and who holds it; a returned memo, back with its author. */
function whereNow(intl: IntlShape, item: MyMemoItem): string {
  if (item.status === 'RETURNED') {
    return item.authored || !item.initiator
      ? intl.formatMessage(lm.sentBackToYou)
      : intl.formatMessage(lmv.sentBackTo, { name: item.initiator.name })
  }
  if (item.withForum) return intl.formatMessage(lmv.withForum, { committee: item.withForum })
  const names = item.holders.map((h) => h.name).join(', ')
  if (!names) return intl.formatMessage(lm.nobody)
  return item.stepName ? intl.formatMessage(lmv.where, { step: item.stepName, names }) : names
}

/**
 * The bell (2026-12-14: Watch is notifications only, a visible toggle): pressed while the reader gets the memo's
 * updates. Authors always follow, so their rows have none. A toggle, not an action menu: it sits in the row's
 * `RowActions` at the size of a row's ⋯ (owner feedback 2026-12-19).
 */
function WatchBell({ item, onChanged }: { item: MyMemoItem; onChanged: () => Promise<unknown> }) {
  const intl = useIntl()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (item.authored) return null
  const watching = item.watching
  const toggle = async () => {
    setBusy(true)
    try {
      const options = { path: { id: item.id }, throwOnError: true as const }
      if (watching) await unwatchMemo(options)
      else await watchMemo(options)
      toast.show(intl.formatMessage(watching ? lm.watchStopped : lm.watchStarted))
      await onChanged()
    } catch {
      toast.show(intl.formatMessage(lm.watchFailed), 'error')
    } finally {
      setBusy(false)
    }
  }
  const name = `${referenceOf(intl, item.reference)} · ${item.subject}`
  return (
    <WatchTip tip={intl.formatMessage(watching ? lm.watching : lm.watch)}>
      {(tipId) => (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={watching}
          aria-label={intl.formatMessage(lmv.watchName, { name })}
          aria-describedby={tipId}
          disabled={busy}
          onClick={() => void toggle()}
        >
          {watching ? <BellRing aria-hidden="true" className="text-primary" /> : <Bell aria-hidden="true" />}
        </Button>
      )}
    </WatchTip>
  )
}

/** Restore a discarded draft from its row; the lists are read again, so it leaves this one. */
function RestoreButton({ item }: { item: MyMemoItem }) {
  const intl = useIntl()
  const { restore, busy } = useRestoreMemo()
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      aria-label={intl.formatMessage(lmv.restoreNamed, { subject: item.subject })}
      onClick={() => void restore(item.id)}
    >
      {intl.formatMessage(lm.restore)}
    </Button>
  )
}

/** The memo lists' filters for [tab], each kept in the address. */
function useFilters(tab: ListTab, search: InboxSearch, show: (next: InboxSearch) => void): ListFilter[] {
  const intl = useIntl()
  const memoTypes = useQuery(listMemoTypesOptions()).data ?? []
  const set = (patch: Partial<InboxSearch>) => {
    show({ ...search, ...patch })
  }
  /** The one value chosen, of [allowed]. */
  const one = <T extends string>(allowed: readonly T[], values: readonly string[]): T | undefined =>
    allowed.find((a) => a === values[values.length - 1])
  const typeFilter: ListFilter = {
    id: 'type',
    label: intl.formatMessage(lm.colType),
    kind: 'many',
    options: memoTypes.map((t) => ({ value: t.id, label: t.name })),
    value: typesOf(search),
    onChange: (types) => {
      set({ type: typeParam(types) })
    },
    max: MAX_TYPES,
    className: 'w-72',
  }
  const partFilter: ListFilter = {
    id: 'part',
    label: intl.formatMessage(lm.filterPart),
    kind: 'one',
    options: PART_FILTERS.map((p) => ({ value: p, label: intl.formatMessage(PART_FILTER[p]) })),
    value: search.part ? [search.part] : [],
    onChange: (values) => {
      set({ part: one(PART_FILTERS, values) })
    },
  }
  switch (tab) {
    case 'drafts':
      return [
        {
          id: 'by',
          label: intl.formatMessage(lm.filterBy),
          kind: 'one',
          options: DRAFTS_BY.map((b) => ({ value: b, label: intl.formatMessage(b === 'me' ? lm.byMe : lm.byOthers) })),
          value: search.by ? [search.by] : [],
          onChange: (values) => {
            set({ by: one(DRAFTS_BY, values) })
          },
        },
        typeFilter,
      ]
    case 'progress': {
      const status = ongoingStatusOf(search)
      return [
        partFilter,
        {
          id: 'status',
          label: intl.formatMessage(lm.filterStatus),
          kind: 'one',
          options: ONGOING_STATUSES.map((s) => ({
            value: s,
            label: intl.formatMessage(statusLabels[s === 'review' ? 'IN_REVIEW' : 'RETURNED']),
          })),
          value: status ? [status] : [],
          onChange: (values) => {
            set({ status: one(ONGOING_STATUSES, values) })
          },
        },
        typeFilter,
        {
          id: 'updates',
          label: intl.formatMessage(lm.filterUpdates),
          kind: 'one',
          options: UPDATES_FILTERS.map((u) => ({
            value: u,
            label: intl.formatMessage(u === 'on' ? lm.updatesOn : lm.updatesOff),
          })),
          value: search.updates ? [search.updates] : [],
          onChange: (values) => {
            set({ updates: one(UPDATES_FILTERS, values) })
          },
        },
      ]
    }
    case 'done':
      return [
        partFilter,
        {
          id: 'outcome',
          label: intl.formatMessage(lm.filterOutcome),
          kind: 'many',
          options: OUTCOMES.map((o) => ({ value: o, label: intl.formatMessage(statusLabels[OUTCOME_STATUS[o]]) })),
          value: outcomesOf(search),
          onChange: (values) => {
            set({ outcome: listParam(OUTCOMES.filter((o) => values.includes(o))) })
          },
        },
        typeFilter,
        {
          id: 'ended',
          label: intl.formatMessage(lm.filterEnded),
          kind: 'one',
          options: ENDED_WITHIN.map((e) => ({ value: e, label: intl.formatMessage(ENDED[e]) })),
          value: search.ended ? [search.ended] : [],
          onChange: (values) => {
            set({ ended: one(ENDED_WITHIN, values) })
          },
        },
      ]
  }
}

/**
 * Drafts, Ongoing and Ended (2026-12-14, the Inbox boards): every memo the reader has a part in, whether or not they
 * watch it, from `POST /inbox/memos/query` (the words in the body, never in a URL), with search and filters in the
 * toolbar (`ListFilters`; the words in the fragment, the filters in the query string). Drafts: Memo, Started by, Type,
 * Last edited; its "Discarded drafts (n)" opens the same list of the discarded ones, each with Restore (update 29). Ongoing: Memo, Your part (and what waits for the reader, or what they last did), Where it is now, Latest
 * change and the bell. Ended: Memo, Your part, Outcome, Ended and the bell. Authors always follow: no bell on their rows.
 */
export function MemoListTab({ tab, search, hash, go }: TabProps & { tab: ListTab }) {
  const intl = useIntl()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const discarded = tab === 'drafts' && search.show === 'discarded'
  const view = discarded ? 'DISCARDED' : VIEW[tab]
  const discardedCount =
    useQuery({ ...memoCountOptions('DISCARDED'), enabled: tab === 'drafts' && !discarded }).data ?? 0
  const list = useShowMore(
    (limit) => ({ ...myMemosOptions(memoListBody(view, search, hash, limit)), placeholderData: keepPreviousData }),
    (page: MyMemoPage) => ({ items: page.items, next: page.nextCursor }),
  )
  const total = list.query.data?.pages[0]?.total ?? undefined
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: MY_MEMOS_KEY }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'getMemoWatch' }] }),
    ])

  const show = (next: InboxSearch) => {
    // The tab is this one's, whatever [next] says.
    go(inboxSearch(tab, next), { hash })
  }
  const filters = useFilters(tab, search, show)
  const words = wordsOf(hash)
  const active = words !== undefined || filters.some((f) => f.value.length > 0)
  const plain = inboxSearch(tab, discarded ? { show: 'discarded' } : {})
  const clear = () => {
    go(plain, { hash: '' })
  }

  const memo: DataTableColumn<MyMemoItem> = {
    id: 'memo',
    grow: true,
    phone: 'title',
    header: intl.formatMessage(lm.colMemo),
    cell: ({ row }) => {
      const item = row.original
      const reference = referenceOf(intl, item.reference)
      return (
        <SubjectCell
          memoId={item.id}
          subject={item.subject}
          unread={item.unread}
          detail={item.round > 1 ? intl.formatMessage(mmv.referenceRound, { reference, round: item.round }) : reference}
        />
      )
    },
  }
  const part: DataTableColumn<MyMemoItem> = {
    id: 'part',
    phone: 'meta',
    header: intl.formatMessage(lm.colPart),
    cell: ({ row }) => {
      const item = row.original
      const detail = partDetail(intl, item)
      const words = intl.formatMessage(PART[item.part])
      if (phone) return detail ? `${words} · ${detail}` : words
      return (
        <div className="flex min-w-0 flex-col">
          <span className="whitespace-nowrap">{words}</span>
          {detail ? (
            <span className={item.waiting ? 'text-xs font-medium text-primary' : 'text-xs text-muted-foreground'}>
              {detail}
            </span>
          ) : null}
        </div>
      )
    },
  }
  const status: DataTableColumn<MyMemoItem> = {
    id: 'status',
    phone: 'badge',
    header: intl.formatMessage(tab === 'done' ? lm.colOutcome : lm.colWhere),
    cell: ({ row }) => {
      const item = row.original
      const badge = (
        <Badge tone={statusTone[item.status]} icon={statusIcon[item.status]}>
          {intl.formatMessage(statusLabels[item.status])}
        </Badge>
      )
      if (tab === 'done' || phone) return badge
      return (
        <div className="flex min-w-0 flex-col items-start gap-1">
          {badge}
          <span className="max-w-64 truncate text-xs text-muted-foreground">{whereNow(intl, item)}</span>
        </div>
      )
    },
  }
  const when = (at: (item: MyMemoItem) => string | null | undefined, header: string): DataTableColumn<MyMemoItem> => ({
    id: 'when',
    phone: 'meta',
    header,
    cell: ({ row }) => {
      const value = at(row.original)
      if (!value) return null
      return (
        <time dateTime={value} className="whitespace-nowrap tabular-nums">
          {phone ? relativeWhen(intl, value) : shortWhen(intl, value)}
        </time>
      )
    },
  })
  const bell: DataTableColumn<MyMemoItem> = {
    id: 'bell',
    phone: 'actions',
    enableSorting: false,
    header: () => <span className="sr-only">{intl.formatMessage(lm.colUpdates)}</span>,
    cell: ({ row }) => (
      <RowActions>
        <WatchBell item={row.original} onChanged={refresh} />
      </RowActions>
    ),
  }
  const restoring: DataTableColumn<MyMemoItem> = {
    id: 'restore',
    phone: 'actions',
    enableSorting: false,
    header: () => <span className="sr-only">{intl.formatMessage(lm.colRestore)}</span>,
    // Only its author restores a draft; a co-author sees it here and asks them.
    cell: ({ row }) =>
      row.original.part === 'INITIATOR' ? (
        <RowActions>
          <RestoreButton item={row.original} />
        </RowActions>
      ) : null,
  }
  const columns: DataTableColumn<MyMemoItem>[] =
    tab === 'drafts'
      ? [
          memo,
          {
            id: 'startedBy',
            phone: 'meta',
            header: intl.formatMessage(lm.colStartedBy),
            cell: ({ row }) =>
              row.original.part === 'INITIATOR'
                ? intl.formatMessage(lm.you)
                : (row.original.initiator?.name ?? intl.formatMessage(lm.you)),
          },
          {
            id: 'type',
            phone: 'meta',
            header: intl.formatMessage(lm.colType),
            cell: ({ row }) => <span className="truncate">{row.original.type.name}</span>,
          },
          ...(discarded
            ? [when((item) => item.endedAt ?? item.updatedAt, intl.formatMessage(lm.colDiscarded)), restoring]
            : [when((item) => item.updatedAt, intl.formatMessage(lm.colEdited))]),
        ]
      : tab === 'progress'
        ? [memo, part, status, when((item) => item.updatedAt, intl.formatMessage(lm.colUpdated)), bell]
        : [memo, part, status, when((item) => item.endedAt ?? item.updatedAt, intl.formatMessage(lm.colEnded)), bell]

  const region = { drafts: lm.draftsRegion, progress: lm.ongoingRegion, done: lm.endedRegion }[tab]
  const empty = discarded
    ? ([lm.emptyDiscarded, lm.emptyDiscardedText] as const)
    : {
        drafts: [lm.emptyDrafts, lm.emptyDraftsText] as const,
        progress: [lm.emptyOngoing, lm.emptyOngoingText] as const,
        done: [lm.emptyEnded, lm.emptyEndedText] as const,
      }[tab]
  const caption = { drafts: fm.tabDrafts, progress: fm.tabProgress, done: fm.tabDone }[tab]

  return (
    <div className="flex flex-col gap-3">
      {discarded ? (
        <div className="flex flex-col">
          <BackLink to="/inbox" search={{ tab: 'drafts' }}>
            {intl.formatMessage(lm.backToDrafts)}
          </BackLink>
          <h2 className="text-base font-semibold">{intl.formatMessage(lm.discarded)}</h2>
          <p className="text-sm text-muted-foreground">{intl.formatMessage(lm.discardedLead)}</p>
        </div>
      ) : discardedCount > 0 ? (
        <Link
          to="/inbox"
          search={inboxSearch('drafts', { show: 'discarded' })}
          className="inline-flex min-h-6 items-center gap-1.5 self-end rounded-sm text-sm text-muted-foreground hover:text-foreground hover:underline touch:min-h-11"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          {intl.formatMessage(lmv.discardedLink, { count: discardedCount })}
        </Link>
      ) : null}
      <ListFilters
        label={intl.formatMessage(discarded ? lm.discardedRegion : region)}
        words={words ?? ''}
        wordsLabel={intl.formatMessage(lm.words)}
        placeholder={intl.formatMessage(lm.wordsPlaceholder)}
        onWords={(q) => {
          go(search, { hash: wordsHash(q), replace: true })
        }}
        filters={filters}
        showLabel={
          total === undefined ? intl.formatMessage(lm.showAll) : intl.formatMessage(lmv.show, { count: total })
        }
        onClear={() => {
          go(plain, { hash })
        }}
      />
      <InboxList<MyMemoItem>
        caption={intl.formatMessage(discarded ? lm.discarded : caption)}
        list={list.table}
        columns={columns}
        getRowId={(item) => item.id}
        rowName={(item) => `${referenceOf(intl, item.reference)} · ${item.subject}`}
        noun={intl.formatMessage(tab === 'drafts' ? lm.draftsNoun : lm.noun)}
        total={total}
        empty={
          <EmptyState
            title={intl.formatMessage(empty[0])}
            description={intl.formatMessage(empty[1])}
            action={
              tab === 'drafts' && !discarded ? (
                <Button variant="outline" render={<Link to="/memos/new" />}>
                  <FilePlus2 aria-hidden="true" />
                  {intl.formatMessage(memoTitles.newMemo)}
                </Button>
              ) : undefined
            }
          />
        }
        filters={{
          active,
          title: intl.formatMessage(lm.noMatch),
          description: intl.formatMessage(lm.noMatchText),
          onClear: clear,
        }}
      />
    </div>
  )
}

/** The Drafts tab. */
export function DraftsTab(props: TabProps) {
  return <MemoListTab tab="drafts" {...props} />
}

/** The Ongoing tab. */
export function OngoingTab(props: TabProps) {
  return <MemoListTab tab="progress" {...props} />
}

/** The Ended tab. */
export function EndedTab(props: TabProps) {
  return <MemoListTab tab="done" {...props} />
}
