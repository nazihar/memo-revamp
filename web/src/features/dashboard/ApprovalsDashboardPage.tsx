import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape, type MessageDescriptor } from 'react-intl'
import { approvalsDashboardOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ApprovalsDashboard } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { FilterButton, FilterOptions } from '@/components/page/FilterButton'
import { NeedsAttention, type AttentionLine } from '@/components/page/NeedsAttention'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { textLink } from '@/components/ui/link-styles'
import { SimpleBars } from './bars'
import { ChartLegend, ThroughputChart } from './charts'
import { dm, dmv, scopeNamesv } from './dashboard-messages'
import { DataTableOf, Figure } from './Figure'
import { PERIODS, type DashboardSearch, type Weeks } from './dashboard-params'
import { formatDay, periodStart, unitOf, useScopeOptions } from './scope'

const BUCKETS: Partial<Record<string, { label: MessageDescriptor; older: boolean }>> = {
  '0-2': { label: dm.bucket0, older: false },
  '3-5': { label: dm.bucket3, older: false },
  '6-10': { label: dm.bucket6, older: true },
  '10+': { label: dm.bucket10, older: true },
}

/** Sets the address: the scope as chosen (Me written out), the period when it is not the default 12 weeks. */
type Go = (next: DashboardSearch, replace?: boolean) => void

/**
 * `/dashboards/approvals`, Memo reports (flow K, design E05 §6; the layout of feature updates round 2, item 36): for Me
 * or a unit the viewer may see, over the last 4, 12 or 26 weeks. What needs attention comes first (memos overdue, memos
 * waiting long), then four questions, each with its answer and simple bars: who has memos waiting (a unit only), how
 * long they have waited, how long decisions take and whether decisions keep up, with the weeks behind a button. "Show as
 * tables" turns all of them into tables. With no scope in the address the page opens on the viewer's first unit, the one
 * Home's Overdue in your team is about, and on Me otherwise.
 */
export function ApprovalsDashboardPage({ search }: { search: DashboardSearch }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const weeks: Weeks = search.weeks ?? 12
  const scopes = useScopeOptions(intl)
  const firstUnit = search.scope ? undefined : scopes.options.find((o) => unitOf(o.value))?.value
  const go: Go = (next, replace = false) =>
    void navigate({
      to: '/dashboards/approvals',
      search: {
        ...(next.scope ? { scope: next.scope } : {}),
        ...(next.weeks && next.weeks !== 12 ? { weeks: next.weeks } : {}),
      },
      replace,
    })
  // The first unit by default (NOTES "Home and Dashboard"): the address is replaced, so Back does not come back here.
  useEffect(() => {
    if (!search.scope && !scopes.pending && firstUnit) go({ scope: firstUnit, weeks }, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` is rebuilt each render; these say when to move.
  }, [search.scope, scopes.pending, firstUnit, weeks])
  const scope = search.scope ?? (scopes.pending || firstUnit ? undefined : 'me')

  return (
    <section aria-labelledby="dashboard-title">
      <PageHeader
        title={<span id="dashboard-title">{intl.formatMessage(dm.title)}</span>}
        description={intl.formatMessage(dm.lead)}
      />
      {scope ? <Dashboard scope={scope} search={search} weeks={weeks} go={go} /> : <LoadingState />}
    </section>
  )
}

function Dashboard({ scope, search, weeks, go }: { scope: string; search: DashboardSearch; weeks: Weeks; go: Go }) {
  const intl = useIntl()
  const [tables, setTables] = useState(false)
  const dashboard = useQuery({
    ...approvalsDashboardOptions({ query: { scope, from: periodStart(weeks) } }),
    retry: false,
  })
  const { options, teamUnits } = useScopeOptions(intl, dashboard.data?.unit)
  const choices = options.some((o) => o.value === scope)
    ? options
    : [
        ...options,
        { value: scope, label: dashboard.data?.unit?.name ?? intl.formatMessage(scopeNamesv.unit, { number: 1 }) },
      ]
  const forbidden = dashboard.isError && isProblem(dashboard.error) && dashboard.error.status === 403
  const setWeeks = (next: Weeks) => {
    go({ scope: search.scope, weeks: next })
  }
  const periodLabel = (w: Weeks) => intl.formatMessage(dmv.weeks, { count: w })

  // The scope is a filter (owner feedback 2026-12-19): a filter button, its choices the kit's list (with a field to
  // find a unit once there are eight). It always has a value; Clear goes back to the page's default (the first unit, or
  // Me).
  const scopeName = intl.formatMessage(dm.scope)
  const scopeField = (
    <FilterButton
      label={scopeName}
      value={choices.find((o) => o.value === scope)?.label}
      onClear={() => {
        go({ weeks })
      }}
      className="w-72"
      flush
    >
      {(close) => (
        <FilterOptions
          label={scopeName}
          kind="one"
          options={choices}
          value={[scope]}
          onChange={(values) => {
            const next = values[values.length - 1]
            if (next) go({ scope: next, weeks })
            close()
          }}
          none={intl.formatMessage(dm.noScope)}
        />
      )}
    </FilterButton>
  )
  const periodName = intl.formatMessage(dm.period)
  const periodField = (
    <FilterButton
      label={periodName}
      value={periodLabel(weeks)}
      onClear={() => {
        setWeeks(12)
      }}
      className="w-56"
      flush
    >
      {(close) => (
        <FilterOptions
          label={periodName}
          kind="one"
          options={PERIODS.map((w) => ({ value: String(w), label: periodLabel(w) }))}
          value={[String(weeks)]}
          onChange={(values) => {
            setWeeks(PERIODS.find((w) => w === Number(values[values.length - 1])) ?? 12)
            close()
          }}
        />
      )}
    </FilterButton>
  )
  const showing = dashboard.data ? (
    // Said as the figures change; on screen the two buttons say it.
    <p className="sr-only" aria-live="polite">
      {intl.formatMessage(dmv.showing, {
        scope: dashboard.data.unit?.name ?? choices.find((o) => o.value === scope)?.label ?? '',
        from: formatDay(intl, dashboard.data.from),
        to: formatDay(intl, dashboard.data.to),
      })}
    </p>
  ) : null
  const body = dashboard.isPending ? (
    <LoadingState />
  ) : forbidden ? (
    <EmptyState
      title={intl.formatMessage(dm.forbidden)}
      action={
        <Button
          variant="outline"
          onClick={() => {
            go({ scope: 'me', weeks })
          }}
        >
          {intl.formatMessage(dm.showMine)}
        </Button>
      }
    />
  ) : dashboard.isError ? (
    <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
  ) : (
    <Figures data={dashboard.data} weeks={weeks} teamUnitIds={new Set(teamUnits.map((u) => u.id))} tables={tables} />
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {scopeField}
        {periodField}
        <Button
          variant="outline"
          onClick={() => {
            setTables((t) => !t)
          }}
        >
          {intl.formatMessage(tables ? dm.showCharts : dm.showTables)}
        </Button>
      </div>
      {showing}
      {body}
    </div>
  )
}

function Figures({
  data,
  weeks,
  teamUnitIds,
  tables,
}: {
  data: ApprovalsDashboard
  weeks: Weeks
  teamUnitIds: ReadonlySet<string>
  tables: boolean
}) {
  const intl = useIntl()
  const unit = unitOf(data.scope) ?? data.unit?.id
  return (
    <div className="flex flex-col gap-4">
      <NeedsAttention lines={attentionLines(intl, data, unit, teamUnitIds)} />
      {/* Two columns where each figure gets 460 px or more, one on narrower screens. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28.75rem),1fr))] gap-3">
        {unit ? <PersonFigure data={data} table={tables} /> : null}
        <AgeFigure data={data} table={tables} />
        <CycleFigure data={data} table={tables} />
        <FlowFigure data={data} weeks={weeks} table={tables} />
      </div>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(dm.basis)}</p>
    </div>
  )
}

const strong = (chunks: ReactNode[]) => <strong className="font-semibold">{chunks}</strong>

/** What needs attention: the overdue memos (who has the most of them, the list behind them), then those waiting long. */
function attentionLines(
  intl: IntlShape,
  data: ApprovalsDashboard,
  unit: string | undefined,
  teamUnitIds: ReadonlySet<string>,
): AttentionLine[] {
  const lines: AttentionLine[] = []
  if (data.overdue > 0) {
    const [first, second] = [...data.pendingByPerson].sort((a, b) => b.overdue - a.overdue)
    // Only when one person stands out: two with as many each say nothing about where it is stuck.
    const top = first && first.overdue > (second?.overdue ?? 0) ? first : undefined
    const who = top
      ? intl.formatMessage(top.overdue === data.overdue ? dmv.overdueAll : dmv.overdueTop, {
          person: top.person.name,
          count: top.overdue,
        })
      : undefined
    // The team view for a unit the viewer oversees, their own tasks for Me; a unit granted to them has no list.
    const search = !unit
      ? ({ tab: 'tasks', sort: 'due' } as const)
      : teamUnitIds.has(unit)
        ? ({ tab: 'team', unit, status: 'overdue' } as const)
        : undefined
    lines.push({
      key: 'overdue',
      text: (
        <>
          {strong([intl.formatMessage(dmv.overdueLine, { count: data.overdue })])} {who}
        </>
      ),
      link: search ? (
        <Link to="/inbox" search={search} className={textLink}>
          {intl.formatMessage(dm.seeOverdue)}
        </Link>
      ) : undefined,
    })
  }
  const long = data.pendingByAge.find((b) => b.bucket === '10+')?.count ?? 0
  if (long > 0) lines.push({ key: 'long', text: intl.formatMessage(dmv.longLine, { count: long, b: strong }) })
  return lines
}

function PersonFigure({ data, table }: { data: ApprovalsDashboard; table: boolean }) {
  const intl = useIntl()
  const people = [...data.pendingByPerson].sort((a, b) => b.pending - a.pending)
  const title = intl.formatMessage(dm.personTitle)
  const top = people[0]
  const total = people.reduce((sum, p) => sum + p.pending, 0)
  const answer = !top
    ? intl.formatMessage(dm.personNone)
    : people.length === 1
      ? intl.formatMessage(dmv.personAlone, { total, top: top.person.name })
      : intl.formatMessage(dmv.personSummary, { people: people.length, total, top: top.person.name })
  return (
    <Figure title={title} answer={answer}>
      {!top ? null : table ? (
        <DataTableOf
          caption={title}
          columns={[
            intl.formatMessage(dm.colPerson),
            intl.formatMessage(dm.colPending),
            intl.formatMessage(dm.colOverdue),
          ]}
          rows={people.map((p) => ({ key: p.person.id, cells: [p.person.name, p.pending, p.overdue] }))}
        />
      ) : (
        <SimpleBars
          label={title}
          rows={people.map((p) => ({
            key: p.person.id,
            name: p.person.name,
            value: p.pending,
            overdue: p.overdue,
            words: intl.formatMessage(dmv.personWords, { pending: p.pending, overdue: p.overdue }),
          }))}
        />
      )}
    </Figure>
  )
}

function AgeFigure({ data, table }: { data: ApprovalsDashboard; table: boolean }) {
  const intl = useIntl()
  const rows = data.pendingByAge.map((b) => {
    const known = BUCKETS[b.bucket]
    return {
      key: b.bucket,
      name: known ? intl.formatMessage(known.label) : intl.formatMessage(dmv.bucket, { bucket: b.bucket }),
      value: b.count,
      words: intl.formatNumber(b.count),
    }
  })
  const total = rows.reduce((sum, r) => sum + r.value, 0)
  const older = data.pendingByAge.filter((b) => BUCKETS[b.bucket]?.older).reduce((sum, b) => sum + b.count, 0)
  const title = intl.formatMessage(dm.ageTitle)
  const answer =
    total === 0
      ? intl.formatMessage(dm.ageNone)
      : older === 0
        ? intl.formatMessage(dmv.ageAllRecent, { total })
        : older * 2 < total
          ? intl.formatMessage(dmv.ageMostRecent, { older })
          : intl.formatMessage(dmv.ageMostOlder, { older, total })
  return (
    <Figure title={title} answer={answer}>
      {table ? (
        <DataTableOf
          caption={title}
          columns={[intl.formatMessage(dm.colAge), intl.formatMessage(dm.colMemos)]}
          rows={rows.map((r) => ({ key: r.key, cells: [r.name, r.value] }))}
        />
      ) : (
        <SimpleBars label={title} rows={rows} />
      )}
    </Figure>
  )
}

/** Whole days, as people say them: 3.3 is "3 days", a few hours "less than a day". */
const usually = (intl: IntlShape, days: number) => intl.formatMessage(dmv.dayCount, { days: Math.round(days) })
/** The day by which most were decided: rounded up, so "most within 10" is true of 9.5. */
const most = (days: number) => Math.max(1, Math.ceil(days))

function CycleFigure({ data, table }: { data: ApprovalsDashboard; table: boolean }) {
  const intl = useIntl()
  const title = intl.formatMessage(dm.cycleTitle)
  const types = [...data.cycleTimes].sort((a, b) => b.medianDays - a.medianDays)
  const slowest = types[0]
  const answer = slowest
    ? intl.formatMessage(types.length === 1 ? dmv.cycleOne : dmv.cycleSummary, {
        type: slowest.type.name,
        time: usually(intl, slowest.medianDays),
      })
    : intl.formatMessage(dm.cycleNone)
  return (
    <Figure title={title} answer={answer}>
      {!slowest ? null : table ? (
        <DataTableOf
          caption={title}
          columns={[
            intl.formatMessage(dm.colType),
            intl.formatMessage(dm.colDecided),
            intl.formatMessage(dm.colUsually),
            intl.formatMessage(dm.colMost),
          ]}
          rows={types.map((c) => ({
            key: c.type.id,
            cells: [
              c.type.name,
              c.decided,
              usually(intl, c.medianDays),
              intl.formatMessage(dmv.dayCount, { days: most(c.p90Days) }),
            ],
          }))}
        />
      ) : (
        <SimpleBars
          label={title}
          rows={types.map((c) => ({
            key: c.type.id,
            name: c.type.name,
            value: c.medianDays,
            words: intl.formatMessage(dmv.cycleWords, { time: usually(intl, c.medianDays), most: most(c.p90Days) }),
          }))}
        />
      )}
    </Figure>
  )
}

/** Decided at least this share of what came in counts as nearly keeping up. */
const NEARLY = 0.9

function FlowFigure({ data, weeks, table }: { data: ApprovalsDashboard; weeks: Weeks; table: boolean }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  const title = intl.formatMessage(dm.flowTitle)
  const cameIn = intl.formatMessage(dm.cameIn)
  const decided = intl.formatMessage(dm.decided)
  const created = data.throughput.reduce((sum, w) => sum + w.created, 0)
  const completed = data.throughput.reduce((sum, w) => sum + w.completed, 0)
  const answer =
    created + completed === 0
      ? intl.formatMessage(dmv.flowNone, { weeks })
      : intl.formatMessage(
          completed >= created ? dmv.flowYes : completed >= created * NEARLY ? dmv.flowNearly : dmv.flowNo,
          { created, completed, weeks },
        )
  if (table) {
    return (
      <Figure title={title} answer={answer}>
        <DataTableOf
          caption={title}
          columns={[intl.formatMessage(dm.colWeek), cameIn, decided]}
          rows={data.throughput.map((w) => ({ key: w.week, cells: [formatDay(intl, w.week), w.created, w.completed] }))}
        />
      </Figure>
    )
  }
  return (
    <Figure title={title} answer={answer}>
      <SimpleBars
        label={title}
        rows={[
          { key: 'created', name: cameIn, value: created, words: intl.formatNumber(created) },
          { key: 'completed', name: decided, value: completed, words: intl.formatNumber(completed) },
        ]}
      />
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
        }}
      >
        {intl.formatMessage(open ? dm.hideWeeks : dm.seeWeeks)}
      </Button>
      {open ? (
        <div className="flex flex-col gap-2">
          <ChartLegend
            items={[
              { label: cameIn, series: 1 },
              { label: decided, series: 2 },
            ]}
          />
          <ThroughputChart
            data={data.throughput.map((w) => ({
              label: formatDay(intl, w.week, { day: 'numeric', month: 'short' }),
              created: w.created,
              completed: w.completed,
              tipLabel: intl.formatMessage(dmv.weekOf, { week: formatDay(intl, w.week) }),
              tip: [
                { name: cameIn, value: intl.formatNumber(w.created) },
                { name: decided, value: intl.formatNumber(w.completed) },
              ],
            }))}
            title={answer}
            createdName={cameIn}
            completedName={decided}
            endLabel={(series, value) =>
              intl.formatMessage(dmv.seriesValue, { series, value: intl.formatNumber(value) })
            }
          />
        </div>
      ) : null}
    </Figure>
  )
}
