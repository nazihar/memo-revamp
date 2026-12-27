import { keepPreviousData } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useIntl, type IntlShape } from 'react-intl'
import type { ActionSummary, MyActionsResponse } from '@/api/generated/types.gen'
import type { DataTableColumn } from '@/components/page/DataTable'
import { SortButton } from '@/components/page/SortButton'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { RAG_LABEL, useCommittees } from '@/features/actions/ActionFilters'
import { am } from '@/features/actions/messages'
import {
  ACTION_RAG_FILTERS,
  myActionsBody,
  myActionsOptions,
  type ActionPart,
  type ActionRagFilter,
  type ActionSort,
  type MyActionsFilter,
} from '@/features/actions/my-actions'
import { om } from '@/features/actions/open/messages'
import { whereFrom } from '@/features/actions/open/where-from'
import { RagBadge } from '@/features/actions/RagBadge'
import { ownerWords, referenceWords } from '@/features/actions/words'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { DataTable } from '@/components/page/DataTable'
import { ListFilters } from '@/components/page/ListFilters'
import { PageHeader } from '@/components/page/PageHeader'
import { shortWhen } from '@/features/inbox/when'
import { wordsHash, wordsOf } from '@/lib/list-words'
import {
  ACTION_LISTS,
  actionListParam,
  actionListsOf,
  parseActionsSearch,
  ragsOf,
  type ActionList,
  type ActionsSearch,
  type RagFilter,
} from './actions-params'

/** The Status filter's words: in the address (`rag=overdue,due_soon`) and in `POST /me/actions/query`. */
const RAG = {
  overdue: 'OVERDUE',
  due_soon: 'DUE_SOON',
  at_risk: 'AT_RISK',
  on_track: 'ON_TRACK',
  to_verify: 'TO_VERIFY',
} as const satisfies Record<RagFilter, ActionRagFilter>

/** Your part: in the address (`list=mine,verify`) and the server's parts. */
const PART = { mine: 'MINE', verify: 'TO_VERIFY', involved: 'CONTRIBUTING' } as const satisfies Record<
  ActionList,
  ActionPart
>
const EVERY_PART: readonly ActionPart[] = ['MINE', 'TO_VERIFY', 'CONTRIBUTING']

/** Where from, for the actions without a committee: in the address (`forum=memo`) and the server's word. */
const ORIGIN = { meeting: 'MEETING', memo: 'MEMO' } as const

function fromOf(forum: string | undefined): Pick<MyActionsFilter, 'forumId' | 'origin'> {
  if (forum === 'meeting' || forum === 'memo') return { origin: ORIGIN[forum] }
  return forum ? { forumId: forum } : {}
}

/** What the address narrows the list by: where from and the words shown from the query string, the words from the fragment. */
function filterOf(search: ActionsSearch, hash: string): MyActionsFilter {
  const q = wordsOf(hash)
  return {
    ...fromOf(search.forum),
    rags: ragsOf(search).map((r) => RAG[r]),
    ...(q ? { q } : {}),
  }
}

const shortDay = (intl: IntlShape, date: string) =>
  intl.formatDate(`${date}T12:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Whole days from [date] (a day, "2026-11-12") to today, in the reader's calendar. */
function daysSince(date: string, now: Date = new Date()): number {
  const [y, m, d] = date.split('-').map(Number)
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((today - Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)) / 86_400_000)
}

/** The Due column's second line: how late an overdue action is, or how its date moved (design §1.7, principle 4). */
function dueLine(intl: IntlShape, a: ActionSummary): string | undefined {
  if (a.rag.word === 'OVERDUE' && a.dueDate) {
    const days = daysSince(a.dueDate)
    if (days > 0) return intl.formatMessage(am.daysOverdue, { count: days })
  }
  if (a.dueRevisions > 0 && a.originalDueDate && a.originalDueDate !== a.dueDate) {
    return intl.formatMessage(am.revisedWas, { count: a.dueRevisions, original: shortDay(intl, a.originalDueDate) })
  }
  return undefined
}

/**
 * Actions, `/actions` (feature updates, item 31; the Inbox's Committee actions tab until then). One table of what committees gave the reader,
 * ask them to verify or name them on, from `POST /me/actions/query` (the words in the body, never in a URL), with the
 * toolbar above it: the words (in the fragment), Your part (`list`; given to you and to verify when absent, `all` for
 * none), Where from (`forum`: a committee, `meeting` or `memo`), Status (`rag`) and the order (`sort=changed`; due first when absent). Columns: Action
 * (its title and reference), Your part (with who owns it), Where from (the committee, the meeting or the memo), Status, Due (red when
 * overdue, with how late or how the date moved) and Latest update; on phones a card each. The row opens the action.
 */
export function ActionsPage({ search, hash }: { search: ActionsSearch; hash: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const go = (next: ActionsSearch, options: { hash: string; replace?: boolean }) =>
    void navigate({ to: '/actions', search: next, ...options })
  const terms = useTerms()
  const phone = usePhone()
  const filter = filterOf(search, hash)
  const lists = actionListsOf(search)
  const parts = lists.length > 0 ? lists.map((l) => PART[l]) : EVERY_PART
  const sort: ActionSort = search.sort === 'changed' ? 'CHANGED' : 'DUE'
  const actions = useShowMore(
    (limit) => ({
      ...myActionsOptions(myActionsBody(parts, filter, limit, sort)),
      placeholderData: keepPreviousData,
    }),
    (page: MyActionsResponse) => ({ items: page.items, next: page.nextCursor }),
  )
  const pages = actions.query.data?.pages ?? []
  const partOf = (a: ActionSummary): ActionPart => pages.find((p) => a.id in p.parts)?.parts[a.id] ?? parts[0] ?? 'MINE'
  const total = pages[0]?.total
  /** Who marked [a] as done, and when, if it waits to be verified. */
  const markOf = (a: ActionSummary) => pages.find((p) => a.id in p.markedDone)?.markedDone[a.id]
  const committees = useCommittees(actions.rows)

  const show = (patch: { [K in keyof ActionsSearch]?: ActionsSearch[K] | undefined }) => {
    go(parseActionsSearch({ ...search, ...patch }), { hash })
  }
  const words = wordsOf(hash)
  // Your part is a filter, on by default: an empty list with it on says "Nothing matches" and offers every part,
  // unless the reader has no action in any part.
  const counts = pages[0]?.counts
  const any = counts ? counts.mine + counts.toVerify + counts.contributing > 0 : false
  const active =
    words !== undefined || search.forum !== undefined || filter.rags.length > 0 || (lists.length > 0 && any)
  /** Every filter off (Your part: every part), keeping the order. */
  const off = parseActionsSearch({ list: actionListParam([]), sort: search.sort })
  const clear = () => {
    go(off, { hash: '' })
  }

  const columns: DataTableColumn<ActionSummary>[] = [
    {
      id: 'action',
      grow: true,
      phone: 'title',
      header: intl.formatMessage(am.colAction),
      cell: ({ row }) => {
        const a = row.original
        const link = (
          <Link
            to="/actions/$actionId"
            params={{ actionId: a.id }}
            className={cn(
              !phone && 'truncate',
              'font-medium underline-offset-4 hover:underline focus-visible:underline',
            )}
          >
            {a.title}
          </Link>
        )
        if (phone) return link
        return (
          <div className="flex min-w-0 flex-col gap-0.5">
            {link}
            <span className="truncate text-xs text-muted-foreground">
              <span className="font-mono">{referenceWords(intl, a.reference)}</span>
            </span>
          </div>
        )
      },
    },
    ...(phone
      ? [
          {
            id: 'reference',
            phone: 'meta',
            header: intl.formatMessage(am.colAction),
            cell: ({ row }) => <span className="font-mono">{referenceWords(intl, row.original.reference)}</span>,
          } satisfies DataTableColumn<ActionSummary>,
        ]
      : []),
    {
      id: 'part',
      phone: { line: 1 },
      header: intl.formatMessage(am.colPart),
      cell: ({ row }) => {
        const a = row.original
        const part = intl.formatMessage(am[`part${partOf(a)}`])
        if (phone) return <span className="text-foreground">{part}</span>
        // The verifier reads who marked it done and when; the others, who owns it.
        const owner = ownerWords(intl, a.owner)
        const mark = partOf(a) === 'TO_VERIFY' ? markOf(a) : undefined
        const line = mark
          ? intl.formatMessage(am.markedDoneBy, {
              name: mark.by.name,
              date: intl.formatDate(mark.at, { day: 'numeric', month: 'short' }),
            })
          : partOf(a) === 'MINE'
            ? intl.formatMessage(am.youOwnIt)
            : owner
              ? intl.formatMessage(am.ownsIt, { name: owner })
              : undefined
        return (
          <div className="flex min-w-0 flex-col">
            <span className="whitespace-nowrap">{part}</span>
            {line ? <span className="truncate text-xs text-muted-foreground">{line}</span> : null}
          </div>
        )
      },
    },
    {
      id: 'from',
      phone: { line: 1 },
      header: intl.formatMessage(om.whereFrom),
      cell: ({ row }) => {
        const from = whereFrom(intl, row.original)
        if (phone) return from.name
        return (
          <div className="flex max-w-72 min-w-0 flex-col">
            <span className="truncate">{from.name}</span>
            {from.detail ? <span className="truncate text-xs text-muted-foreground">{from.detail}</span> : null}
          </div>
        )
      },
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(am.colStatus),
      cell: ({ row }) => <RagBadge rag={row.original.rag} className="whitespace-nowrap" />,
    },
    {
      id: 'due',
      phone: { line: 2 },
      header: intl.formatMessage(am.colDue),
      cell: ({ row }) => {
        const a = row.original
        if (!a.dueDate)
          return phone ? null : <span className="text-muted-foreground">{intl.formatMessage(am.noDue)}</span>
        const date = shortDay(intl, a.dueDate)
        const late = a.rag.colour === 'RED'
        const line = dueLine(intl, a)
        if (phone) {
          // How late, or how the date moved, follows on the same line (the next column).
          return (
            <span className={cn(late ? 'font-medium text-status-danger-fg' : 'text-foreground')}>
              {intl.formatMessage(am.phoneDue, { date })}
            </span>
          )
        }
        return (
          <div className="flex flex-col">
            <span className={cn('whitespace-nowrap tabular-nums', late && 'font-medium text-status-danger-fg')}>
              {date}
            </span>
            {line ? <span className="text-xs whitespace-nowrap text-muted-foreground">{line}</span> : null}
          </div>
        )
      },
    },
    ...(phone
      ? [
          {
            id: 'dueLine',
            phone: { line: 2 },
            header: intl.formatMessage(am.colDue),
            cell: ({ row }) => dueLine(intl, row.original) ?? null,
          } satisfies DataTableColumn<ActionSummary>,
        ]
      : [
          {
            id: 'updated',
            header: intl.formatMessage(am.colUpdated),
            cell: ({ row }) => {
              const at = row.original.lastUpdateAt
              return at ? (
                <time dateTime={at} className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {shortWhen(intl, at)}
                </time>
              ) : null
            },
          } satisfies DataTableColumn<ActionSummary>,
        ]),
  ]

  return (
    <section aria-labelledby="actions-title" className="flex flex-col gap-3">
      <PageHeader
        className="mb-1"
        title={<span id="actions-title">{intl.formatMessage(am.listTitle)}</span>}
        description={intl.formatMessage(am.listLead, terms)}
      />
      <ListFilters
        label={intl.formatMessage(am.filtersLabel)}
        words={words ?? ''}
        wordsLabel={intl.formatMessage(am.wordsLabel)}
        placeholder={intl.formatMessage(am.wordsPlaceholder, terms)}
        onWords={(q) => {
          // New words replace the history entry (each pause would add one); a filter is a step that Back undoes.
          go(search, { hash: wordsHash(q), replace: true })
        }}
        filters={[
          {
            id: 'part',
            label: intl.formatMessage(am.filterPart),
            kind: 'many',
            options: ACTION_LISTS.map((l) => ({ value: l, label: intl.formatMessage(am[`part${PART[l]}`]) })),
            value: lists,
            onChange: (values) => {
              show({ list: actionListParam(values) })
            },
          },
          {
            id: 'from',
            label: intl.formatMessage(om.whereFrom),
            kind: 'one',
            options: [
              { value: 'meeting', label: intl.formatMessage(om.anyMeeting, terms) },
              { value: 'memo', label: intl.formatMessage(om.anyMemo) },
              ...committees,
            ],
            value: search.forum ? [search.forum] : [],
            onChange: (values) => {
              show({ forum: values[values.length - 1] })
            },
            className: 'w-72',
          },
          {
            id: 'status',
            label: intl.formatMessage(am.filterStatus),
            kind: 'many',
            options: ACTION_RAG_FILTERS.map((rag) => ({ value: rag, label: intl.formatMessage(RAG_LABEL[rag]) })),
            value: filter.rags,
            onChange: (values) => {
              const picked = (Object.keys(RAG) as RagFilter[]).filter((r) => values.includes(RAG[r]))
              show({ rag: picked.join(',') })
            },
          },
        ]}
        sort={
          <SortButton<ActionSort>
            value={sort}
            onValueChange={(next) => {
              show({ sort: next === 'CHANGED' ? 'changed' : undefined })
            }}
            options={[
              { value: 'DUE', label: intl.formatMessage(am.sortDue) },
              { value: 'CHANGED', label: intl.formatMessage(am.sortChanged) },
            ]}
          />
        }
        showLabel={intl.formatMessage(am.showActions, { count: total ?? 0 })}
        onClear={() => {
          go(off, { hash })
        }}
      />
      <DataTable
        caption={intl.formatMessage(am.listTitle)}
        columns={columns}
        getRowId={(a) => a.id}
        note={intl.formatMessage(am.foot)}
        {...actions.table}
        empty={
          active ? (
            <EmptyState
              title={intl.formatMessage(am.noMatch)}
              description={intl.formatMessage(am.noMatchText)}
              onClearFilters={clear}
            />
          ) : (
            <EmptyState
              title={intl.formatMessage(am.emptyTitle)}
              description={intl.formatMessage(am.emptyText, terms)}
            />
          )
        }
      />
    </section>
  )
}
