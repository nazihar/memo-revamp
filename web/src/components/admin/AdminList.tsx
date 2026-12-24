// The admin list (redesign E07 T1, Rules §9 "Admin lists" and "Empty states"): segmented tabs for the main filter, the
// work pages' search and filter bar (`ListFilters`; feature updates, item 17: the search first, the filters after it, the
// number of results above the table), the table on a card (the kit's DataTable, with its phone cards, footer and Show
// more), a ⋯ menu per row with the destructive item last and in red, and the two empty states (`EmptyState`): what to do
// with its action, and "No … matches." with Clear filters. On phones the tabs are pills, the filters and the ⋯ menu
// bottom sheets. Tabs and bar are optional: the very short lists, Roles and Queues, have neither.
import type { RowData } from '@tanstack/react-table'
import type { LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { DataTable, type DataTableProps } from '@/components/page/DataTable'
import { ListFilters, type CustomFilter, type ListFilter } from '@/components/page/ListFilters'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Count } from '@/components/ui/count'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { adminKitMessages as m, adminKitValues as mv } from './admin-kit-messages'
import { useAdminTabsLook } from './admin-list-utils'

/** Between a tab's name and its count, so the accessible name reads "In use 2". */
const SPACE = ' '

const NONE = [] as const

/**
 * A tab's count chip (the admin list's tabs, an editor's Changes tab): the chip colour with the secondary text colour,
 * as the inbox's and the memo page's counts, so it keeps its contrast on an inactive tab (WCAG 1.4.3). Put a space
 * before it, so the tab's name reads "In use 2".
 */
export function TabCount({ count }: { count: number }) {
  const intl = useIntl()
  return <Count>{intl.formatNumber(count)}</Count>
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
  /**
   * The search field, the bar's first: `label` names it (and the bar), `placeholder` says what it searches and ends with
   * "…" ("Search name or code…"). The words arrive once they rest (300 ms).
   */
  filter?: {
    label: string
    placeholder: string
    value: string
    onValueChange: (value: string) => void
  }
  /** The filters after it, as the work pages' (`ListFilters`): with choices, or with a picker of their own. */
  filters?: readonly ListFilter[]
  custom?: readonly CustomFilter[]
  /** How many rows the words, the filters and the tab find: said above the table while there are any. */
  results?: number | undefined
  /** The list has nothing yet: the empty box with the action that fills it. */
  empty: { title: ReactNode; description?: ReactNode; action?: ReactNode; icon?: LucideIcon }
  /**
   * The tab or filter leaves no row: "No … matches." with Clear filters while the words or a filter are on. With
   * [alsoClear] the button is there for the tab alone too, and clears it as well (Organisations).
   */
  noMatch: { title: ReactNode; description?: ReactNode; alsoClear?: () => void }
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
  filters = NONE,
  custom = NONE,
  results,
  empty,
  noMatch,
  narrowed,
  className,
  ...table
}: AdminListProps<T> & { className?: string }) {
  const intl = useIntl()
  const look = useAdminTabsLook()
  const filtersOn = filters.some((f) => f.value.length > 0) || custom.some((c) => Boolean(c.value))
  const isNarrowed =
    narrowed ??
    (Boolean(filter?.value.trim()) || filtersOn || (tabs !== undefined && tabs.value !== tabs.items[0]?.value))
  // Counted up to empty the words' field, also of words typed a moment ago that have not reached the page yet.
  const [emptied, setEmptied] = useState(0)
  /** Every filter off; the words stay. */
  const clearFilters = () => {
    filters.forEach((f) => {
      f.onChange([])
    })
    custom.forEach((c) => {
      c.onClear()
    })
  }
  const state = table.state ?? 'ready'
  const nothing = state === 'ready' && table.rows.length === 0

  const body = nothing ? (
    isNarrowed ? (
      <EmptyState
        title={noMatch.title}
        description={noMatch.description}
        action={
          filter?.value.trim() || filtersOn || noMatch.alsoClear ? (
            <Button
              variant="outline"
              onClick={() => {
                filter?.onValueChange('')
                setEmptied((n) => n + 1)
                clearFilters()
                noMatch.alsoClear?.()
              }}
            >
              {intl.formatMessage(m.clearFilter)}
            </Button>
          ) : undefined
        }
      />
    ) : (
      <EmptyState {...empty} />
    )
  ) : (
    <DataTable {...table} />
  )

  const tabList = tabs ? (
    <TabsList look={look} aria-label={tabs.label} activateOnFocus={false}>
      {tabs.items.map((tab) => (
        <TabsTrigger key={tab.value} value={tab.value}>
          {tab.label}
          {tab.count === undefined ? null : SPACE}
          {tab.count === undefined ? null : <TabCount count={tab.count} />}
        </TabsTrigger>
      ))}
    </TabsList>
  ) : null
  // A list with nothing yet has nothing to search.
  const bar =
    !(nothing && !isNarrowed) && (filter || filters.length + custom.length > 0) ? (
      <ListFilters
        key={emptied}
        label={filter?.label ?? intl.formatMessage(m.filters)}
        {...(filter
          ? {
              words: filter.value,
              wordsLabel: filter.label,
              placeholder: filter.placeholder,
              onWords: filter.onValueChange,
            }
          : {})}
        filters={filters}
        custom={custom}
        showLabel={
          results === undefined
            ? intl.formatMessage(m.showResults)
            : intl.formatMessage(mv.showCount, { count: results })
        }
        onClear={clearFilters}
      />
    ) : null
  // Always in the page, so a screen reader hears the count change with the filters.
  const found = bar ? (
    <p role="status" className="text-meta text-muted-foreground empty:sr-only">
      {state === 'ready' && results ? intl.formatMessage(mv.results, { count: results }) : null}
    </p>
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
        {tabList}
        {bar}
        {found}
        <TabsContent value={tabs.value}>{body}</TabsContent>
      </Tabs>
    )
  }
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {bar}
      {found}
      {body}
    </div>
  )
}
