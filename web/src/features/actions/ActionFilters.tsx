import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listMyForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionSummary, MyForumResponse } from '@/api/generated/types.gen'
import { ListFilters, type FilterChoice } from '@/features/inbox/ListFilters'
import { useTerms } from '@/features/terms/terms'
import { am } from './messages'
import { ACTION_RAG_FILTERS, type ActionRagFilter, type MyActionsFilter } from './my-actions'

const RAG_LABEL = {
  OVERDUE: am.ragOVERDUE,
  DUE_SOON: am.ragDUE_SOON,
  AT_RISK: am.ragAT_RISK,
  ON_TRACK: am.ragON_TRACK,
  TO_VERIFY: am.ragTO_VERIFY,
} as const satisfies Record<ActionRagFilter, unknown>

/**
 * The committees the Committee filter offers: the person's own (`GET /me/forums`, which the shell has asked already)
 * and those of every action listed while the tab is open, so a committee the person sits on none of, but holds an
 * action of, is there too. By name.
 */
function useCommittees(rows: readonly ActionSummary[], forums: readonly MyForumResponse[] | undefined): FilterChoice[] {
  const intl = useIntl()
  const [seen, setSeen] = useState<ReadonlyMap<string, string>>(() => new Map())
  const fresh = rows.filter((r) => seen.get(r.forumId) !== r.committee)
  if (fresh.length > 0) {
    const next = new Map(seen)
    for (const r of fresh) next.set(r.forumId, r.committee)
    setSeen(next)
  }
  const names = new Map<string, string>()
  for (const f of forums ?? []) names.set(f.forumId, f.name)
  for (const [id, name] of seen) names.set(id, name)
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, intl.locale))
}

/**
 * My actions' toolbar in the Inbox (2026-12-14: every Inbox tab has search and filters): the words (an action's
 * reference from its start, or its title), Committee (one) and Status (any of the words an action shows). The words and
 * filters narrow the list and its counts; the order stays due first.
 */
export function ActionFilters({
  filter,
  onFilter,
  rows,
  count,
}: {
  filter: MyActionsFilter
  onFilter: (filter: MyActionsFilter) => void
  /** The actions listed, whose committees the Committee filter offers. */
  rows: readonly ActionSummary[]
  /** The server's count of the list shown, as filtered: the phone sheet's "Show 4 actions". */
  count: number
}) {
  const intl = useIntl()
  const terms = useTerms()
  const forums = useQuery({ ...listMyForumsOptions(), staleTime: 5 * 60_000 }).data
  const committees = useCommittees(rows, forums)
  return (
    <ListFilters
      label={intl.formatMessage(am.filtersLabel)}
      wordsLabel={intl.formatMessage(am.wordsLabel)}
      placeholder={intl.formatMessage(am.wordsPlaceholder)}
      words={filter.q ?? ''}
      onWords={(q) => {
        onFilter({ ...filter, q: q === '' ? undefined : q })
      }}
      filters={[
        {
          id: 'committee',
          label: intl.formatMessage(am.filterCommittee, terms),
          kind: 'one',
          options: committees,
          value: filter.forumId ? [filter.forumId] : [],
          onChange: (values) => {
            onFilter({ ...filter, forumId: values[0] })
          },
          none: intl.formatMessage(am.filterCommitteeNone, terms),
          className: 'w-72',
        },
        {
          id: 'status',
          label: intl.formatMessage(am.filterStatus),
          kind: 'many',
          options: ACTION_RAG_FILTERS.map((rag) => ({ value: rag, label: intl.formatMessage(RAG_LABEL[rag]) })),
          value: filter.rags,
          onChange: (values) => {
            onFilter({ ...filter, rags: ACTION_RAG_FILTERS.filter((rag) => values.includes(rag)) })
          },
        },
      ]}
      showLabel={intl.formatMessage(am.showActions, { count })}
      onClear={() => {
        onFilter({ ...filter, forumId: undefined, rags: [] })
      }}
    />
  )
}
