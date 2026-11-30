import type { RowSelectionState } from '@tanstack/react-table'
import { Check, Eye, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { defineMessages, useIntl, type MessageDescriptor } from 'react-intl'
import { BulkBar, BulkBarAction } from '@/components/page/BulkBar'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { FilterButton } from '@/components/page/FilterButton'
import { SortButton } from '@/components/page/SortButton'
import { EmptyState } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioField } from '@/components/ui/radio-field'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'

const m = defineMessages({
  title: { id: 'patterns.lists', defaultMessage: 'Lists' },
  lead: {
    id: 'patterns.lists.lead',
    defaultMessage:
      'Filters are dashed buttons that show their value; the sort names its order. Rows selected show the dark bulk bar; on phones, Select shows the checkboxes.',
  },
  caption: { id: 'patterns.lists.caption', defaultMessage: 'Tasks' },
  noun: { id: 'patterns.lists.noun', defaultMessage: 'tasks' },
  colMemo: { id: 'patterns.lists.col.memo', defaultMessage: 'Memo' },
  colType: { id: 'patterns.lists.col.type', defaultMessage: 'Type' },
  colDue: { id: 'patterns.lists.col.due', defaultMessage: 'Due' },
  colActions: { id: 'patterns.lists.col.actions', defaultMessage: 'Actions' },
  memoType: { id: 'patterns.lists.memoType', defaultMessage: 'Memo type' },
  due: { id: 'patterns.lists.due', defaultMessage: 'Due' },
  overdue: { id: 'patterns.lists.due.overdue', defaultMessage: 'Overdue' },
  soon: { id: 'patterns.lists.due.soon', defaultMessage: 'Due soon' },
  later: { id: 'patterns.lists.due.later', defaultMessage: 'Later' },
  none: { id: 'patterns.lists.due.none', defaultMessage: 'No due date' },
  sortDue: { id: 'patterns.lists.sort.due', defaultMessage: 'Due first' },
  sortNewest: { id: 'patterns.lists.sort.newest', defaultMessage: 'Newest first' },
  sortOldest: { id: 'patterns.lists.sort.oldest', defaultMessage: 'Oldest first' },
  claim: { id: 'patterns.lists.claim', defaultMessage: 'Claim' },
  release: { id: 'patterns.lists.release', defaultMessage: 'Release' },
  watch: { id: 'patterns.lists.watch', defaultMessage: 'Watch' },
  note: { id: 'patterns.lists.note', defaultMessage: 'Due first · closed memos are muted' },
  noMatch: { id: 'patterns.lists.noMatch', defaultMessage: 'No task matches.' },
  noMatchHint: { id: 'patterns.lists.noMatch.hint', defaultMessage: 'Change the memo type or due to see more.' },
})

const pm = defineMessages<{
  menu: { name: string }
  select: { name: string }
  selectAll: { noun: string }
  done: { count: number; action: string }
}>({
  menu: { id: 'patterns.lists.menu', defaultMessage: 'More actions for {name}' },
  select: { id: 'patterns.lists.select', defaultMessage: 'Select {name}' },
  selectAll: { id: 'patterns.lists.selectAll', defaultMessage: 'Select all {noun}' },
  done: { id: 'patterns.lists.done', defaultMessage: '{action}: {count, plural, one {# task} other {# tasks}}' },
})

type Due = 'overdue' | 'soon' | 'later' | 'none'
type Sort = 'due' | 'newest' | 'oldest'

interface DemoTask {
  id: string
  reference: string
  subject: string
  type: string
  due: Due
  /** Order of arrival (data). */
  received: number
  closed?: boolean
}

/** Synthetic memo types (data, not UI text). */
const TYPES = ['Credit proposal', 'Board paper', 'Policy change', 'Expense approval']

/** Synthetic tasks (data, not UI text). */
const TASKS: DemoTask[] = [
  {
    id: 't1',
    reference: 'CR/2026/0142',
    subject: 'Q4 branch expansion budget',
    type: 'Credit proposal',
    due: 'overdue',
    received: 3,
  },
  {
    id: 't2',
    reference: 'BP/2026/0031',
    subject: 'Annual risk appetite statement',
    type: 'Board paper',
    due: 'soon',
    received: 5,
  },
  {
    id: 't3',
    reference: 'PC/2026/0018',
    subject: 'Retail credit policy update',
    type: 'Policy change',
    due: 'later',
    received: 1,
  },
  {
    id: 't4',
    reference: 'EX/2026/0207',
    subject: 'Head office generator replacement',
    type: 'Expense approval',
    due: 'none',
    received: 4,
  },
  {
    id: 't5',
    reference: 'CR/2026/0139',
    subject: 'Padma Textiles working capital renewal',
    type: 'Credit proposal',
    due: 'later',
    received: 2,
    closed: true,
  },
]

const DUE: Record<Due, { label: MessageDescriptor; tone: Tone }> = {
  overdue: { label: m.overdue, tone: 'overdue' },
  soon: { label: m.soon, tone: 'warn' },
  later: { label: m.later, tone: 'neutral' },
  none: { label: m.none, tone: 'muted' },
}
const DUE_ORDER: Due[] = ['overdue', 'soon', 'later', 'none']

/**
 * The list kit (redesign E04 T4): `FilterButton`, `SortButton`, `DataTable`'s Select mode on phones, its "{n} of
 * {total} selected" footer and row states, the dark `BulkBar` and a row's ⋯ menu, on synthetic tasks. The e2e list kit
 * spec runs it with the CSP fixture and axe in light, dark and Arabic.
 */
export function ListsSection() {
  const intl = useIntl()
  const t = (d: MessageDescriptor) => intl.formatMessage(d)
  const [types, setTypes] = useState<string[]>([])
  const [due, setDue] = useState<Due | null>(null)
  const [sort, setSort] = useState<Sort>('due')
  const [selection, setSelection] = useState<RowSelectionState>({})
  const [status, setStatus] = useState('')

  const rows = useMemo(() => {
    const shown = TASKS.filter(
      (task) => (types.length === 0 || types.includes(task.type)) && (!due || task.due === due),
    )
    const order = (task: DemoTask) =>
      sort === 'due' ? DUE_ORDER.indexOf(task.due) : sort === 'newest' ? -task.received : task.received
    return [...shown].sort((a, b) => order(a) - order(b))
  }, [types, due, sort])
  const chosen = rows.filter((task) => selection[task.id] === true)
  const nameOf = (task: DemoTask) => `${task.reference} · ${task.subject}`
  const act = (action: MessageDescriptor) => {
    setStatus(intl.formatMessage(pm.done, { action: t(action), count: chosen.length }))
    setSelection({})
  }

  const columns: DataTableColumn<DemoTask>[] = [
    {
      id: 'memo',
      header: t(m.colMemo),
      phone: 'title',
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-medium">{row.original.subject}</span>
          <span className="font-mono text-xs text-muted-foreground">{row.original.reference}</span>
        </div>
      ),
    },
    { id: 'type', header: t(m.colType), phone: 'meta', cell: ({ row }) => row.original.type },
    {
      id: 'due',
      header: t(m.colDue),
      phone: 'badge',
      cell: ({ row }) => <Badge tone={DUE[row.original.due].tone}>{t(DUE[row.original.due].label)}</Badge>,
    },
    {
      id: 'menu',
      header: () => <span className="sr-only">{t(m.colActions)}</span>,
      phone: 'actions',
      cell: ({ row }) => (
        <div className="flex justify-end">
          <ResponsiveMenu label={intl.formatMessage(pm.menu, { name: nameOf(row.original) })}>
            <ResponsiveMenuItem onSelect={() => undefined}>{t(m.claim)}</ResponsiveMenuItem>
            <ResponsiveMenuItem onSelect={() => undefined}>{t(m.watch)}</ResponsiveMenuItem>
          </ResponsiveMenu>
        </div>
      ),
    },
  ]

  return (
    <section aria-labelledby="patterns-lists" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="patterns-lists" className="text-lg font-semibold">
          {t(m.title)}
        </h2>
        <p className="text-sm text-muted-foreground">{t(m.lead)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FilterButton
          label={t(m.memoType)}
          value={types}
          onClear={() => {
            setTypes([])
          }}
        >
          <div role="group" aria-label={t(m.memoType)} className="flex flex-col gap-1">
            {TYPES.map((type) => (
              <label key={type} className="flex min-h-8 items-center gap-2 text-sm touch:min-h-11">
                <Checkbox
                  checked={types.includes(type)}
                  onCheckedChange={(on) => {
                    setTypes(on ? [...types, type] : types.filter((x) => x !== type))
                  }}
                />
                {type}
              </label>
            ))}
          </div>
        </FilterButton>
        <FilterButton
          label={t(m.due)}
          value={due ? t(DUE[due].label) : undefined}
          onClear={() => {
            setDue(null)
          }}
        >
          {(close) => (
            <RadioField<Due>
              aria-label={t(m.due)}
              value={due}
              onValueChange={(next) => {
                setDue(next)
                close()
              }}
              options={DUE_ORDER.map((value) => ({ value, label: t(DUE[value].label) }))}
            />
          )}
        </FilterButton>
        <SortButton<Sort>
          value={sort}
          onValueChange={setSort}
          options={[
            { value: 'due', label: t(m.sortDue) },
            { value: 'newest', label: t(m.sortNewest) },
            { value: 'oldest', label: t(m.sortOldest) },
          ]}
        />
      </div>
      <div className="flex flex-col">
        <DataTable
          caption={t(m.caption)}
          columns={columns}
          rows={rows}
          getRowId={(task) => task.id}
          selectRowLabel={(task) => intl.formatMessage(pm.select, { name: nameOf(task) })}
          selectAllLabel={intl.formatMessage(pm.selectAll, { noun: t(m.noun) })}
          selectMode
          selection={selection}
          onSelectionChange={setSelection}
          note={t(m.note)}
          footer={{ total: TASKS.length }}
          rowState={(task) => (task.closed ? 'muted' : undefined)}
          empty={
            <EmptyState
              title={t(m.noMatch)}
              description={t(m.noMatchHint)}
              onClearFilters={() => {
                setTypes([])
                setDue(null)
              }}
            />
          }
        />
        <BulkBar
          count={chosen.length}
          onClear={() => {
            setSelection({})
          }}
          status={status}
        >
          <BulkBarAction
            onClick={() => {
              act(m.claim)
            }}
          >
            <Check aria-hidden="true" />
            {t(m.claim)}
          </BulkBarAction>
          <BulkBarAction
            onClick={() => {
              act(m.release)
            }}
          >
            <Undo2 aria-hidden="true" />
            {t(m.release)}
          </BulkBarAction>
          <BulkBarAction
            onClick={() => {
              act(m.watch)
            }}
          >
            <Eye aria-hidden="true" />
            {t(m.watch)}
          </BulkBarAction>
        </BulkBar>
      </div>
    </section>
  )
}
