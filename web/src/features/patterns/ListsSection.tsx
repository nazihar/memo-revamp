import type { RowSelectionState } from '@tanstack/react-table'
import { Check, Eye, Undo2 } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { defineMessages, useIntl, type MessageDescriptor } from 'react-intl'
import { RowMenu } from '@/components/admin/AdminList'
import { BulkBar, BulkBarAction } from '@/components/page/BulkBar'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { ClearFilters, FilterButton, FilterOptions, FilterToggle } from '@/components/page/FilterButton'
import { ListFooter } from '@/components/page/ListFooter'
import { useShownNote } from '@/components/page/list-footer-messages'
import { openRow } from '@/components/page/row-open'
import { RowActions } from '@/components/page/RowActions'
import { SortButton } from '@/components/page/SortButton'
import { EmptyState } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/ui/search-field'

const m = defineMessages({
  title: { id: 'patterns.lists', defaultMessage: 'Lists' },
  lead: {
    id: 'patterns.lists.lead',
    defaultMessage:
      'The toolbar: the search box, filters as dashed buttons that show their value, on/off filters, Clear filters while one is on, and the sort at the end. Rows selected show the dark bulk bar; on phones, Select shows the checkboxes. A row ends in its ⋯ menu.',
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
  toolbar: { id: 'patterns.lists.toolbar', defaultMessage: 'Search and filter tasks' },
  search: { id: 'patterns.lists.search', defaultMessage: 'Search tasks' },
  searchPlaceholder: { id: 'patterns.lists.search.placeholder', defaultMessage: 'Search subject or reference…' },
  hideClosed: { id: 'patterns.lists.hideClosed', defaultMessage: 'Hide closed' },
  ownTitle: { id: 'patterns.lists.own.title', defaultMessage: 'A list that is not a table' },
  ownLead: {
    id: 'patterns.lists.own.lead',
    defaultMessage:
      'Each row ends in its actions: here one outline button, the row’s own action. The foot says how many are shown, with Show more.',
  },
  ownCaption: { id: 'patterns.lists.own.caption', defaultMessage: 'Memos to read' },
  open: { id: 'patterns.lists.open', defaultMessage: 'Open' },
})

const pm = defineMessages<{
  open: { name: string }
  select: { name: string }
  selectAll: { noun: string }
  done: { count: number; action: string }
}>({
  open: { id: 'patterns.lists.openName', defaultMessage: 'Open {name}' },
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
 * The list kit (redesign E04 T4; owner feedback 2026-12-19): the toolbar's `SearchField`, `FilterButton`s,
 * `FilterToggle`, `ClearFilters` and `SortButton` (at the end), `DataTable`'s Select mode on phones, its "{n} of
 * {total} selected" footer and row states, the dark `BulkBar` and a row's ⋯ menu (`RowMenu` in `RowActions`), on
 * synthetic tasks; then a list that is not a table, its rows ending in one outline button and its foot a `ListFooter`.
 * In an app page, `ListFilters` puts the same toolbar together (and the Filters sheet on phones). The e2e list kit spec
 * runs it with the CSP fixture and axe in light, dark and Arabic.
 */
export function ListsSection() {
  const intl = useIntl()
  const t = (d: MessageDescriptor) => intl.formatMessage(d)
  const [types, setTypes] = useState<string[]>([])
  const [due, setDue] = useState<Due | null>(null)
  const [words, setWords] = useState('')
  const [hideClosed, setHideClosed] = useState(false)
  const [sort, setSort] = useState<Sort>('due')
  const [selection, setSelection] = useState<RowSelectionState>({})
  const [status, setStatus] = useState('')

  const rows = useMemo(() => {
    const wanted = words.trim().toLocaleLowerCase()
    const shown = TASKS.filter(
      (task) =>
        (types.length === 0 || types.includes(task.type)) &&
        (!due || task.due === due) &&
        !(hideClosed && task.closed) &&
        (!wanted || `${task.reference} ${task.subject}`.toLocaleLowerCase().includes(wanted)),
    )
    const order = (task: DemoTask) =>
      sort === 'due' ? DUE_ORDER.indexOf(task.due) : sort === 'newest' ? -task.received : task.received
    return [...shown].sort((a, b) => order(a) - order(b))
  }, [types, due, hideClosed, words, sort])
  const filtered = types.length > 0 || due !== null || hideClosed
  const clearFilters = () => {
    setTypes([])
    setDue(null)
    setHideClosed(false)
  }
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
        <RowMenu
          name={nameOf(row.original)}
          actions={[
            { label: t(m.claim), onSelect: () => undefined },
            { label: t(m.watch), onSelect: () => undefined },
          ]}
        />
      ),
    },
  ]

  return (
    <section aria-labelledby="patterns-lists" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="patterns-lists" className="text-base font-semibold">
          {t(m.title)}
        </h2>
        <p className="text-sm text-muted-foreground">{t(m.lead)}</p>
      </div>
      <div role="search" aria-label={t(m.toolbar)} className="flex flex-wrap items-center gap-2">
        <SearchField
          aria-label={t(m.search)}
          placeholder={t(m.searchPlaceholder)}
          value={words}
          onChange={(e) => {
            setWords(e.target.value)
          }}
        />
        <FilterButton
          label={t(m.memoType)}
          value={types}
          onClear={() => {
            setTypes([])
          }}
          flush
        >
          <FilterOptions
            label={t(m.memoType)}
            kind="many"
            value={types}
            onChange={setTypes}
            options={TYPES.map((type) => ({ value: type, label: type }))}
          />
        </FilterButton>
        <FilterButton
          label={t(m.due)}
          value={due ? t(DUE[due].label) : undefined}
          onClear={() => {
            setDue(null)
          }}
          flush
        >
          {(close) => (
            <FilterOptions
              label={t(m.due)}
              kind="one"
              value={due ? [due] : []}
              onChange={([next]) => {
                setDue(next as Due)
                close()
              }}
              options={DUE_ORDER.map((value) => ({ value, label: t(DUE[value].label) }))}
            />
          )}
        </FilterButton>
        <FilterToggle label={t(m.hideClosed)} pressed={hideClosed} onPressedChange={setHideClosed} />
        {filtered ? <ClearFilters onClear={clearFilters} /> : null}
        <div className="ms-auto">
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
                clearFilters()
                setWords('')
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
      <OwnList />
    </section>
  )
}

/** How many rows the list that is not a table shows at first, and adds with each Show more. */
const OWN_BATCH = 3

/**
 * A list that is not a `DataTable` (search results, notifications): rows in a card, each ending in `RowActions` with
 * the row's one action as an outline button (the row opens through it, `data-row-open`), and the card's foot a
 * `ListFooter`: "3 of 5 shown" and Show more.
 */
function OwnList() {
  const intl = useIntl()
  const shownNote = useShownNote()
  const heading = useId()
  const [shown, setShown] = useState(OWN_BATCH)
  const rows = TASKS.slice(0, shown)
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <h3 id={heading} className="text-sm font-semibold">
          {intl.formatMessage(m.ownTitle)}
        </h3>
        <p className="text-sm text-muted-foreground">{intl.formatMessage(m.ownLead)}</p>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <ul aria-label={intl.formatMessage(m.ownCaption)} className="flex flex-col divide-y">
          {rows.map((task) => (
            // A click on the row is passed to its Open (`openRow`); keyboard users reach the button itself.
            <li
              key={task.id}
              onClick={openRow}
              className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-hover"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium">{task.subject}</span>
                <span className="font-mono text-xs text-muted-foreground">{task.reference}</span>
              </span>
              <RowActions>
                <Button
                  variant="outline"
                  size="sm"
                  data-row-open=""
                  aria-label={intl.formatMessage(pm.open, { name: `${task.reference} · ${task.subject}` })}
                  onClick={() => undefined}
                >
                  {intl.formatMessage(m.open)}
                </Button>
              </RowActions>
            </li>
          ))}
        </ul>
        <ListFooter
          note={shownNote(rows.length, TASKS.length)}
          hasMore={shown < TASKS.length}
          onShowMore={() => {
            setShown(shown + OWN_BATCH)
          }}
        />
      </div>
    </section>
  )
}
