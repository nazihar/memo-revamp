import { Link, type HistoryState } from '@tanstack/react-router'
import type { RowData } from '@tanstack/react-table'
import { Lock } from 'lucide-react'
import { Children, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { BulkBar } from '@/components/page/BulkBar'
import { DataTable, type DataTableColumn, type RowState, type ShowMoreState } from '@/components/page/DataTable'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu } from '@/components/ui/responsive-menu'
import { memoTitles, mm } from '@/features/memo/memo-messages'
import { cn } from '@/lib/utils'
import { failuresOf, summaryOf, useBulk, useSelection, type BulkAction } from './bulk'
import { im, imv } from './inbox-messages'

const messages = defineMessages<{
  selectAll: { noun: string }
  menu: { name: string }
  actions: NoMessageValues
  unread: { subject: string }
}>({
  selectAll: { id: 'inbox.list.selectAll', defaultMessage: 'Select all {noun}' },
  menu: { id: 'inbox.list.menu', defaultMessage: 'More actions for {name}' },
  actions: { id: 'inbox.list.actions', defaultMessage: 'Actions' },
  unread: { id: 'inbox.list.unread', defaultMessage: 'Unread: {subject}' },
})

/** The rows of a list and their state: `useShowMore(…).table` (50 rows a batch, 25 on phones). */
export interface InboxListRows<T> {
  rows: T[]
  state: 'loading' | 'error' | 'ready'
  error?: { title?: string; correlationId?: string; onRetry?: () => void }
  more?: ShowMoreState
}

/** What a tab's bulk actions get: the selected rows, and the way to run an action on them. */
export interface InboxBulk<T> {
  selected: T[]
  /** A bulk action is on its way. */
  busy: boolean
  /**
   * Runs [action] on [ids] (`POST /inbox/bulk`); [names] say which item each result is about. The selection clears and
   * `onDone` runs after it; the outcome shows above the list and is said politely.
   */
  perform: (
    action: BulkAction,
    ids: string[],
    names: Record<string, string>,
    extra?: { to?: string; reason?: string },
  ) => Promise<boolean>
  /** A row's name, as `rowName` gives it. */
  nameOf: (row: T) => string
}

export interface InboxListProps<T extends RowData> {
  /** The table's name: "My tasks". */
  caption: string
  list: InboxListRows<T>
  /** The tab's columns; the ⋯ column is added after them when there is a `menu`. Use `SubjectCell` for the memo. */
  columns: DataTableColumn<T>[]
  getRowId: (row: T) => string
  /** "M-2026-00042 · Office lease extension", or "Restricted memo": for "Select …", "More actions for …" and results. */
  rowName: (row: T) => string
  /** The rows in the plural, for "Select all {noun}" ("tasks", "memos"). */
  noun: string
  /** Selection and the bulk bar; without it the list has no checkboxes. */
  bulk?: {
    /** The bar's actions (`BulkBarAction`s) for the selected rows. Never a decision. */
    actions: (bulk: InboxBulk<T>) => ReactNode
    /** After a bulk action: refetch the lists it changed. */
    onDone: () => Promise<unknown>
  }
  /**
   * The ⋯ menu's items for a row (`ResponsiveMenuItem`s): only what the person may do; none, and there is no menu.
   * [perform] runs a bulk action on that row alone (`POST /inbox/bulk`), its outcome above the list as for the bar's.
   */
  menu?: (row: T, perform: InboxBulk<T>['perform']) => ReactNode
  /** The footer's note ("Newest first · …"); while rows are selected it says "{n} of {total} selected". */
  note?: ReactNode
  /** The server's count of rows, for "{n} of {total} selected"; the rows shown when it has none. */
  total?: number | undefined
  /** The empty list, in the tab's words (`EmptyState`). */
  empty: ReactNode
  /** With filters on and no row, "No task matches." with Clear filters instead of `empty`. */
  filters?: { active: boolean; title: string; description?: string; onClear: () => void }
  rowState?: (row: T) => RowState | undefined
}

/**
 * What every Inbox table shares (redesign E04 design §4.2), on the kit's `DataTable`: selection by id with "Select …"
 * names and "Select all {noun}" over the rows shown, Select mode on phones, the dark bulk bar with the tab's actions
 * (`POST /inbox/bulk` through `useBulk`, each item checked on the server) and their outcome, the ⋯ menu, the footer's
 * "{n} of {total} selected" or note with Show more, skeleton rows, and the empty and filtered-empty states.
 */
export function InboxList<T extends RowData>({
  caption,
  list,
  columns,
  getRowId,
  rowName,
  noun,
  bulk,
  menu,
  note,
  total,
  empty,
  filters,
  rowState,
}: InboxListProps<T>) {
  const intl = useIntl()
  const selection = useSelection(list.rows.map(getRowId))
  const run = useBulk(intl, async () => {
    selection.clear()
    await bulk?.onDone()
  })
  const selected = list.rows.filter((row) => selection.has(getRowId(row)))

  const withMenu: DataTableColumn<T>[] = menu
    ? [
        ...columns,
        {
          id: 'menu',
          phone: 'actions',
          enableSorting: false,
          header: () => <span className="sr-only">{intl.formatMessage(messages.actions)}</span>,
          cell: ({ row }) => {
            const items = menu(row.original, run.perform)
            if (Children.toArray(items).length === 0) return null
            return (
              <RowActions>
                <ResponsiveMenu label={intl.formatMessage(messages.menu, { name: rowName(row.original) })}>
                  {items}
                </ResponsiveMenu>
              </RowActions>
            )
          },
        },
      ]
    : columns

  const filtered = filters?.active ? (
    <EmptyState
      title={filters.title}
      {...(filters.description === undefined ? {} : { description: filters.description })}
      onClearFilters={filters.onClear}
    />
  ) : null
  const failures = run.run ? failuresOf(intl, run.run) : []

  return (
    <div className="flex flex-col">
      {run.run ? (
        // The outcome, kept until dismissed; the bulk bar's status says it once.
        <div className="mb-3 flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm">
          <p className="font-medium">{summaryOf(intl, run.run)}</p>
          {failures.length > 0 ? (
            <ul aria-label={intl.formatMessage(im.notDone)} className="list-disc ps-5 text-muted-foreground">
              {failures.map((f) => (
                <li key={f.id}>{f.text}</li>
              ))}
            </ul>
          ) : null}
          <div>
            <Button variant="outline" size="sm" onClick={run.dismiss}>
              {intl.formatMessage(im.dismiss)}
            </Button>
          </div>
        </div>
      ) : null}
      <DataTable
        caption={caption}
        columns={withMenu}
        rows={list.rows}
        getRowId={getRowId}
        {...(bulk
          ? {
              selectRowLabel: (row: T) => intl.formatMessage(imv.selectItem, { name: rowName(row) }),
              selectAllLabel: intl.formatMessage(messages.selectAll, { noun }),
              selectMode: true,
              selection: selection.map,
              onSelectionChange: selection.setMap,
            }
          : {})}
        {...(list.more ? { more: list.more } : {})}
        {...(note === undefined ? {} : { note })}
        {...(bulk ? { footer: { total } } : {})}
        {...(rowState ? { rowState } : {})}
        state={list.state}
        {...(list.error ? { error: list.error } : {})}
        empty={filtered ?? empty}
      />
      {bulk ? (
        <BulkBar
          count={selected.length}
          onClear={selection.clear}
          status={run.run ? summaryOf(intl, run.run) : undefined}
        >
          {bulk.actions({
            selected,
            busy: run.busy,
            perform: run.perform,
            nameOf: rowName,
          })}
        </BulkBar>
      ) : null}
    </div>
  )
}

export interface SubjectCellProps {
  memoId: string
  subject: string | null | undefined
  /** The second line: "M-2026-00042 · Round 2". */
  detail?: ReactNode
  /** A chip after the second line: "Acting for …", "Shared", "Claimed by you". */
  note?: ReactNode
  /** Not read since it changed (design §8, from E05): a dot, a semibold subject and "Unread: " in the link's name. */
  unread?: boolean | undefined
  /**
   * The person may no longer read the memo: a lock and "Restricted memo" with [reason] under it (by default the
   * clearance sentence), and [badge] beside it; no link, but the row stays selectable for Claim and Release.
   */
  restricted?: { reason?: ReactNode; badge?: ReactNode } | false | undefined
  /** History state for the memo's page (the queue E05 reads, design §6). */
  state?: HistoryState
}

/**
 * The Memo column's cell (design §4.2): the subject as the memo's link (the whole row opens through it), the second
 * line, the unread marker, or the restricted row. The link truncates within its own box, so the box ends where the
 * words are cut and never reaches under the cells beside it (target spacing, WCAG 2.5.8).
 */
export function SubjectCell({ memoId, subject, detail, note, unread, restricted, state }: SubjectCellProps) {
  const intl = useIntl()
  const second =
    detail !== undefined || note !== undefined ? (
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
        {detail}
        {note}
      </div>
    ) : null
  if (restricted) {
    return (
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-1.5 font-medium text-text-3">
          <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          {intl.formatMessage(memoTitles.restricted)}
          {restricted.badge}
        </div>
        <div className="text-xs text-muted-foreground">
          {restricted.reason ?? intl.formatMessage(mm.restrictedHint)}
        </div>
      </div>
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center">
        {unread ? <span aria-hidden="true" className="me-1.5 size-[7px] shrink-0 rounded-full bg-primary" /> : null}
        <Link
          to="/memos/$memoId"
          params={{ memoId }}
          {...(state ? { state } : {})}
          // The marker in words, before the subject (colour is never the only signal).
          {...(unread ? { 'aria-label': intl.formatMessage(messages.unread, { subject: subject ?? '' }) } : {})}
          // The subject's own direction, so a cut English subject in Arabic keeps its start (aligned as the page).
          dir="auto"
          className={cn(
            'min-w-0 truncate text-foreground [text-align:match-parent] underline-offset-4 hover:underline',
            unread ? 'font-semibold' : 'font-medium',
          )}
        >
          {subject}
        </Link>
      </div>
      {second}
    </div>
  )
}
