import { useId, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { dm } from './dashboard-messages'

/**
 * A figure (flow K; Phase 4 E08 flows AU–AW): a `<figure>` named by its title and described by a one-line summary.
 *
 * - **Chart first** (the default, the Approvals dashboard, redesign E06 §4.3): a card whose caption is the title, a
 *   sub-line ([basis]: what is counted, or the legend) and "Show as table", which puts the table in the chart's place
 *   and becomes "Show as chart". The summary sentence sits under the chart and describes the figure, so a screen reader
 *   never needs the chart. A figure without a chart shows its table, if any, with no button.
 * - **Table first** (`tableFirst`, committee analytics, ADR-0070): the summary sentence, the table visible by default,
 *   and the chart beside it (below it on narrow screens). The chart repeats the table, so it is hidden from the
 *   accessibility tree: a screen reader reads the sentence and the table, never the bars as well. Draw horizontal bars
 *   with value labels (`analytics/bars`), never lines, pies or donuts.
 *
 * [basis] says what the figure counts ("Based on 46 decisions you can see in full"); [link] leads to the list behind
 * the figure's numbers (design E08 §2.6). Both sit inside the figure, so they are read with it.
 */
export function Figure({
  title,
  summary,
  table,
  children,
  className,
  tableFirst = false,
  basis,
  controls,
  notes,
  link,
  headingLevel = 2,
  id: anchor,
}: {
  title: string
  summary: string
  /** The figure's data; absent for a single number. */
  table?: ReactNode
  children?: ReactNode
  className?: string
  /** The table is the figure: visible by default, with the chart beside it, hidden from assistive technology. */
  tableFirst?: boolean
  /** What the figure counts, under the title (chart first) or the summary (table first). */
  basis?: ReactNode
  /** Controls that change how the table reads (a toggle), between the caption and the table. */
  controls?: ReactNode
  /** Words after the table (a breakdown in one line). */
  notes?: ReactNode
  /** The list behind the figure's numbers. */
  link?: ReactNode
  /** The title's heading level: 2 on a page of figures, 3 inside a titled section. */
  headingLevel?: 2 | 3
  /** The figure's element id, for a link to it from another page (`#timing`). */
  id?: string
}) {
  const id = useId()
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const labelled = {
    id: anchor,
    tabIndex: anchor ? -1 : undefined,
    'aria-labelledby': `${id}-title`,
    'aria-describedby': `${id}-summary`,
  }
  const after = (
    <>
      {notes}
      {link ? <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">{link}</div> : null}
    </>
  )
  if (!tableFirst) {
    return (
      <ChartFirst
        {...labelled}
        ids={id}
        className={cn(anchor && 'scroll-mt-20 focus:outline-none', className)}
        heading={
          <Heading id={`${id}-title`} className="text-sm font-semibold">
            {title}
          </Heading>
        }
        summary={summary}
        basis={basis}
        controls={controls}
        table={table}
        after={after}
      >
        {children}
      </ChartFirst>
    )
  }
  return (
    <figure
      {...labelled}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-md border bg-card p-4',
        anchor && 'scroll-mt-20 focus:outline-none',
        className,
      )}
    >
      <figcaption className="flex flex-col gap-1">
        <Heading id={`${id}-title`} className="text-base font-semibold">
          {title}
        </Heading>
        <p id={`${id}-summary`} className="text-sm">
          {summary}
        </p>
        {basis ? <p className="text-sm text-muted-foreground">{basis}</p> : null}
      </figcaption>
      {controls}
      <div className={cn('grid min-w-0 gap-4', children ? 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : undefined)}>
        {table ? <div className="min-w-0">{table}</div> : null}
        {children ? (
          <div aria-hidden="true" data-figure-chart="" className="min-w-0">
            {children}
          </div>
        ) : null}
      </div>
      {after}
    </figure>
  )
}

/** The chart-first card (the Approvals dashboard's board): caption and toggle, the chart or its table, the summary. */
function ChartFirst({
  ids,
  heading,
  summary,
  basis,
  controls,
  table,
  after,
  children,
  className,
  ...labelled
}: {
  ids: string
  heading: ReactNode
  summary: string
  basis?: ReactNode
  controls?: ReactNode
  table?: ReactNode
  after: ReactNode
  children?: ReactNode
  className?: string
  id?: string
  tabIndex?: number
  'aria-labelledby': string
  'aria-describedby': string
}) {
  const intl = useIntl()
  const [tableShown, setTableShown] = useState(false)
  const toggles = table != null && children != null
  const body = children == null ? table : tableShown ? table : children
  return (
    <figure
      {...labelled}
      data-table-shown={toggles && tableShown ? '' : undefined}
      className={cn('flex min-w-0 flex-col gap-3 rounded-[10px] border bg-card px-4 py-3.5', className)}
    >
      <figcaption className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          {heading}
          {basis ? <div className="text-xs text-muted-foreground">{basis}</div> : null}
        </div>
        {toggles ? (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            aria-controls={`${ids}-body`}
            onClick={() => {
              setTableShown((shown) => !shown)
            }}
          >
            {intl.formatMessage(tableShown ? dm.showChart : dm.showTable)}
          </Button>
        ) : null}
      </figcaption>
      {controls}
      {body != null ? (
        <div id={`${ids}-body`} className="min-w-0">
          {body}
        </div>
      ) : null}
      <p id={`${ids}-summary`} className="text-xs text-muted-foreground">
        {summary}
      </p>
      {after}
    </figure>
  )
}

/** A plain data table for a figure: a caption, column headers and the first cell of each row as its header. */
export function DataTableOf({
  caption,
  columns,
  rows,
  captionVisible = false,
}: {
  caption: string
  columns: string[]
  rows: { key: string; cells: (ReactNode | number)[] }[]
  /** Show the caption (a table-first figure whose table is not named by the figure's title alone). */
  captionVisible?: boolean
}) {
  const intl = useIntl()
  // The kit's Table parts (owner feedback 2026-12-19): the figure's card is the table's card.
  return (
    <Table>
      <caption className={captionVisible ? 'mb-1 text-start text-sm font-medium' : 'sr-only'}>{caption}</caption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((c, i) => (
            <TableHead key={c} scope="col" className={i === 0 ? undefined : 'text-end'}>
              {c}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            {row.cells.map((cell, i) =>
              i === 0 ? (
                <TableRowHead key={i} className="font-normal">
                  {cell}
                </TableRowHead>
              ) : (
                <TableCell key={i} className="text-end tabular-nums">
                  {typeof cell === 'number' ? intl.formatNumber(cell) : cell}
                </TableCell>
              ),
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
