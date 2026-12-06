import { cn } from '@/lib/utils'

/*
 * Horizontal bars with their value labels (ADR-0070, flows AU–AW; redesign E09 T11, the CommitteeAnalytics boards), in
 * plain HTML: one series, one hue (`--series-1`, the first series colour of Rules §3), the label in the text colour
 * past the bar's end, a 4 px rounded end and a light track. Widths are set through React's style property (the
 * CSSOM), which the CSP allows; logical sizes, so the bars grow from the inline start in right-to-left languages too.
 * The bars repeat numbers a table already gives in words, so they are hidden from assistive technology; a bar is never
 * the only place a number is.
 */

const share = (value: number, max: number) => (max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100)))

/** One bar and its label, for a table cell beside the cell's number; hidden from assistive technology. */
export function DataBar({
  value,
  max = 100,
  label,
  tall = false,
  className,
}: {
  value: number
  /** The value of a full bar: 100 for a percentage, the largest value for counts. */
  max?: number
  /** The bar's value label, past its end; none when the number sits just beside it in the cell. */
  label?: string
  /** 10 px high, for a figure's chart; 8 px in a table cell. */
  tall?: boolean
  className?: string
}) {
  return (
    <span aria-hidden="true" data-bar="" className={cn('inline-flex w-full min-w-24 items-center gap-2', className)}>
      <span className={cn('memo-bar-track flex-1', tall ? 'h-2.5' : 'h-2')}>
        <span className="memo-bar block h-full" style={{ inlineSize: `${String(share(value, max))}%` }} />
      </span>
      {label ? (
        <span className="min-w-13 shrink-0 text-xs font-medium tabular-nums text-foreground">{label}</span>
      ) : null}
    </span>
  )
}

/**
 * Labelled bars beside a table (a table-first `Figure`'s chart, already hidden there), as the boards draw them: each
 * row its name above its bar, the value label past the bar's end; a row without a value says so in words instead of a
 * bar. The top padding lines the first bar up with the table's first row where they stand side by side.
 */
export function BarList({
  rows,
  max,
}: {
  rows: { key: string; name: string; value: number | null; label: string }[]
  max?: number
}) {
  const top = max ?? Math.max(0, ...rows.map((r) => r.value ?? 0))
  return (
    <ul data-bar-list="" className="flex flex-col gap-2.5 xl:pt-8">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{row.name}</span>
          {row.value === null ? (
            <span className="text-xs text-muted-foreground">{row.label}</span>
          ) : (
            <DataBar value={row.value} max={top} label={row.label} tall />
          )}
        </li>
      ))}
    </ul>
  )
}
