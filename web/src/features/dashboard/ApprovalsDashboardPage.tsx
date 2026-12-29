import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { AlertCircle, ArrowRight } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useIntl, type IntlShape, type MessageDescriptor } from 'react-intl'
import { approvalsDashboardOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ApprovalsDashboard } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { FilterButton, FilterOptions } from '@/components/page/FilterButton'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { SimpleSelect } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePhone } from '@/lib/use-media-query'
import { AgeChart, ChartLegend, CycleChart, PersonChart, ThroughputChart } from './charts'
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
 * `/dashboards/approvals` (flow K, design E05 §6; the board's layout, redesign E06 §4.3): for Me or a unit the viewer
 * may see, over the last 4, 12 or 26 weeks, four tiles (pending now, overdue, decided, created) and four figures in two
 * columns (pending by age, pending by person for a unit, cycle time per memo type, throughput per week). With no scope
 * in the address the page opens on the viewer's first unit, the one Home's Overdue in your team is about, and on Me otherwise.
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
  const phone = usePhone()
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
  const showing = dashboard.data ? (
    <p className="text-meta text-muted-foreground" aria-live="polite">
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
    <Figures data={dashboard.data} weeks={weeks} teamUnitIds={new Set(teamUnits.map((u) => u.id))} phone={phone} />
  )

  // Phones: the scope's filter button and the period's field side by side (DashboardPhone), the Showing line under them.
  if (phone) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          {scopeField}
          <div className="flex min-w-40 flex-1 flex-col gap-1.5">
            <label htmlFor="dashboard-period" className="text-meta text-muted-foreground">
              {intl.formatMessage(dm.period)}
            </label>
            <SimpleSelect
              id="dashboard-period"
              className="w-full"
              value={String(weeks)}
              onValueChange={(next) => {
                setWeeks(PERIODS.find((w) => w === Number(next)) ?? 12)
              }}
              options={PERIODS.map((w) => ({ value: String(w), label: periodLabel(w) }))}
            />
          </div>
        </div>
        {showing}
        {body}
      </div>
    )
  }
  // Desktop: one row of filters, the period as segmented tabs, each an address (Rules §6), over the figures.
  return (
    <Tabs
      value={String(weeks)}
      onValueChange={(next: string) => {
        setWeeks(PERIODS.find((w) => w === Number(next)) ?? 12)
      }}
      className="gap-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {scopeField}
        <TabsList look="segmented" aria-label={intl.formatMessage(dm.period)} activateOnFocus={false}>
          {PERIODS.map((w) => (
            <TabsTrigger key={w} value={String(w)}>
              {periodLabel(w)}
            </TabsTrigger>
          ))}
        </TabsList>
        {showing}
      </div>
      <TabsContent value={String(weeks)}>{body}</TabsContent>
    </Tabs>
  )
}

function Figures({
  data,
  weeks,
  teamUnitIds,
  phone,
}: {
  data: ApprovalsDashboard
  weeks: Weeks
  teamUnitIds: ReadonlySet<string>
  phone: boolean
}) {
  const unit = unitOf(data.scope) ?? data.unit?.id
  return (
    <div className="flex flex-col gap-3">
      <Tiles data={data} weeks={weeks} unit={unit} teamUnitIds={teamUnitIds} />
      {/* Two columns where each figure gets 460 px or more (the board), one on narrower screens. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28.75rem),1fr))] gap-3">
        <AgeFigure data={data} />
        {unit ? <PersonFigure data={data} compact={phone} /> : null}
        <CycleFigure data={data} />
        <ThroughputFigure data={data} weeks={weeks} />
      </div>
    </div>
  )
}

/** The headline numbers: pending now, overdue (with the list behind it), decided and created in the period. */
function Tiles({
  data,
  weeks,
  unit,
  teamUnitIds,
}: {
  data: ApprovalsDashboard
  weeks: Weeks
  unit?: string
  teamUnitIds: ReadonlySet<string>
}) {
  const intl = useIntl()
  const pending = data.pendingByAge.reduce((sum, b) => sum + b.count, 0)
  const decided = data.throughput.reduce((sum, w) => sum + w.completed, 0)
  const created = data.throughput.reduce((sum, w) => sum + w.created, 0)
  const period = intl.formatMessage(dmv.inPeriod, { weeks })
  const more = created - decided
  const createdSub =
    more > 0
      ? intl.formatMessage(dmv.createdMore, { period, count: more })
      : more < 0
        ? intl.formatMessage(dmv.createdFewer, { period, count: -more })
        : intl.formatMessage(dmv.createdSame, { period })
  // The list behind the number: the team view for a unit the viewer oversees, else their own tasks by due time.
  const viewList = (search: { tab: 'team'; unit: string; status: 'overdue' } | { tab: 'tasks'; sort: 'due' }) => (
    <Link
      to="/inbox"
      search={search}
      className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline touch:min-h-11"
    >
      {intl.formatMessage(dm.viewList)}
      <ArrowRight aria-hidden="true" className="size-3.5 rtl:rotate-180" />
    </Link>
  )
  const overdueSub =
    unit && teamUnitIds.has(unit)
      ? viewList({ tab: 'team', unit, status: 'overdue' })
      : !unit
        ? viewList({ tab: 'tasks', sort: 'due' })
        : intl.formatMessage(dmv.overdueSub, { count: data.overdue })
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] sm:gap-3">
      <Tile
        term={intl.formatMessage(dm.tilePending)}
        value={pending}
        sub={intl.formatMessage(dmv.pendingSub, { count: pending })}
      />
      <Tile
        term={
          <>
            <AlertCircle aria-hidden="true" className="size-3.5 shrink-0 text-critical" />
            {intl.formatMessage(dm.overdueTitle)}
          </>
        }
        value={data.overdue}
        sub={overdueSub}
      />
      <Tile term={intl.formatMessage(dm.tileDecided)} value={decided} sub={period} />
      <Tile term={intl.formatMessage(dm.tileCreated)} value={created} sub={createdSub} />
    </dl>
  )
}

function Tile({ term, value, sub }: { term: ReactNode; value: number; sub: ReactNode }) {
  const intl = useIntl()
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[10px] border bg-card p-3 sm:gap-1 sm:px-4 sm:py-3.5">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-meta">{term}</dt>
      <dd className="text-2xl font-semibold tabular-nums sm:text-figure">{intl.formatNumber(value)}</dd>
      <dd className="text-xs text-muted-foreground">{sub}</dd>
    </div>
  )
}

function AgeFigure({ data }: { data: ApprovalsDashboard }) {
  const intl = useIntl()
  const tasks = intl.formatMessage(dm.colTasks)
  const rows = data.pendingByAge.map((b) => {
    const known = BUCKETS[b.bucket]
    const label = known ? intl.formatMessage(known.label) : intl.formatMessage(dmv.bucket, { bucket: b.bucket })
    return {
      key: b.bucket,
      label,
      count: b.count,
      tipLabel: label,
      tip: [{ name: tasks, value: intl.formatNumber(b.count) }],
    }
  })
  const total = rows.reduce((sum, r) => sum + r.count, 0)
  const older = data.pendingByAge.filter((b) => BUCKETS[b.bucket]?.older).reduce((sum, b) => sum + b.count, 0)
  const title = intl.formatMessage(dm.ageTitle)
  const summary = total === 0 ? intl.formatMessage(dm.ageNone) : intl.formatMessage(dmv.ageSummary, { total, older })
  return (
    <Figure
      title={title}
      summary={summary}
      basis={intl.formatMessage(dmv.ageTasks, { basis: intl.formatMessage(dm.ageBasis), total })}
      table={
        <DataTableOf
          caption={title}
          columns={[intl.formatMessage(dm.colAge), tasks]}
          rows={rows.map((r) => ({ key: r.key, cells: [r.label, r.count] }))}
        />
      }
    >
      <AgeChart data={rows} title={summary} seriesName={tasks} />
    </Figure>
  )
}

function PersonFigure({ data, compact }: { data: ApprovalsDashboard; compact: boolean }) {
  const intl = useIntl()
  const people = [...data.pendingByPerson].sort((a, b) => b.pending - a.pending)
  const title = intl.formatMessage(dm.personTitle)
  const onTime = intl.formatMessage(dm.onTime)
  const overdue = intl.formatMessage(dm.colOverdue)
  const top = people[0]
  const summary = top
    ? intl.formatMessage(dmv.personSummary, { people: people.length, top: top.person.name, count: top.pending })
    : intl.formatMessage(dm.personNone)
  const drawn = people.length > 0
  return (
    <Figure
      title={title}
      summary={summary}
      basis={
        drawn ? (
          <ChartLegend
            items={[
              { label: onTime, series: 1, marker: 'square', line: false },
              { label: overdue, series: 'critical', marker: 'square', line: false },
            ]}
          />
        ) : undefined
      }
      table={
        drawn ? (
          <DataTableOf
            caption={title}
            columns={[intl.formatMessage(dm.colPerson), intl.formatMessage(dm.colPending), overdue]}
            rows={people.map((p) => ({ key: p.person.id, cells: [p.person.name, p.pending, p.overdue] }))}
          />
        ) : undefined
      }
    >
      {drawn ? (
        <PersonChart
          title={summary}
          onTimeName={onTime}
          overdueName={overdue}
          compact={compact}
          data={people.map((p) => ({
            name: p.person.name,
            onTime: Math.max(0, p.pending - p.overdue),
            overdue: p.overdue,
            label: intl.formatMessage(dmv.personLabel, { pending: p.pending, overdue: p.overdue }),
            tipLabel: p.person.name,
            tip: [
              { name: intl.formatMessage(dm.colPending), value: intl.formatNumber(p.pending) },
              { name: overdue, value: intl.formatNumber(p.overdue) },
            ],
          }))}
        />
      ) : null}
    </Figure>
  )
}

const days = (intl: IntlShape, value: number) => intl.formatNumber(value, { maximumFractionDigits: 1 })

function CycleFigure({ data }: { data: ApprovalsDashboard }) {
  const intl = useIntl()
  const title = intl.formatMessage(dm.cycleTitle)
  const median = intl.formatMessage(dm.seriesMedian)
  const p90 = intl.formatMessage(dm.seriesP90)
  const slowest = [...data.cycleTimes].sort((a, b) => b.medianDays - a.medianDays)[0]
  const summary = slowest
    ? intl.formatMessage(dmv.cycleSummary, {
        types: data.cycleTimes.length,
        type: slowest.type.name,
        days: days(intl, slowest.medianDays),
      })
    : intl.formatMessage(dm.cycleNone)
  const drawn = data.cycleTimes.length > 0
  const round = (value: number) => Math.round(value * 10) / 10
  return (
    <Figure
      title={title}
      summary={summary}
      basis={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{intl.formatMessage(dm.cycleBasis)}</span>
          {drawn ? (
            <ChartLegend
              items={[
                { label: median, series: 1, marker: 'circle', line: false },
                { label: intl.formatMessage(dm.p90Legend), series: 2, marker: 'circle', line: false },
              ]}
            />
          ) : null}
        </div>
      }
      table={
        drawn ? (
          <DataTableOf
            caption={title}
            columns={[
              intl.formatMessage(dm.colType),
              intl.formatMessage(dm.colDecided),
              intl.formatMessage(dm.colMedian),
              intl.formatMessage(dm.colP90),
            ]}
            rows={data.cycleTimes.map((c) => ({
              key: c.type.id,
              cells: [c.type.name, c.decided, days(intl, c.medianDays), days(intl, c.p90Days)],
            }))}
          />
        ) : undefined
      }
    >
      {drawn ? (
        <CycleChart
          title={summary}
          name={title}
          data={data.cycleTimes.map((c) => ({
            name: c.type.name,
            median: c.medianDays,
            p90: c.p90Days,
            p90Label: days(intl, c.p90Days),
            tipLabel: c.type.name,
            tip: [
              { name: intl.formatMessage(dm.colDecided), value: intl.formatNumber(c.decided) },
              { name: median, value: intl.formatMessage(dmv.dayCount, { days: round(c.medianDays) }) },
              { name: p90, value: intl.formatMessage(dmv.dayCount, { days: round(c.p90Days) }) },
            ],
          }))}
        />
      ) : null}
    </Figure>
  )
}

function ThroughputFigure({ data, weeks }: { data: ApprovalsDashboard; weeks: Weeks }) {
  const intl = useIntl()
  const title = intl.formatMessage(dm.throughputTitle)
  const createdName = intl.formatMessage(dm.seriesCreated)
  const completedName = intl.formatMessage(dm.seriesCompleted)
  const rows = data.throughput.map((w) => ({
    key: w.week,
    label: formatDay(intl, w.week, { day: 'numeric', month: 'short' }),
    created: w.created,
    completed: w.completed,
    tipLabel: intl.formatMessage(dmv.weekOf, { week: formatDay(intl, w.week) }),
    tip: [
      { name: createdName, value: intl.formatNumber(w.created) },
      { name: completedName, value: intl.formatNumber(w.completed) },
    ],
  }))
  const summary = intl.formatMessage(dmv.throughputSummary, {
    created: rows.reduce((sum, r) => sum + r.created, 0),
    completed: rows.reduce((sum, r) => sum + r.completed, 0),
    weeks: data.throughput.length || weeks,
  })
  return (
    <Figure
      title={title}
      summary={summary}
      basis={
        <ChartLegend
          items={[
            { label: createdName, series: 1, marker: 'circle', line: true },
            { label: completedName, series: 2, marker: 'circle', line: true },
          ]}
        />
      }
      table={
        <DataTableOf
          caption={title}
          columns={[intl.formatMessage(dm.colWeek), createdName, completedName]}
          rows={rows.map((r) => ({ key: r.key, cells: [formatDay(intl, r.key), r.created, r.completed] }))}
        />
      }
    >
      <ThroughputChart
        data={rows}
        title={summary}
        createdName={createdName}
        completedName={completedName}
        endLabel={(series, value) => intl.formatMessage(dmv.seriesValue, { series, value: intl.formatNumber(value) })}
      />
    </Figure>
  )
}
