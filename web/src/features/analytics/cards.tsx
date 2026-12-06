import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { DataTableOf } from '@/features/dashboard/Figure'
import { usePhone } from '@/lib/use-media-query'

/** A table's rows: the first cell names the row (its header), the others line up with the columns after the first. */
export interface MeasureRow {
  key: string
  cells: (ReactNode | number)[]
}

/**
 * A table as cards on phones (redesign E09 T11, design §4.7; the `*Phone` analytics boards): a list named like the
 * table, one item per row, its first cell as the title and each other cell on a line of its own with its column's name
 * before it ("Value 86%", "Detail …"). Analytics' own, so E06's dashboard `Figure` is not changed.
 */
export function MeasureCards({
  label,
  columns,
  rows,
}: {
  /** The list's name: the table's caption. */
  label: string
  /** Every column's name; the first names the rows and is not repeated on the cards. */
  columns: string[]
  rows: MeasureRow[]
}) {
  const intl = useIntl()
  return (
    <ul aria-label={label} data-measure-cards="" className="flex flex-col">
      {rows.map((row) => {
        const [title, ...rest] = row.cells
        return (
          <li key={row.key} className="flex flex-col gap-0.5 border-t border-hover py-2.5 first:border-t-0">
            <span className="text-sm font-medium">{title}</span>
            {rest.map((cell, i) => (
              <span key={columns[i + 1] ?? i} className="flex justify-between gap-2 text-[13px]">
                <span className="shrink-0 text-muted-foreground">{columns[i + 1]}</span>
                <span className="min-w-0 text-end tabular-nums">
                  {typeof cell === 'number' ? intl.formatNumber(cell) : cell}
                </span>
              </span>
            ))}
          </li>
        )
      })}
    </ul>
  )
}

/** A figure's data: a table on wide screens, cards on phones (`MeasureCards`). */
export function MeasureTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: MeasureRow[] }) {
  return usePhone() ? (
    <MeasureCards label={caption} columns={columns} rows={rows} />
  ) : (
    <DataTableOf caption={caption} columns={columns} rows={rows} />
  )
}
