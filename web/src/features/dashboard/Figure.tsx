import { useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'

/**
 * A figure of Memo reports (flow K; feature updates round 2, item 36): its title is a question, the line under it the
 * answer, then the bars or the table behind it. The answer describes the figure, so a screen reader never needs the
 * bars.
 */
export function Figure({ title, answer, children }: { title: string; answer: string; children?: ReactNode }) {
  const id = useId()
  return (
    <figure
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-answer`}
      className="flex min-w-0 flex-col gap-4 rounded-[10px] border bg-card px-4 py-3.5"
    >
      <figcaption className="flex flex-col gap-0.5">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {title}
        </h2>
        <p id={`${id}-answer`} className="text-sm text-muted-foreground">
          {answer}
        </p>
      </figcaption>
      {children}
    </figure>
  )
}

/** A plain data table for a figure: a caption, column headers and the first cell of each row as its header. */
export function DataTableOf({
  caption,
  columns,
  rows,
}: {
  caption: string
  columns: string[]
  rows: { key: string; cells: (ReactNode | number)[] }[]
}) {
  const intl = useIntl()
  // The kit's Table parts (owner feedback 2026-12-19): the figure's card is the table's card.
  return (
    <Table>
      <caption className="sr-only">{caption}</caption>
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
