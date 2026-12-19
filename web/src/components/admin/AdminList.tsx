// The admin list (redesign E07 T1, Rules §9 "Admin lists" and "Empty states"): segmented tabs for the main filter, the
// search field, the table on a card (the kit's DataTable, with its phone cards, footer and Show more), a ⋯ menu
// per row with the destructive item last and in red, and the two empty states: a dashed box that says what to do and
// offers the action, and "No … matches." with Clear the filter. On phones the tabs are pills and the ⋯ menu a bottom
// sheet (ResponsiveMenu). Tabs and filter are optional: Roles, Queues and Distribution lists have neither.
import type { RowData } from '@tanstack/react-table'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { DataTable, type DataTableProps } from '@/components/page/DataTable'
import { ClearFilters } from '@/components/page/FilterButton'
import { RowActions } from '@/components/page/RowActions'
import { Button } from '@/components/ui/button'
import { Count } from '@/components/ui/count'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { SearchField } from '@/components/ui/search-field'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { adminKitMessages as m, adminKitValues as mv } from './admin-kit-messages'
import { useAdminTabsLook } from './admin-list-utils'

/** Between a tab's name and its count, so the accessible name reads "In use 2". */
const SPACE = ' '

/**
 * A tab's count chip (the admin list's tabs, an editor's Changes tab): the chip colour with the secondary text colour,
 * as the inbox's and the memo page's counts, so it keeps its contrast on an inactive tab (WCAG 1.4.3). Put a space
 * before it, so the tab's name reads "In use 2".
 */
export function TabCount({ count }: { count: number }) {
  const intl = useIntl()
  return <Count>{intl.formatNumber(count)}</Count>
}

/** The dashed box of an empty admin list (Rules §9): what happened, what to do, and the one action that fixes it. */
export function AdminEmpty({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="admin-empty"
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong px-6 py-10 text-center',
        className,
      )}
    >
      <p className="text-base font-medium">{title}</p>
      {description ? <p className="max-w-prose text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}

export interface RowAction {
  label: string
  onSelect: () => void
  /** One line under the label (Rules §6: secondary actions each with a one-line hint). */
  hint?: string
  /** The action that ends or removes something: always last, in red, after a separator (Rules §9). */
  destructive?: boolean
}

/** A row's ⋯ menu at the row's end, named "Actions for {name}": a menu on desktop, a bottom sheet on phones. Nothing when empty. */
export function RowMenu({ name, actions }: { name: string; actions: readonly RowAction[] }) {
  const intl = useIntl()
  if (actions.length === 0) return null
  const plain = actions.filter((a) => !a.destructive)
  const ending = actions.filter((a) => a.destructive)
  const item = (action: RowAction) => (
    <ResponsiveMenuItem key={action.label} destructive={action.destructive ?? false} onSelect={action.onSelect}>
      {action.hint ? (
        <span className="flex flex-col items-start text-start">
          <span>{action.label}</span>
          <span className="text-xs font-normal text-muted-foreground">{action.hint}</span>
        </span>
      ) : (
        action.label
      )}
    </ResponsiveMenuItem>
  )
  return (
    <RowActions>
      <ResponsiveMenu label={intl.formatMessage(mv.rowMenu, { name })}>
        {plain.map(item)}
        {plain.length > 0 && ending.length > 0 ? <ResponsiveMenuSeparator /> : null}
        {ending.map(item)}
      </ResponsiveMenu>
    </RowActions>
  )
}

export interface AdminListTab {
  value: string
  label: string
  /** Only when the server (or the whole list in the browser) gives the number (Rules §6). */
  count?: number | undefined
}

export interface AdminListProps<T extends RowData> extends Omit<DataTableProps<T>, 'empty'> {
  /** The main filter as segmented tabs (pills on phones). The table sits in the chosen tab's panel. */
  tabs?: {
    label: string
    items: readonly AdminListTab[]
    value: string
    onValueChange: (value: string) => void
  }
  /** The search field: `label` names it, `placeholder` says what it searches and ends with "…" ("Search name or code…"). */
  filter?: {
    label: string
    placeholder: string
    value: string
    onValueChange: (value: string) => void
  }
  /** More controls at the end of the toolbar (a facet filter). */
  toolbar?: ReactNode
  /** The toolbar's filters are on: "Clear filters" after them, which [onClear]s them (and the words). */
  clear?: { active: boolean; onClear: () => void }
  /** The list has nothing yet: the dashed box with the action that fills it. */
  empty: { title: ReactNode; description?: ReactNode; action?: ReactNode }
  /**
   * The tab or filter leaves no row: "No … matches." with Clear the filter while the filter has text, or [action] in its
   * place (Organisations' Show all, which clears the tab as well).
   */
  noMatch: { title: ReactNode; description?: ReactNode; action?: ReactNode }
  /**
   * Whether a tab or the filter narrows the list, which tells "no match" from "nothing yet". By default: the filter
   * has text or a tab other than the first is chosen.
   */
  narrowed?: boolean
}

/** An admin page's list (Rules §9). The page filters the rows (`matchesFilter`) or asks the server. */
export function AdminList<T extends RowData>({
  tabs,
  filter,
  toolbar,
  clear,
  empty,
  noMatch,
  narrowed,
  className,
  ...table
}: AdminListProps<T> & { className?: string }) {
  const intl = useIntl()
  const look = useAdminTabsLook()
  const isNarrowed =
    narrowed ?? (Boolean(filter?.value.trim()) || (tabs !== undefined && tabs.value !== tabs.items[0]?.value))
  const state = table.state ?? 'ready'
  const nothing = state === 'ready' && table.rows.length === 0

  const body = nothing ? (
    isNarrowed ? (
      <AdminEmpty
        title={noMatch.title}
        description={noMatch.description}
        action={
          noMatch.action ??
          (filter?.value.trim() || clear?.active ? (
            <Button
              variant="outline"
              onClick={() => {
                filter?.onValueChange('')
                clear?.onClear()
              }}
            >
              {intl.formatMessage(m.clearFilter)}
            </Button>
          ) : undefined)
        }
      />
    ) : (
      <AdminEmpty title={empty.title} description={empty.description} action={empty.action} />
    )
  ) : (
    <DataTable {...table} />
  )

  const filterField = filter ? (
    <SearchField
      aria-label={filter.label}
      placeholder={filter.placeholder}
      value={filter.value}
      onChange={(e) => {
        filter.onValueChange(e.target.value)
      }}
    />
  ) : null

  const bar =
    tabs || filter || toolbar ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:flex-col max-sm:items-stretch">
        {tabs ? (
          <TabsList look={look} aria-label={tabs.label} activateOnFocus={false}>
            {tabs.items.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
                {tab.count === undefined ? null : SPACE}
                {tab.count === undefined ? null : <TabCount count={tab.count} />}
              </TabsTrigger>
            ))}
          </TabsList>
        ) : null}
        {filterField || toolbar ? (
          <div className="flex flex-wrap items-center gap-2 sm:ms-auto max-sm:w-full">
            {filterField}
            {toolbar}
            {clear?.active ? <ClearFilters onClear={clear.onClear} /> : null}
          </div>
        ) : null}
      </div>
    ) : null

  if (tabs) {
    return (
      <Tabs
        value={tabs.value}
        onValueChange={(value) => {
          tabs.onValueChange(String(value))
        }}
        className={cn('gap-3', className)}
      >
        {bar}
        <TabsContent value={tabs.value}>{body}</TabsContent>
      </Tabs>
    )
  }
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {bar}
      {body}
    </div>
  )
}
