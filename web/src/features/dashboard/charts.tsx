import { useCallback, useState, type ReactElement, type ReactNode } from 'react'
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { useLocale } from '@/i18n/LocaleProvider'
import { directionOf } from '@/i18n/locales'
import { cn } from '@/lib/utils'

/*
 * The week-by-week chart of Memo reports (flow K; feature updates round 2, item 36: the page's other charts became
 * plain bars, `bars.tsx`) on Recharts (research E05 R11). Recharts draws SVG and sets styles through the CSSOM only
 * (React style props, `element.style`), which the CSP allows: no inline style attribute, no <style> element, no eval.
 * Colours come from the stylesheet: series wear `currentColor`, set by the series class (`.memo-chart .series-1`,
 * `.series-2` in index.css). Animations are off (reduced motion, stable screenshots). The chart is keyboard reachable
 * (Recharts' accessibility layer: Tab to the chart, arrows move between points) with a tooltip, and the page's "Show as
 * tables" puts the same data in its place. Lines are 2 px, dots 8 px or more with a 2 px ring in the card's colour,
 * labels at the line ends only. In right-to-left languages the time axis runs right to left (reversed, the value axis on
 * the right). The SVG itself is laid out left to right, so SVG text anchors keep their meaning.
 */

/** The width of the chart's box, followed with a ResizeObserver; 0 until measured (and in jsdom). */
function useWidth() {
  const [width, setWidth] = useState(0)
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      setWidth(Math.floor(el.clientWidth))
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])
  return [ref, width] as const
}

function useRtl() {
  return directionOf(useLocale().locale) === 'rtl'
}

/** A line of a tooltip: what it is and its value, already in words. */
export interface TipLine {
  name: string
  value: string
}

interface TooltipEntry {
  name?: string | number
  value?: unknown
  dataKey?: unknown
  payload?: unknown
}

/**
 * The hover and keyboard tooltip, in the card's colours: the point's title and its lines (`tipLabel` and `tip` on the
 * row, already in words).
 */
function TooltipBox({ active, payload }: { active?: boolean; payload?: readonly TooltipEntry[] }) {
  const rtl = useRtl()
  const row = payload?.[0]?.payload as { tip?: TipLine[]; tipLabel?: string } | undefined
  if (!active || !row?.tip) return null
  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className="rounded-md border bg-card px-3 py-2 text-xs text-card-foreground shadow-md"
    >
      {row.tipLabel ? <p className="mb-1 font-medium">{row.tipLabel}</p> : null}
      <ul>
        {row.tip.map((line) => (
          <li key={line.name} className="flex justify-between gap-3">
            <span>{line.name}</span>
            <span className="font-medium tabular-nums">{line.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const TONES = { 1: 'series-1', 2: 'series-2' } as const

/**
 * A legend in the page's text colours, each series with its marker (Rules §2: text is never in a series colour; two
 * series or more always have a legend): a short stroke, dashed for the second series as in its chart.
 */
export function ChartLegend({ items, className }: { items: { label: string; series: 1 | 2 }[]; className?: string }) {
  return (
    <ul className={cn('memo-chart flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 24 10" className={cn(TONES[item.series], 'h-2.5 w-6')}>
            <line
              x1="0"
              y1="5"
              x2="24"
              y2="5"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray={item.series === 2 ? '6 4' : undefined}
            />
            <circle cx={12} cy="5" r={4} fill="currentColor" />
          </svg>
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** A week's row of the throughput chart. */
export interface WeekRow {
  label: string
  created: number
  completed: number
  tip: TipLine[]
  tipLabel: string
}

/**
 * Created and completed per week: two 2 px lines (the second dashed, so they differ in more than colour), each labelled
 * at its end with its name and last value, with a dot there.
 */
export function ThroughputChart({
  data,
  title,
  createdName,
  completedName,
  endLabel,
}: {
  data: WeekRow[]
  title: string
  createdName: string
  completedName: string
  /** "Created 9": a series' name and its last value. */
  endLabel: (series: string, value: number) => string
}) {
  const [ref, width] = useWidth()
  const rtl = useRtl()
  const last = data.length - 1
  // The line ends are on the right, or on the left in right-to-left languages (the time axis is reversed there).
  const side = rtl ? -1 : 1
  const end =
    (series: string, below: boolean) =>
    (props: { x?: number | string; y?: number | string; index?: number; value?: unknown }): ReactElement => {
      // Recharts asks for a label at every point; only the last has one.
      if (props.index !== last || typeof props.value !== 'number') return <g />
      return (
        <text
          x={Number(props.x) + side * 10}
          y={Number(props.y) + (below ? 10 : -10)}
          textAnchor={rtl ? 'end' : 'start'}
          dominantBaseline="central"
          className="fill-foreground text-xs"
        >
          {endLabel(series, props.value)}
        </text>
      )
    }
  const endDot =
    (className: string) =>
    (props: { cx?: number; cy?: number; index?: number }): ReactNode => {
      if (props.index !== last || props.cx == null || props.cy == null) return null
      return (
        <circle
          key={`end-${className}`}
          cx={props.cx}
          cy={props.cy}
          r={4}
          strokeWidth={2}
          fill="currentColor"
          className={cn(className, 'stroke-card')}
        />
      )
    }
  // The lower line's label goes under its end and the other's over it, so equal ends do not overlap.
  const completedBelow = (data[last]?.completed ?? 0) <= (data[last]?.created ?? 0)
  const margin = rtl ? { top: 16, right: 8, left: 104, bottom: 0 } : { top: 16, right: 104, left: 8, bottom: 0 }
  return (
    <div ref={ref} dir="ltr" className="memo-chart h-56 w-full">
      {width > 0 ? (
        <LineChart width={width} height={224} data={data} title={title} margin={margin}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} reversed={rtl} interval="preserveStartEnd" minTickGap={16} />
          <YAxis allowDecimals={false} width={32} orientation={rtl ? 'right' : 'left'} />
          <Tooltip content={TooltipBox} />
          <Line
            dataKey="created"
            name={createdName}
            className="series-1"
            stroke="currentColor"
            strokeWidth={2}
            dot={endDot('series-1')}
            activeDot={{ r: 5, fill: 'currentColor', strokeWidth: 2, className: 'series-1 stroke-card' }}
            label={end(createdName, !completedBelow)}
            isAnimationActive={false}
          />
          <Line
            dataKey="completed"
            name={completedName}
            className="series-2"
            stroke="currentColor"
            strokeWidth={2}
            strokeDasharray="6 4"
            dot={endDot('series-2')}
            activeDot={{ r: 5, fill: 'currentColor', strokeWidth: 2, className: 'series-2 stroke-card' }}
            label={end(completedName, completedBelow)}
            isAnimationActive={false}
          />
        </LineChart>
      ) : null}
    </div>
  )
}
