import { useCallback, useState, type ReactElement, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, Rectangle, Tooltip, XAxis, YAxis } from 'recharts'
import { useLocale } from '@/i18n/LocaleProvider'
import { directionOf } from '@/i18n/locales'
import { cn } from '@/lib/utils'

/*
 * Charts of the Approvals dashboard (flow K; the forms of redesign E06 §4.3) on Recharts (research E05 R11). Recharts
 * draws SVG and sets styles through the CSSOM only (React style props, `element.style`), which the CSP allows: no inline
 * style attribute, no <style> element, no eval (checked in e2e/smoke/dashboard.spec.ts). Colours come from the
 * stylesheet: series wear `currentColor`, set by the series class (`.memo-chart .series-1`, `.series-2` in index.css, or
 * `text-critical` for overdue, a status and never a series). Animations are off (reduced motion, stable screenshots).
 * Every chart is keyboard reachable (Recharts' accessibility layer: Tab to the chart, arrows move between points) with a
 * tooltip, and named by its figure's summary; "Show as table" puts the same data in its place (Rules §2: every chart has
 * both). Marks follow Rules §2: bars at most 24 px thick, rounded 4 px at the value end only, a 2 px gap between touching
 * segments; lines 2 px; dots 8 px or more with a 2 px ring in the card's colour; labels at bar tips and line ends only.
 * In right-to-left languages the age and time axes run right to left (reversed, the value axis on the right); the
 * horizontal charts keep growing from the left, as their value labels sit at the bar's end. The SVG itself is laid out
 * left to right, so SVG text anchors keep their meaning; the text inside still follows the bidirectional algorithm.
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

const TONES = { 1: 'series-1', 2: 'series-2', critical: 'text-critical' } as const

/**
 * A legend in the page's text colours, each series with its marker (Rules §2: text is never in a series colour; two
 * series or more always have a legend). `line` adds a short stroke, dashed for the second series as in its chart.
 */
export function ChartLegend({
  items,
  className,
}: {
  items: { label: string; series: 1 | 2 | 'critical'; marker: 'circle' | 'square'; line: boolean }[]
  className?: string
}) {
  return (
    <ul className={cn('memo-chart flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <svg
            aria-hidden="true"
            viewBox={item.line ? '0 0 24 10' : '0 0 10 10'}
            className={cn(TONES[item.series], item.line ? 'h-2.5 w-6' : 'size-2.5')}
          >
            {item.line ? (
              <line
                x1="0"
                y1="5"
                x2="24"
                y2="5"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray={item.series === 2 ? '6 4' : undefined}
              />
            ) : null}
            {item.marker === 'circle' ? (
              <circle cx={item.line ? 12 : 5} cy="5" r={item.line ? 4 : 5} fill="currentColor" />
            ) : (
              <rect
                x={item.line ? 8 : 0}
                y={item.line ? 1 : 0}
                width={item.line ? 8 : 10}
                height={item.line ? 8 : 10}
                rx="2"
                fill="currentColor"
              />
            )}
          </svg>
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** An age bucket's bar. */
export interface AgeRow {
  label: string
  count: number
  tip: TipLine[]
  tipLabel: string
}

/** Pending tasks per age bucket: one series, labelled at each bar's tip. */
export function AgeChart({ data, title, seriesName }: { data: AgeRow[]; title: string; seriesName: string }) {
  const [ref, width] = useWidth()
  const rtl = useRtl()
  return (
    <div ref={ref} dir="ltr" className="memo-chart h-48 w-full">
      {width > 0 ? (
        <BarChart
          width={width}
          height={192}
          data={data}
          title={title}
          margin={{ top: 20, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} reversed={rtl} />
          <YAxis allowDecimals={false} width={32} orientation={rtl ? 'right' : 'left'} />
          <Tooltip content={TooltipBox} cursor={false} />
          <Bar
            dataKey="count"
            name={seriesName}
            className="series-1"
            fill="currentColor"
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          >
            <LabelList dataKey="count" position="top" />
          </Bar>
        </BarChart>
      ) : null}
    </div>
  )
}

/** The props Recharts gives a bar's shape. */
interface ShapeProps {
  x?: number
  y?: number
  width?: number
  height?: number
  payload?: unknown
}

/** A person's row of the stacked chart. */
export interface PersonRow {
  name: string
  onTime: number
  overdue: number
  /** "8 (2 overdue)", at the bar's end. */
  label: string
  tip: TipLine[]
  tipLabel: string
}

/**
 * Pending tasks per person, on time and overdue stacked (overdue in `--critical`, named by the legend and the end
 * label). [compact] is the phone's form: each person's name and label on a line over a thinner bar.
 */
export function PersonChart({
  data,
  title,
  onTimeName,
  overdueName,
  compact = false,
}: {
  data: PersonRow[]
  title: string
  onTimeName: string
  overdueName: string
  compact?: boolean
}) {
  const [ref, width] = useWidth()
  const height = data.length * (compact ? 44 : 32) + 28
  const margin = compact ? { top: 20, right: 8, left: 8, bottom: 0 } : { top: 4, right: 104, left: 8, bottom: 0 }
  // The bar's end is rounded on its last segment only, and the overdue segment starts 2 px after the on-time one.
  const onTimeShape = (props: ShapeProps) => {
    const p = props.payload as PersonRow
    return <Rectangle {...props} radius={p.overdue > 0 ? 0 : [0, 4, 4, 0]} />
  }
  const overdueShape = (props: ShapeProps) => {
    const p = props.payload as PersonRow
    const gap = p.onTime > 0 && (props.width ?? 0) > 2 ? 2 : 0
    return <Rectangle {...props} x={(props.x ?? 0) + gap} width={(props.width ?? 0) - gap} radius={[0, 4, 4, 0]} />
  }
  // On a phone the name sits over the bar, at its start, and the label at the plot's end.
  const nameOver = (props: { y?: number | string; index?: number }) => {
    const p = data[props.index ?? -1]
    if (!p) return null
    const y = Number(props.y) - 6
    return (
      <g>
        <text x={margin.left} y={y} className="fill-foreground text-[0.8125rem]">
          {p.name}
        </text>
        <text x={width - margin.right} y={y} textAnchor="end" className="fill-muted-foreground text-xs">
          {p.label}
        </text>
      </g>
    )
  }
  return (
    <div ref={ref} dir="ltr" className="memo-chart w-full">
      {width > 0 ? (
        <BarChart layout="vertical" width={width} height={height} data={data} title={title} margin={margin}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={compact ? 0 : 140} hide={compact} tickLine={false} />
          <Tooltip content={TooltipBox} cursor={false} />
          <Bar
            dataKey="onTime"
            stackId="person"
            name={onTimeName}
            className="series-1"
            fill="currentColor"
            maxBarSize={compact ? 12 : 16}
            shape={onTimeShape}
            isAnimationActive={false}
          >
            {compact ? <LabelList dataKey="name" content={nameOver} /> : null}
          </Bar>
          <Bar
            dataKey="overdue"
            stackId="person"
            name={overdueName}
            className="text-critical"
            fill="currentColor"
            maxBarSize={compact ? 12 : 16}
            shape={overdueShape}
            isAnimationActive={false}
          >
            {compact ? null : <LabelList dataKey="label" position="right" />}
          </Bar>
        </BarChart>
      ) : null}
    </div>
  )
}

/** A memo type's row of the cycle chart. */
export interface CycleRow {
  name: string
  median: number
  p90: number
  /** The P90 in words, past its dot. */
  p90Label: string
  tip: TipLine[]
  tipLabel: string
}

/**
 * Days from submission to decision per memo type, as a dot and a range: the median's dot, a line to the P90's dot ("9 in
 * 10 within"), and the P90 written past it.
 */
export function CycleChart({ data, title, name }: { data: CycleRow[]; title: string; name: string }) {
  const [ref, width] = useWidth()
  const height = data.length * 32 + 28
  const rows = data.map((d) => ({ ...d, range: [d.median, Math.max(d.median, d.p90)] }))
  const shape = (props: ShapeProps) => {
    const p = props.payload as CycleRow
    const x = props.x ?? 0
    const w = props.width ?? 0
    const cy = (props.y ?? 0) + (props.height ?? 0) / 2
    return (
      <g>
        <line x1={x} x2={x + w} y1={cy} y2={cy} strokeWidth={2} className="stroke-border-strong" />
        <circle cx={x} cy={cy} r={5} strokeWidth={2} fill="currentColor" className="series-1 stroke-card" />
        <circle cx={x + w} cy={cy} r={5} strokeWidth={2} fill="currentColor" className="series-2 stroke-card" />
        <text x={x + w + 10} y={cy} dominantBaseline="central" className="fill-muted-foreground text-[0.6875rem]">
          {p.p90Label}
        </text>
      </g>
    )
  }
  return (
    <div ref={ref} dir="ltr" className="memo-chart w-full">
      {width > 0 ? (
        <BarChart
          layout="vertical"
          width={width}
          height={height}
          data={rows}
          title={title}
          margin={{ top: 4, right: 40, left: 8, bottom: 0 }}
        >
          <CartesianGrid horizontal={false} />
          <XAxis type="number" />
          <YAxis type="category" dataKey="name" width={140} tickLine={false} />
          <Tooltip content={TooltipBox} cursor={false} />
          <Bar dataKey="range" name={name} maxBarSize={12} shape={shape} isAnimationActive={false} />
        </BarChart>
      ) : null}
    </div>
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
