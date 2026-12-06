import {
  flexRender,
  functionalUpdate,
  useTable,
  type Cell,
  type Column,
  type RowData,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHead,
} from '@/components/ui/table'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { ErrorState } from './States'
import type { DataTableColumn, DataTableFeatures, PhoneRole, RowState } from './data-table-features'
import { dataTableFeatures } from './data-table-features'
import type { ShowMoreState } from './use-show-more'

const messages = defineMessages<{
  selectAll: NoMessageValues
  selectRow: { label: string }
  sortBy: { column: string }
  loading: NoMessageValues
  showMore: NoMessageValues
  retry: NoMessageValues
  shown: { count: number }
  moreShown: { count: number }
  moreFailed: NoMessageValues
  select: NoMessageValues
  done: NoMessageValues
  selectedOf: { count: number; total: number }
}>({
  selectAll: { id: 'table.selectAll', defaultMessage: 'Select all rows' },
  selectRow: { id: 'table.selectRow', defaultMessage: 'Select row {label}' },
  sortBy: { id: 'table.sortBy', defaultMessage: 'Sort by {column}' },
  loading: { id: 'table.loading', defaultMessage: 'Loading' },
  showMore: { id: 'table.showMore', defaultMessage: 'Show more' },
  retry: { id: 'table.retry', defaultMessage: 'Try again' },
  shown: { id: 'table.shown', defaultMessage: '{count, plural, one {# shown} other {# shown}}' },
  moreShown: { id: 'table.moreShown', defaultMessage: '{count, plural, one {# more shown} other {# more shown}}' },
  moreFailed: { id: 'table.moreFailed', defaultMessage: 'The next rows could not be loaded.' },
  // The list kit's words (redesign E04 T4) load with the pages that use it (the `listKit` catalogue part).
  select: { id: 'listKit.select', defaultMessage: 'Select' },
  done: { id: 'listKit.done', defaultMessage: 'Done' },
  selectedOf: { id: 'listKit.selectedOf', defaultMessage: '{count, number} of {total, number} selected' },
})

export type { DataTableColumn, PhoneLine, PhoneRole, RowState } from './data-table-features'
export type { ShowMoreState } from './use-show-more'

export interface DataTableProps<T extends RowData> {
  caption: string
  columns: DataTableColumn<T>[]
  rows: T[]
  getRowId: (row: T) => string
  /** Label of a row for "Select row …" (screen readers). Selection is off when absent. */
  rowLabel?: (row: T) => string
  /** A row checkbox's whole name, in place of "Select row {rowLabel}" ("Select M-2026-00042 · Office lease"). */
  selectRowLabel?: (row: T) => string
  /** The "select all" box's name, in place of "Select all rows" ("Select all tasks"). It selects the rows shown. */
  selectAllLabel?: string
  /**
   * Select mode on phones (Rules § Lists and tables): the list's header has "Select", which shows the checkboxes and
   * becomes "Done" (`aria-pressed`); Done hides them again and clears the selection. Desktop keeps the checkboxes
   * always visible. Without it, phones show the checkboxes always, as desktop does.
   */
  selectMode?: boolean
  /** Server-side sorting: the table reports the sort, the caller refetches. */
  sorting?: SortingState
  onSortingChange?: (sorting: SortingState) => void
  selection?: RowSelectionState
  onSelectionChange?: (selection: RowSelectionState) => void
  /** Show more for a cursor list (`useShowMore`); a list without it is one batch. */
  more?: ShowMoreState
  /** The footer's left side: a count or a note. A list with Show more says "N shown" by default. */
  note?: ReactNode
  /**
   * The footer's selection count: while rows are selected, its left side says "{n} of {total} selected" in place of
   * the note. `total` is the server's count; without one, the rows shown.
   */
  footer?: { total?: number | undefined }
  /** A row's background: `selected` (the checked rows' tint, 4.8:1 under muted text) or `muted`. */
  rowState?: (row: T) => RowState | undefined
  state?: 'ready' | 'loading' | 'error'
  error?: { title?: string; error?: unknown; correlationId?: string; onRetry?: () => void }
  empty?: ReactNode
}

const SKELETON_ROWS = 5

/** Clicks on these, inside a row, are theirs: they never open the row (Rules §6: checkboxes and ⋯ do not). */
const OWN_CLICKS =
  'a,button,input,select,textarea,label,summary,details,dialog,[role=checkbox],[role=button],[role=menu],[role=menuitem],[role=dialog],[role=alertdialog],[data-row-ignore]'

/**
 * The whole row opens the item (Rules §6): a click on the row's background is passed to the row's own link or
 * button, the element marked `data-row-open` or else the first link or button in the title column. Keyboard and screen
 * reader users reach that link itself; the row adds nothing for them, so no row is a fake button.
 */
function openRow(event: MouseEvent<HTMLElement>) {
  if (event.defaultPrevented || event.button !== 0) return
  const row = event.currentTarget
  const target = event.target
  // React passes clicks in a portal (a row's menu) up its tree: only clicks on the row itself count.
  if (!(target instanceof Element) || !row.contains(target)) return
  const own = target.closest(OWN_CLICKS)
  if (own && row.contains(own)) return
  if (window.getSelection()?.toString()) return
  const opener =
    row.querySelector<HTMLElement>('[data-row-open]') ??
    row.querySelector<HTMLElement>('[data-row-title] a[href], [data-row-title] button')
  opener?.click()
}

/** A selected row: --active under muted text is 4.3:1 (WCAG 1.4.3 wants 4.5), so the lighter --hover tint. */
const SELECTED = 'data-[state=selected]:bg-hover/60'

/** The backgrounds of `rowState`: selected as a checked row; muted is --muted at half, 4.9:1 under muted text. */
const ROW_STATE: Record<RowState, string> = { selected: 'bg-hover/60', muted: 'bg-muted/50' }

/** A card's meta line and numbered lines: small muted values joined by "·", empty values left out. */
const JOINED =
  "flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground [&>:not(:empty)~:not(:empty)]:before:me-1 [&>:not(:empty)~:not(:empty)]:before:content-['·']"

/** Rows with something to open show the pointer. */
const OPENS =
  'has-[[data-row-open]]:cursor-pointer has-[[data-row-title]_a[href]]:cursor-pointer has-[[data-row-title]_button]:cursor-pointer'

/**
 * A `grow` column (the Memo column of My tasks and Team): it takes the width the others leave, and its content never
 * widens the table (max-width 0 on a cell lets its truncated text be cut instead), down to 12 rem.
 */
const GROW = 'w-full max-w-0 min-w-48'

const grows = <T extends RowData>(c: Column<DataTableFeatures, T>): boolean =>
  (c.columnDef as DataTableColumn<T>).grow === true

/** A column's place in the phone card: its role, or the number of its line (`phone: { line: n }`). */
type PhonePlace = PhoneRole | number

function phoneRoles<T extends RowData>(columns: Column<DataTableFeatures, T>[]) {
  const place = (c: Column<DataTableFeatures, T>): PhonePlace => {
    const given = (c.columnDef as DataTableColumn<T>).phone
    return typeof given === 'object' ? given.line : (given ?? 'meta')
  }
  const title = columns.find((c) => place(c) === 'title') ?? columns.find((c) => place(c) === 'meta')
  return (c: Column<DataTableFeatures, T>): PhonePlace =>
    c === title ? 'title' : place(c) === 'title' ? 'meta' : place(c)
}

/**
 * List template table (E01 design §3, redesign E02 T5) on TanStack Table v9 and the kit's Table parts:
 * - server-side sorting announced with `aria-sort`, optional row selection with an accessible "select all";
 * - Show more for cursor lists (`more`, from `useShowMore`): the next batch is appended, focus moves to its first row
 *   and screen readers hear "N more shown"; the footer has the count or a note on the left (Rules §9), or "{n} of
 *   {total} selected" (`footer`) while rows are selected;
 * - below 640 px a list of cards, not a table (Rules §6): each column's `phone` role places it, `{ line: n }` on a line
 *   of its own (redesign E09 T1); `selectMode` puts the checkboxes behind a Select / Done button there (redesign E04 T4);
 * - the whole row opens the item; checkboxes, buttons, links and ⋯ menus keep their own clicks;
 * - skeleton rows at the real height while loading, then the empty or error state.
 * Wide tables scroll inside their own box so the page never scrolls sideways.
 */
export function DataTable<T extends RowData>({
  caption,
  columns,
  rows,
  getRowId,
  rowLabel,
  selectRowLabel,
  selectAllLabel,
  selectMode = false,
  sorting = [],
  onSortingChange,
  selection,
  onSelectionChange,
  more,
  note,
  footer: count,
  rowState,
  state = 'ready',
  error,
  empty,
}: DataTableProps<T>) {
  const intl = useIntl()
  const phone = usePhone()
  const [localSelection, setLocalSelection] = useState<RowSelectionState>({})
  const [selecting, setSelecting] = useState(false)
  const rowSelection = selection ?? localSelection
  const selectable = rowLabel !== undefined || selectRowLabel !== undefined
  const setSelection = (next: RowSelectionState) => {
    if (onSelectionChange) onSelectionChange(next)
    else setLocalSelection(next)
  }
  const table = useTable<DataTableFeatures, T>({
    features: dataTableFeatures,
    data: rows,
    columns,
    getRowId: (row) => getRowId(row),
    manualSorting: true,
    enableRowSelection: selectable,
    state: { sorting, rowSelection },
    onSortingChange: (updater) => onSortingChange?.(functionalUpdate(updater, sorting)),
    onRowSelectionChange: (updater) => {
      setSelection(functionalUpdate(updater, rowSelection))
    },
  })
  // On a phone in Select mode the checkboxes show only while selecting; everywhere else, always.
  const phoneSelect = selectable && selectMode && phone
  const boxes = selectable && (!phoneSelect || selecting)
  const selectedCount = selectable ? rows.filter((row) => rowSelection[getRowId(row)] === true).length : 0

  // Show more: remember where the new rows start, then focus the first of them and say how many came.
  const box = useRef<HTMLDivElement>(null)
  const live = useRef<HTMLDivElement>(null)
  const focusFrom = useRef<number | null>(null)
  useEffect(() => {
    // A new filter or sort starts the list again: nothing to focus.
    if (state === 'loading') focusFrom.current = null
    const from = focusFrom.current
    if (from === null || rows.length <= from) return
    focusFrom.current = null
    box.current?.querySelector<HTMLElement>(`[data-row-index="${String(from)}"]`)?.focus()
    if (live.current) live.current.textContent = intl.formatMessage(messages.moreShown, { count: rows.length - from })
  }, [rows.length, state, intl])
  const showMore = () => {
    if (!more || more.loading) return
    focusFrom.current = rows.length
    if (live.current) live.current.textContent = ''
    more.onShowMore()
  }

  const placeholder =
    state === 'error' ? <ErrorState {...error} /> : state === 'ready' && rows.length === 0 ? (empty ?? null) : null
  const leafColumns = table.getAllLeafColumns()
  const roleOf = phoneRoles(leafColumns)
  const render = (cell: Cell<DataTableFeatures, T>) => flexRender(cell.column.columnDef.cell, cell.getContext())
  const allLabel = selectAllLabel ?? intl.formatMessage(messages.selectAll)
  const selectAll = (
    <Checkbox
      aria-label={allLabel}
      checked={table.getIsAllRowsSelected()}
      // TanStack Table v9's "some" includes "all".
      indeterminate={table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()}
      onCheckedChange={(checked) => {
        table.toggleAllRowsSelected(checked)
      }}
    />
  )
  const rowName = (row: T) =>
    selectRowLabel ? selectRowLabel(row) : intl.formatMessage(messages.selectRow, { label: rowLabel?.(row) ?? '' })
  const selectRow = (row: ReturnType<typeof table.getRowModel>['rows'][number]) =>
    selectable ? (
      <Checkbox
        aria-label={rowName(row.original)}
        checked={row.getIsSelected()}
        onCheckedChange={(checked) => {
          row.toggleSelected(checked)
        }}
      />
    ) : null
  // The meta line and each numbered line: the values joined by "·", an empty one left out.
  const joined = (cell: Cell<DataTableFeatures, T>) => (
    <span key={cell.id} className="empty:hidden">
      {render(cell)}
    </span>
  )
  const rowClass = (row: T) => {
    const look = rowState?.(row)
    return look ? ROW_STATE[look] : undefined
  }
  const loading = (
    <div role="status" aria-label={intl.formatMessage(messages.loading)} className="sr-only">
      {intl.formatMessage(messages.loading)}
    </div>
  )

  // Select mode's button: "Select" shows the checkboxes; "Done" hides them and clears the selection.
  const selectToggle = phoneSelect ? (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={selecting}
      className="ms-auto"
      onClick={() => {
        if (selecting) setSelection({})
        setSelecting(!selecting)
      }}
    >
      {intl.formatMessage(selecting ? messages.done : messages.select)}
    </Button>
  ) : null

  const cards = (
    <>
      {selectable && state === 'ready' && rows.length > 0 ? (
        // No header row on phones: the "select all" box says what it does beside it.
        <div className="flex items-center gap-3 border-b px-4 py-2 text-sm text-muted-foreground">
          {boxes ? (
            <label className="flex items-center gap-3">
              {selectAll}
              {allLabel}
            </label>
          ) : null}
          {selectToggle}
        </div>
      ) : null}
      {state === 'loading' ? (
        <div aria-hidden="true">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className="flex flex-col gap-2 border-b border-border/70 px-4 py-3 last:border-b-0">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : null}
      {state === 'ready' && rows.length > 0 ? (
        <ul aria-label={caption}>
          {table.getRowModel().rows.map((row) => {
            const cells = row.getAllCells()
            const of = (place: PhonePlace) => cells.filter((c) => roleOf(c.column) === place)
            const lines = [
              ...new Set(cells.map((c) => roleOf(c.column)).filter((p): p is number => typeof p === 'number')),
            ].sort((a, b) => a - b)
            return (
              // A mouse shortcut to the row's own link (see openRow); keyboard users use that link.
              <li
                key={row.id}
                data-row-index={row.index}
                data-state={row.getIsSelected() ? 'selected' : undefined}
                tabIndex={-1}
                onClick={openRow}
                className={cn(
                  'flex flex-wrap items-start gap-3 border-b border-border/70 px-4 py-3 last:border-b-0 hover:bg-hover',
                  rowClass(row.original),
                  SELECTED,
                  OPENS,
                )}
              >
                {boxes ? <div className="pt-0.5">{selectRow(row)}</div> : null}
                {/* At least 4rem for the title: where a long badge leaves less (320 px, 400 % zoom), the badge and the
                    actions wrap below together rather than squeeze it to a letter a line and push the page sideways
                    (E10 T2). */}
                <div data-phone-main="" className="flex min-w-0 flex-1 basis-16 flex-col gap-0.5">
                  {of('title').map((cell) => (
                    <div key={cell.id} data-row-title="" className="line-clamp-2 text-sm font-medium">
                      {render(cell)}
                    </div>
                  ))}
                  {of('meta').length > 0 ? <div className={JOINED}>{of('meta').map(joined)}</div> : null}
                  {lines.map((n) => (
                    <div key={n} data-phone-line={n} className={JOINED}>
                      {of(n).map(joined)}
                    </div>
                  ))}
                </div>
                {of('badge').length + of('actions').length > 0 ? (
                  <div
                    data-phone-end=""
                    className="ms-auto flex max-w-full shrink-0 flex-wrap items-start justify-end gap-3"
                  >
                    {[...of('badge'), ...of('actions')].map((cell) => (
                      <div key={cell.id} className="shrink-0">
                        {render(cell)}
                      </div>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </>
  )

  const grid = (
    <Table className="min-w-[40rem]">
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id} className="hover:bg-transparent">
            {selectable ? <TableHead className="w-11">{selectAll}</TableHead> : null}
            {group.headers.map((header) => {
              const sort = header.column.getIsSorted()
              const canSort = header.column.getCanSort() && onSortingChange !== undefined
              const label = flexRender(header.column.columnDef.header, header.getContext())
              return (
                <TableHead
                  key={header.id}
                  className={grows(header.column) ? GROW : undefined}
                  aria-sort={
                    sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : canSort ? 'none' : undefined
                  }
                >
                  {canSort ? (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      aria-label={intl.formatMessage(messages.sortBy, {
                        column:
                          typeof header.column.columnDef.header === 'string'
                            ? header.column.columnDef.header
                            : header.id,
                      })}
                      className="-mx-1 inline-flex min-h-8 items-center gap-1 rounded px-1 hover:text-foreground touch:min-h-11 touch:min-w-11"
                    >
                      {label}
                      {sort === 'asc' ? (
                        <ArrowUp aria-hidden="true" className="size-3.5" />
                      ) : sort === 'desc' ? (
                        <ArrowDown aria-hidden="true" className="size-3.5" />
                      ) : (
                        <ArrowUpDown aria-hidden="true" className="size-3.5 opacity-60" />
                      )}
                    </button>
                  ) : (
                    label
                  )}
                </TableHead>
              )
            })}
          </TableRow>
        ))}
      </TableHeader>
      {state === 'loading' ? (
        <TableBody aria-hidden="true">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <TableRow key={i} className="h-12 hover:bg-transparent">
              {selectable ? <TableCell /> : null}
              {leafColumns.map((column) => (
                <TableCell key={column.id}>
                  <Skeleton className="h-4 w-4/5" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      ) : state === 'ready' && rows.length > 0 ? (
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            // A mouse shortcut to the row's own link (see openRow); keyboard users use that link.
            <TableRow
              key={row.id}
              data-row-index={row.index}
              data-state={row.getIsSelected() ? 'selected' : undefined}
              tabIndex={-1}
              onClick={openRow}
              className={cn(rowClass(row.original), SELECTED, OPENS)}
            >
              {selectable ? <TableCell>{selectRow(row)}</TableCell> : null}
              {row.getAllCells().map((cell) => {
                const Cell = (cell.column.columnDef as DataTableColumn<T>).rowHeader ? TableRowHead : TableCell
                return (
                  <Cell
                    key={cell.id}
                    data-row-title={roleOf(cell.column) === 'title' ? '' : undefined}
                    className={grows(cell.column) ? GROW : undefined}
                  >
                    {render(cell)}
                  </Cell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      ) : null}
    </Table>
  )

  const footer =
    (more || note !== undefined || (count && selectedCount > 0)) && state === 'ready' && rows.length > 0 ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-3 py-2 text-sm text-muted-foreground">
        <div className="min-w-0 flex-1">
          {more?.failed ? (
            <p role="alert" className="text-destructive">
              {intl.formatMessage(messages.moreFailed)}
            </p>
          ) : count && selectedCount > 0 ? (
            intl.formatMessage(messages.selectedOf, { count: selectedCount, total: count.total ?? rows.length })
          ) : (
            (note ?? (more ? intl.formatMessage(messages.shown, { count: rows.length }) : null))
          )}
        </div>
        {more && (more.hasMore || more.failed) ? (
          <Button variant="outline" disabled={more.loading} onClick={showMore}>
            {intl.formatMessage(more.failed ? messages.retry : messages.showMore)}
          </Button>
        ) : null}
      </div>
    ) : null

  return (
    <div ref={box} className="rounded-lg border bg-card">
      {phone ? cards : grid}
      {state === 'loading' ? loading : null}
      {placeholder}
      {footer}
      <div ref={live} aria-live="polite" className="sr-only" />
    </div>
  )
}
