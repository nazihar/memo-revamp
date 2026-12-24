import { useIntl } from 'react-intl'
import type { MemoTypeOption, Named } from '@/api/generated/types.gen'
import { SortButton } from '@/components/page/SortButton'
import { ASK_FILTERS, DUE_FILTERS, MAX_TYPES, type AskFilter, type DueFilter, type TaskSort } from './inbox-params'
import { ListFilters } from '@/components/page/ListFilters'
import { km, kmv } from './my-tasks-messages'
import type { TaskQueue } from './queue'

/** What a filter change sets; the words change on their own (`onWords`). */
export interface TaskFilterChange {
  types?: string[]
  due?: DueFilter | undefined
  sort?: TaskSort
  /** "Asks you to", Change and resubmit included (the memos sent back, above the tasks). */
  asks?: AskFilter[]
  from?: string | undefined
}

export interface TaskFiltersProps {
  /** The view shown: its sort, memo types, Due, From and words. */
  queue: TaskQueue
  /** "Asks you to" as the address has it, Change and resubmit included. */
  asks: readonly AskFilter[]
  /** The organisation's published memo types; none while they load. */
  memoTypes: readonly MemoTypeOption[]
  /** The people who handed the person tasks, for From. */
  senders: readonly Named[]
  /** The server's count of the tasks the filters find, for "Show {n} tasks". */
  total: number | undefined
  onChange: (change: TaskFilterChange) => void
  /** The words, after they rest for 300 ms (empty: none). */
  onWords: (q: string) => void
}

const DUE_LABEL = {
  overdue: km.dueOverdue,
  soon: km.dueSoon,
  later: km.dueLater,
  none: km.dueNone,
} as const

const ASK_LABEL = {
  approve: km.actionAPPROVE,
  recommend: km.actionRECOMMEND,
  opinion: km.actionGIVE_OPINION,
  answer: km.actionANSWER,
  resubmit: km.askResubmit,
} as const

/**
 * Waiting for you's toolbar (2026-12-14; Rules: filters above the list): the words (their own row on phones), then
 * Asks you to, Memo type, Due and From, and the sort. On phones the filters are in the Filters sheet.
 */
export function TaskFilters({ queue, asks, memoTypes, senders, total, onChange, onWords }: TaskFiltersProps) {
  const intl = useIntl()
  const last = (values: readonly string[]) => values[values.length - 1]
  return (
    <ListFilters
      label={intl.formatMessage(km.region)}
      words={queue.q ?? ''}
      wordsLabel={intl.formatMessage(km.words)}
      placeholder={intl.formatMessage(km.wordsPlaceholder)}
      onWords={onWords}
      filters={[
        {
          id: 'asks',
          label: intl.formatMessage(km.filterAsks),
          kind: 'many',
          options: ASK_FILTERS.map((a) => ({ value: a, label: intl.formatMessage(ASK_LABEL[a]) })),
          value: asks,
          onChange: (values) => {
            onChange({ asks: ASK_FILTERS.filter((a) => values.includes(a)) })
          },
        },
        {
          id: 'type',
          label: intl.formatMessage(km.filterType),
          kind: 'many',
          options: memoTypes.map((t) => ({ value: t.id, label: t.name })),
          value: queue.types,
          onChange: (types) => {
            onChange({ types })
          },
          none: intl.formatMessage(km.noTypes),
          max: MAX_TYPES,
          className: 'w-72',
        },
        {
          id: 'due',
          label: intl.formatMessage(km.filterDue),
          kind: 'one',
          options: DUE_FILTERS.map((d) => ({ value: d, label: intl.formatMessage(DUE_LABEL[d]) })),
          value: queue.due ? [queue.due] : [],
          onChange: (values) => {
            onChange({ due: DUE_FILTERS.find((d) => d === last(values)) })
          },
        },
        {
          id: 'from',
          label: intl.formatMessage(km.filterFrom),
          kind: 'one',
          options: senders.map((p) => ({ value: p.id, label: p.name })),
          value: queue.from ? [queue.from] : [],
          onChange: (values) => {
            onChange({ from: last(values) })
          },
          none: intl.formatMessage(km.noSenders),
        },
      ]}
      sort={
        <SortButton<TaskSort>
          value={queue.sort}
          onValueChange={(next) => {
            onChange({ sort: next })
          }}
          options={[
            { value: 'due', label: intl.formatMessage(km.sortDue) },
            { value: 'newest', label: intl.formatMessage(km.sortNewest) },
            { value: 'oldest', label: intl.formatMessage(km.sortOldest) },
          ]}
        />
      }
      showLabel={
        total === undefined ? intl.formatMessage(km.showTasks) : intl.formatMessage(kmv.show, { count: total })
      }
      onClear={() => {
        onChange({ types: [], due: undefined, asks: [], from: undefined })
      }}
    />
  )
}
