import { cn } from '@/lib/utils'

/*
 * The simple bars of Memo reports (feature updates round 2, item 36): a name, a bar and its value in words, one row
 * each. The words carry everything the bar shows, the overdue part included, so the bars are hidden from assistive
 * technology and colour never stands alone. Widths are set through React's style property (the CSSOM), which the CSP
 * allows, and are logical, so the bars grow from the inline start in right-to-left languages.
 */

export interface BarRow {
  key: string
  name: string
  value: number
  /** The part of [value] drawn in red, after the rest: how many are overdue. */
  overdue?: number
  /** The value in words: "11, 4 overdue". */
  words: string
}

const percent = (value: number, max: number) => `${String(max <= 0 ? 0 : (value / max) * 100)}%`

/** [label] names the list. On a phone the name and the words sit over a full-width bar. */
export function SimpleBars({ label, rows }: { label: string; rows: readonly BarRow[] }) {
  const max = Math.max(0, ...rows.map((r) => r.value))
  return (
    <ul aria-label={label} className="flex flex-col gap-3 sm:gap-2.5">
      {rows.map((r) => {
        const overdue = r.overdue ?? 0
        const rest = r.value - overdue
        return (
          <li
            key={r.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[8.5rem_minmax(0,1fr)_9.5rem]"
          >
            <span className="break-words">{r.name}</span>
            <span
              aria-hidden="true"
              data-bar=""
              className="order-last col-span-2 flex h-2.5 gap-0.5 sm:order-none sm:col-span-1"
            >
              {rest > 0 ? (
                <span
                  className={cn('memo-bar block h-full', overdue > 0 && 'rounded-none')}
                  style={{ inlineSize: percent(rest, max) }}
                />
              ) : null}
              {overdue > 0 ? (
                <span
                  data-overdue=""
                  className="memo-bar memo-bar-overdue block h-full"
                  style={{ inlineSize: percent(overdue, max) }}
                />
              ) : null}
            </span>
            <span className="text-end tabular-nums sm:text-start">{r.words}</span>
          </li>
        )
      })}
    </ul>
  )
}
