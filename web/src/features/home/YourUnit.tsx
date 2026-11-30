import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Fragment, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { approvalsDashboardOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ApprovalsDashboard, PersonPending } from '@/api/generated/types.gen'
import { useScopeOptions, type ScopeOption } from '@/features/dashboard/scope'
import { cn } from '@/lib/utils'
import { hm, hmv } from './home-messages'
import { CARD_LIST, CardError, CardSkeleton, HeaderLink, HomeSection } from './HomeSection'

/** The age buckets of `pendingByAge`, in working days, with their words and the bar's colour (the Home board). */
const BUCKETS = [
  { key: '0-2', label: hm.bucket0, colour: 'bg-border-strong' },
  { key: '3-5', label: hm.bucket3, colour: 'bg-muted-foreground' },
  { key: '6-10', label: hm.bucket6, colour: 'bg-status-warn-fg' },
  { key: '10+', label: hm.bucket10, colour: 'bg-status-danger-fg' },
] as const

/** Waiting, overdue and over 10 days, the age buckets, and who is most overdue (NOTES, "Home and Dashboard"). */
function figuresOf(data: ApprovalsDashboard) {
  const count = (key: string) => data.pendingByAge.find((b) => b.bucket === key)?.count ?? 0
  const buckets = BUCKETS.map((b) => ({ ...b, count: count(b.key) }))
  return {
    waiting: buckets.reduce((sum, b) => sum + b.count, 0),
    overdue: data.overdue,
    old: count('10+'),
    buckets,
    worst: mostOverdue(data.pendingByPerson),
  }
}

/** The person with the most overdue tasks, then the most pending, then by name; nobody when none is overdue. */
function mostOverdue(people: PersonPending[]): PersonPending | undefined {
  return [...people]
    .filter((p) => p.overdue > 0)
    .sort((a, b) => b.overdue - a.overdue || b.pending - a.pending || a.person.name.localeCompare(b.person.name))[0]
}

function worstLine(intl: IntlShape, worst: PersonPending | undefined): string {
  return worst
    ? intl.formatMessage(hmv.mostOverdue, { person: worst.person.name, overdue: worst.overdue, pending: worst.pending })
    : intl.formatMessage(hm.nobodyOverdue)
}

/**
 * "Your unit" (design §3.2): for a person with a unit scope (a head seat from the team view, or a
 * `memo.dashboard.read` grant), the first unit's tasks waiting now, from `GET /dashboards/approvals?scope=unit:{id}`
 * with no period. Absent for everyone else. [compact] is the phone's card (HomePhone).
 */
export function YourUnit({ compact = false }: { compact?: boolean }) {
  const intl = useIntl()
  const { options } = useScopeOptions(intl)
  const units = options.filter((o) => o.value.startsWith('unit:'))
  const first = units[0]
  if (!first) return null
  return <UnitCard key={first.value} scope={first} others={units.slice(1)} compact={compact} />
}

function UnitCard({ scope, others, compact }: { scope: ScopeOption; others: ScopeOption[]; compact: boolean }) {
  const intl = useIntl()
  const dashboard = useQuery({ ...approvalsDashboardOptions({ query: { scope: scope.value } }), retry: false })
  const name = dashboard.data?.unit?.name ?? scope.label
  const toDashboard = { to: '/dashboards/approvals', search: { scope: scope.value } } as const
  const body = dashboard.isPending ? (
    <CardSkeleton rows={1} tall />
  ) : dashboard.isError ? (
    <CardError
      title={intl.formatMessage(hm.unitFailed)}
      error={dashboard.error}
      onRetry={() => void dashboard.refetch()}
    />
  ) : compact ? (
    <Compact data={dashboard.data} to={toDashboard} />
  ) : (
    <Full data={dashboard.data} name={name} to={toDashboard} />
  )
  return (
    <HomeSection
      id="home-unit"
      title={compact ? intl.formatMessage(hmv.unitPhoneTitle, { unit: name }) : intl.formatMessage(hm.unitTitle)}
      link={
        <HeaderLink {...toDashboard}>{intl.formatMessage(compact ? hm.dashboardShort : hm.openDashboard)}</HeaderLink>
      }
    >
      {body}
      {!compact && others.length ? <AlsoSee units={others} /> : null}
    </HomeSection>
  )
}

interface DashboardLink {
  to: '/dashboards/approvals'
  search: { scope: string }
}

function Full({ data, name, to }: { data: ApprovalsDashboard; name: string; to: DashboardLink }) {
  const intl = useIntl()
  const f = figuresOf(data)
  return (
    <div className={cn(CARD_LIST, 'flex flex-col gap-3 px-4 pt-3.5')}>
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{name}</span>
        <span className="text-xs text-muted-foreground">{intl.formatMessage(hm.waitingNow)}</span>
      </p>
      <dl className="grid grid-cols-3 gap-2">
        <Figure term={intl.formatMessage(hm.waiting)} value={f.waiting} />
        <Figure term={intl.formatMessage(hm.overdue)} value={f.overdue} danger={f.overdue > 0} />
        <Figure term={intl.formatMessage(hm.overTen)} value={f.old} />
      </dl>
      <div className="flex flex-col gap-1.5">
        <Bar buckets={f.buckets} total={f.waiting} />
        <ul
          aria-label={intl.formatMessage(hm.byAge)}
          className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"
        >
          {f.buckets.map((b) => (
            <li key={b.key} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-[2px]', b.colour)} />
              {intl.formatMessage(b.label)}
              <strong className="font-semibold text-foreground tabular-nums">{intl.formatNumber(b.count)}</strong>
            </li>
          ))}
        </ul>
      </div>
      <Link {...to} className="-mx-4 border-t border-hover px-4 py-2.5 text-[0.8125rem] hover:bg-accent touch:min-h-11">
        {worstLine(intl, f.worst)}
      </Link>
    </div>
  )
}

function Compact({ data, to }: { data: ApprovalsDashboard; to: DashboardLink }) {
  const intl = useIntl()
  const f = figuresOf(data)
  return (
    <Link {...to} className={cn(CARD_LIST, 'flex flex-col gap-2.5 px-3.5 py-3 hover:bg-accent')}>
      <span className="text-sm tabular-nums">
        {intl.formatMessage(hmv.unitLine, { waiting: f.waiting, overdue: f.overdue, old: f.old })}
      </span>
      <Bar buckets={f.buckets} total={f.waiting} />
      <span className="text-[0.8125rem] text-text-2">{worstLine(intl, f.worst)}</span>
    </Link>
  )
}

function Figure({ term, value, danger = false }: { term: string; value: number; danger?: boolean }) {
  const intl = useIntl()
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className={cn('text-xl leading-6.5 font-semibold tabular-nums', danger && 'text-status-danger-fg')}>
        {intl.formatNumber(value)}
      </dd>
    </div>
  )
}

/**
 * The stacked bar of the buckets. It is decoration: the legend says the same in words (and the compact card's line the
 * totals), so colour never stands alone (Rules).
 */
function Bar({ buckets, total }: { buckets: { key: string; colour: string; count: number }[]; total: number }) {
  return (
    <span aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-muted">
      {total > 0
        ? buckets
            .filter((b) => b.count > 0)
            .map((b) => (
              <span
                key={b.key}
                className={cn('block h-full border-s-2 border-card first:border-s-0', b.colour)}
                style={{ flexGrow: b.count }}
              />
            ))
        : null}
    </span>
  )
}

/** "You also see Corporate Banking and Treasury in the dashboard.", each unit a link to its scope. */
function AlsoSee({ units }: { units: ScopeOption[] }) {
  const intl = useIntl()
  const links: ReactNode[] = units.map((u) => (
    <Link
      key={u.value}
      to="/dashboards/approvals"
      search={{ scope: u.value }}
      className="text-foreground underline underline-offset-4"
    >
      {u.label}
    </Link>
  ))
  return (
    <p className="text-xs text-muted-foreground">
      {intl.formatMessage(hmv.alsoSee, {
        units: () => <Fragment key="units">{intl.formatList(links, { type: 'conjunction' })}</Fragment>,
      })}
    </p>
  )
}
