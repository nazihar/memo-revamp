import { Link } from '@tanstack/react-router'
import { ListChecks } from 'lucide-react'
import { useIntl } from 'react-intl'
import { getMyActionsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionSummary } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { am } from './messages'
import { useMyActionCounts } from './my-actions'
import { RagBadge, RagKey } from './RagBadge'
import { dueWords, referenceWords } from './words'

/** The lists of "My actions" (flow AK, design §1.14 T5): to do, to verify and those I am involved in. */
export type MyActionsList = 'mine' | 'verify' | 'involved'

const TAB = { mine: 'MINE', verify: 'TO_VERIFY', involved: 'CONTRIBUTING' } as const
const LISTS: readonly MyActionsList[] = ['mine', 'verify', 'involved']
const LABEL = { mine: am.listMine, verify: am.listVerify, involved: am.listInvolved }
const EMPTY = { mine: am.emptyMine, verify: am.emptyVerify, involved: am.emptyInvolved }

/**
 * "My actions" in the inbox (flow AK; redesign E04 T9, design §4.6):
 * - the lists To do, To verify and I'm involved as pills (`aria-pressed`, "Which actions"), each with its count from
 *   the same rule as its rows; on phones they scroll sideways;
 * - the rows on `DataTable`, by due date (the overdue first, as they are due earliest): the colour in words with its
 *   icon, "{ref} {title}" opening the action, "{committee} · {due}" with where the date started, and Open; on phones a
 *   card each;
 * - Show more adds 50 (25 on phones) by `getMyActions`' cursor;
 * - the key below; an empty list says what would appear.
 * The reads and the action page are unchanged.
 */
export function MyActions({ list = 'mine', onList }: { list?: MyActionsList; onList: (list: MyActionsList) => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const actions = useShowMore(
    (limit) => getMyActionsInfiniteOptions({ query: { tab: TAB[list], limit } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const pages = actions.query.data?.pages ?? []
  // Until the list's first batch comes, the counts the Inbox already asked for its tab (the same query: no new request).
  const tabCounts = useMyActionCounts().counts
  const counts = pages[0]?.counts ?? tabCounts
  // The key states the number when every committee listed counts "due soon" alike; else it says it in words only.
  const ambers = new Set(pages.flatMap((p) => p.keys.map((k) => k.amberWorkingDays)))
  const amberWorkingDays = ambers.size === 1 ? [...ambers][0] : undefined
  const count = (l: MyActionsList) =>
    counts ? (l === 'mine' ? counts.mine : l === 'verify' ? counts.toVerify : counts.contributing) : 0
  const line = (a: ActionSummary) => intl.formatMessage(am.rowLine, { committee: a.committee, due: dueWords(intl, a) })

  const columns: DataTableColumn<ActionSummary>[] = [
    {
      id: 'colour',
      phone: 'badge',
      header: intl.formatMessage(am.colStatus),
      cell: ({ row }) => <RagBadge rag={row.original.rag} />,
    },
    {
      id: 'action',
      phone: 'title',
      header: intl.formatMessage(am.colAction),
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            to="/actions/$actionId"
            params={{ actionId: row.original.id }}
            className="font-medium hover:underline focus-visible:underline"
          >
            {intl.formatMessage(am.rowTitle, {
              reference: (
                <span className="font-mono text-xs tabular-nums">{referenceWords(intl, row.original.reference)}</span>
              ),
              title: row.original.title,
            })}
          </Link>
          {phone ? null : <span className="text-sm text-muted-foreground">{line(row.original)}</span>}
        </div>
      ),
    },
    // On phones the committee and the date are the card's second line, and the whole card opens the action.
    phone
      ? { id: 'line', phone: 'meta', header: intl.formatMessage(am.colAction), cell: ({ row }) => line(row.original) }
      : {
          id: 'open',
          header: () => <span className="sr-only">{intl.formatMessage(am.open)}</span>,
          // The row opens through its link; "Open" says so to the eye only, as on the board.
          cell: () => (
            <span aria-hidden="true" className="text-sm font-medium whitespace-nowrap underline underline-offset-4">
              {intl.formatMessage(am.open)}
            </span>
          ),
        },
  ]

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label={intl.formatMessage(am.listsLabel)}
        className="no-scrollbar flex max-w-full gap-2 max-sm:overflow-x-auto sm:flex-wrap"
      >
        {LISTS.map((l) => (
          <Button
            key={l}
            type="button"
            variant={l === list ? 'default' : 'outline'}
            aria-pressed={l === list}
            onClick={() => {
              onList(l)
            }}
          >
            {intl.formatMessage(LABEL[l], { count: count(l) })}
          </Button>
        ))}
      </div>
      <DataTable
        caption={intl.formatMessage(am.tabActions)}
        columns={columns}
        getRowId={(a) => a.id}
        {...actions.table}
        empty={<EmptyState icon={ListChecks} title={intl.formatMessage(EMPTY[list], terms)} />}
      />
      <RagKey amberWorkingDays={amberWorkingDays} />
    </div>
  )
}
