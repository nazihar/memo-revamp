import { Link, type LinkProps } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** One figure of a `FigureRow`: what it counts, the figure in the organisation's digits, and a line under it. */
export interface Figure {
  key: string
  label: string
  /** Already formatted (`intl.formatNumber`), or words such as "3 days"; left out while it is on its way. */
  value?: string | undefined
  sub?: string | undefined
  /** `danger` turns the line under the figure red ("2 overdue"); its words say the same. */
  tone?: 'danger' | undefined
  /** Where the figure is explained: its list or report. Without one it is plain text. */
  link?: LinkProps | undefined
}

const COLUMNS: Record<number, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
}

/** The hairlines between the cells are the grid's own ground, showing through 1 px gaps. */
const FRAME = 'grid gap-px overflow-hidden rounded-[10px] border bg-border text-card-foreground'

/**
 * A few figures in one box (feature updates, items 37 and 38: Home and the admin overview), up to four, side by side
 * with a hairline between them; each opens its list or report. On phones two by two (`grid`), or one per line with the
 * figure at the end (`rows`). [label] names the group for screen readers.
 */
export function FigureRow({
  label,
  figures,
  phone = 'grid',
}: {
  label: string
  figures: Figure[]
  phone?: 'grid' | 'rows'
}) {
  return (
    <ul aria-label={label} className={cn(FRAME, phone === 'grid' && 'grid-cols-2', COLUMNS[figures.length])}>
      {figures.map((figure) => (
        <li key={figure.key} className="flex min-w-0 bg-card">
          <Cell figure={figure} rows={phone === 'rows'} />
        </li>
      ))}
    </ul>
  )
}

function Cell({ figure, rows }: { figure: Figure; rows: boolean }) {
  const id = `figure-${figure.key}`
  const className = cn(
    'min-w-0 flex-1 px-4 py-3.5',
    rows
      ? 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:flex sm:flex-col sm:items-start sm:gap-0.5'
      : 'flex flex-col gap-0.5',
  )
  const parts: ReactNode = (
    <>
      <span id={`${id}-l`} className="text-meta text-muted-foreground">
        {figure.label}
      </span>
      <span
        id={`${id}-v`}
        className={cn('text-figure font-semibold tabular-nums', rows && 'max-sm:col-start-2 max-sm:row-span-2')}
      >
        {figure.value ?? <Skeleton className="my-1 h-7 w-10" />}
      </span>
      {figure.value === undefined ? <Skeleton className="h-3 w-20" /> : null}
      {figure.sub ? (
        <span
          id={`${id}-s`}
          className={cn(
            'text-xs',
            rows && 'max-sm:col-start-1 max-sm:row-start-2',
            figure.tone === 'danger' ? 'font-medium text-status-danger-fg' : 'text-muted-foreground',
          )}
        >
          {figure.sub}
        </span>
      ) : null}
    </>
  )
  if (!figure.link) return <div className={className}>{parts}</div>
  return (
    <Link
      {...figure.link}
      // Read apart: "Waiting for you 16 2 overdue".
      aria-labelledby={[`${id}-l`, `${id}-v`, ...(figure.sub ? [`${id}-s`] : [])].join(' ')}
      className={cn(
        className,
        'hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
      )}
    >
      {parts}
    </Link>
  )
}

/** The row's placeholder while its reads are on their way: [count] cells of the same height. */
export function FigureRowSkeleton({ count, loading }: { count: number; loading: string }) {
  return (
    <div className={cn(FRAME, 'grid-cols-2', COLUMNS[count])}>
      <span className="sr-only">{loading}</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-1.5 bg-card px-4 py-3.5">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-7 w-10" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ))}
    </div>
  )
}
