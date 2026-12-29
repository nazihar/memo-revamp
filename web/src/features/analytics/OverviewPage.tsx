import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getCommitteeAnalyticsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CommitteeSummaryResponse, ReportLimits } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { ListFilters, type ListFilter } from '@/components/page/ListFilters'
import { NeedsAttention, type AttentionLine } from '@/components/page/NeedsAttention'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { textLink, titleLink } from '@/components/ui/link-styles'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { periodOf, type DetailTab, type OverviewSearch, type PeriodSearch } from './analytics-params'
import { flagsOf, worstFirst } from './flags'
import { LimitsDialog } from './LimitsDialog'
import { am, amt, amv } from './messages'
import { PeriodButton } from './PeriodButton'
import { formatDay, formatPercent, periodQuery } from './period'
import { Loaded } from './shared'
import { NoValue } from './table-bits'

/**
 * `/analytics/committees`, Committee reports (Phase 4 E08 T7, flow AU; the layout of feature updates round 2, item 36):
 * the period and, with more than one committee, a Committee filter; what needs attention in plain sentences; then a
 * committee a row, those with problem figures at the top, with four figures each: attendance, papers on time, how long
 * decisions usually take and overdue actions. A figure past the organisation's limits is marked (an amber chip with an
 * icon and words for screen readers, never the colour alone). Deferred items and actions closed on time are on the
 * committee's own page, which the name opens. On a phone every figure has its own labelled line.
 */
export function OverviewPage({ search }: { search: OverviewSearch }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const access = useMyAccess()
  const navigate = useNavigate()
  const [changing, setChanging] = useState(false)
  const summary = useQuery({ ...getCommitteeAnalyticsOptions({ query: periodQuery(search) }), retry: false })
  const go = (next: OverviewSearch) => void navigate({ to: '/analytics/committees', search: next, replace: true })
  const period = periodOf(search)
  // The organisation's words for a committee, for the counts.
  const words = { forum: terms.forum ?? '', forums: terms.forums ?? '' }
  const committees = summary.data?.committees ?? []
  const shown = committees.filter((c) => !search.committee || c.forumId === search.committee)
  const committee: ListFilter = {
    id: 'committee',
    label: intl.formatMessage(amt.committee, terms),
    kind: 'one',
    options: committees.map((c) => ({ value: c.forumId, label: c.name })),
    value: search.committee ? [search.committee] : [],
    onChange: (values) => {
      const next = values[values.length - 1]
      go({ ...period, ...(next ? { committee: next } : {}) })
    },
    className: 'w-80',
  }

  return (
    <section aria-labelledby="analytics-title" className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={<span id="analytics-title">{intl.formatMessage(amt.overviewTitle, terms)}</span>}
        description={intl.formatMessage(amt.overviewLead, terms)}
      />
      <ListFilters
        label={intl.formatMessage(amt.overviewFilters, terms)}
        lead={
          <PeriodButton
            search={search}
            onChange={(next) => {
              go({ ...next, ...(search.committee ? { committee: search.committee } : {}) })
            }}
          />
        }
        filters={committees.length > 1 ? [committee] : []}
        showLabel={intl.formatMessage(amv.showCommittees, { ...words, count: shown.length })}
        onClear={() => {
          go(period)
        }}
      />
      <Loaded query={summary}>
        {(data) => {
          const rows = worstFirst(shown, data.limits, intl.locale)
          const title = intl.formatMessage(amt.overviewTitle, terms)
          return (
            <>
              {/* Said as the figures change; on screen the buttons and the list say it. */}
              <p aria-live="polite" className="sr-only">
                {intl.formatMessage(amv.overviewLine, {
                  ...words,
                  count: rows.length,
                  from: formatDay(intl, data.from),
                  to: formatDay(intl, data.to),
                })}
              </p>
              {rows.length > 0 ? (
                <NeedsAttention lines={attentionLines(intl, rows, data.limits, period, phone)} />
              ) : null}
              {phone && rows.length > 0 ? (
                <Cards label={title} rows={rows} limits={data.limits} period={period} />
              ) : (
                <DataTable
                  caption={title}
                  columns={columns(intl, terms, data.limits, period)}
                  rows={rows}
                  getRowId={(c) => c.forumId}
                  empty={<EmptyState title={intl.formatMessage(amt.noScope, terms)} />}
                />
              )}
              <div className="flex flex-col items-start gap-2 text-xs text-muted-foreground">
                <p>{intl.formatMessage(amt.overviewNote, terms)}</p>
                <p>
                  {intl.formatMessage(amv.limitsNote, {
                    attendance: formatPercent(intl, data.limits.attendancePercent),
                    papers: formatPercent(intl, data.limits.papersPercent),
                    days: data.limits.overdueDays,
                  })}
                </p>
                {holds(access.data, PERMISSION.forumsManage) ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setChanging(true)
                    }}
                  >
                    {intl.formatMessage(am.limitsChange)}
                  </Button>
                ) : null}
              </div>
            </>
          )
        }}
      </Loaded>
      {changing ? (
        <LimitsDialog
          onClose={() => {
            setChanging(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** A link to one tab of a committee's page, named for screen readers with the committee. */
function TabLink({
  committee: c,
  period,
  tab,
  children,
}: {
  committee: CommitteeSummaryResponse
  period: PeriodSearch
  tab: DetailTab
  children: string
}) {
  const intl = useIntl()
  return (
    <Link
      to="/analytics/committees/$forumId"
      params={{ forumId: c.forumId }}
      search={{ ...period, ...(tab === 'attendance' ? {} : { tab }) }}
      className={textLink}
    >
      {children}
      <span className="sr-only"> {intl.formatMessage(amv.aside, { text: c.name })}</span>
    </Link>
  )
}

/** The committee's name before its problem; on a phone over it, on a line of its own. */
const lineOf = (intl: IntlShape, phone: boolean, name: string, words: string): ReactNode => (
  <>
    <strong className={cn('font-semibold', phone && 'block')}>
      {phone ? name : intl.formatMessage(amv.lead, { name })}
    </strong>{' '}
    {/* Apart from the name: in Arabic a number that starts the sentence must not join a Latin name. */}
    <bdi className={cn(phone && 'block first-letter:uppercase')}>{words}</bdi>
  </>
)

/** Up to two sentences a committee: its actions long overdue, then its meetings (attendance and late papers). */
function attentionLines(
  intl: IntlShape,
  rows: readonly CommitteeSummaryResponse[],
  limits: ReportLimits,
  period: PeriodSearch,
  phone: boolean,
): AttentionLine[] {
  return rows.flatMap((c) => {
    const flags = flagsOf(c, limits)
    const lines: AttentionLine[] = []
    if (flags.overdue) {
      lines.push({
        key: `${c.forumId}-actions`,
        text: lineOf(
          intl,
          phone,
          c.name,
          intl.formatMessage(amv.attentionActions, { count: c.actions.overdueOverLimit, days: limits.overdueDays }),
        ),
        link: (
          <TabLink committee={c} period={period} tab="actions">
            {intl.formatMessage(am.seeActions)}
          </TabLink>
        ),
      })
    }
    if (flags.attendance || flags.papers) {
      const values = {
        rate: formatPercent(intl, c.attendance.ratePercent ?? 0),
        late: c.papers.withDeadline - c.papers.onTime,
        total: c.papers.withDeadline,
      }
      const message = !flags.papers
        ? amv.attentionAttendance
        : flags.attendance
          ? amv.attentionBoth
          : amv.attentionPapers
      lines.push({
        key: `${c.forumId}-meetings`,
        text: lineOf(intl, phone, c.name, intl.formatMessage(message, values)),
        link: (
          <TabLink committee={c} period={period} tab={flags.papers ? 'meetings' : 'attendance'}>
            {intl.formatMessage(flags.papers ? am.seeMeetings : am.seeAttendance)}
          </TabLink>
        ),
      })
    }
    return lines
  })
}

/** A figure, marked when it is past its limit. */
function Value({ marked, children }: { marked: boolean; children: ReactNode }) {
  const intl = useIntl()
  if (!marked) return <span className="tabular-nums">{children}</span>
  return (
    <Badge tone="warn" className="text-sm tabular-nums lg:whitespace-nowrap">
      <span>
        {children}
        <span className="sr-only"> {intl.formatMessage(amv.aside, { text: intl.formatMessage(am.marked) })}</span>
      </span>
    </Badge>
  )
}

/** "12, of which 4 for over 90 days"; on a phone "12 · 4 over 90 days". */
function longOverdue(intl: IntlShape, c: CommitteeSummaryResponse, limits: ReportLimits, phone: boolean) {
  const { overdue: count, overdueOverLimit: over } = c.actions
  const days = limits.overdueDays
  if (phone) return intl.formatMessage(amv.overdueShort, { count, over, days })
  return over === count
    ? intl.formatMessage(amv.overdueEvery, { count, days })
    : intl.formatMessage(amv.overdueLong, { count, over, days })
}

/** The committee's four figures in words, or a dash where there is nothing to count. */
function figures(intl: IntlShape, c: CommitteeSummaryResponse, limits: ReportLimits, phone: boolean) {
  const flags = flagsOf(c, limits)
  const { overdue } = c.actions
  const t = c.timeToDecision
  const p = c.papers
  return {
    attendance:
      c.attendance.ratePercent == null ? (
        <NoValue />
      ) : (
        <Value marked={flags.attendance}>{formatPercent(intl, c.attendance.ratePercent)}</Value>
      ),
    papers:
      p.withDeadline === 0 ? (
        <NoValue />
      ) : (
        <Value marked={flags.papers}>
          {intl.formatMessage(amv.ofTotal, { part: p.onTime, total: p.withDeadline })}
        </Value>
      ),
    timing:
      t.decisions === 0 ? (
        <NoValue />
      ) : t.enough && t.medianDays != null ? (
        <Value marked={false}>{intl.formatMessage(amv.days, { days: t.medianDays })}</Value>
      ) : (
        <span className="text-muted-foreground">{intl.formatMessage(am.tooFewShort)}</span>
      ),
    overdue:
      overdue === 0 ? (
        <span className="text-muted-foreground">{intl.formatMessage(am.none)}</span>
      ) : (
        <Value marked={flags.overdue}>
          {flags.overdue ? longOverdue(intl, c, limits, phone) : intl.formatNumber(overdue)}
        </Value>
      ),
  }
}

const MEASURES = [
  { id: 'attendance', label: am.measureAttendance },
  { id: 'papers', label: am.measurePapers },
  { id: 'timing', label: am.measureTiming },
  { id: 'overdue', label: am.colOverdueActions },
] as const

/** The committee's name, the link that opens it (the row's title), and its meetings held. */
function Name({ committee: c, period }: { committee: CommitteeSummaryResponse; period: PeriodSearch }) {
  const intl = useIntl()
  return (
    <span className="flex flex-col gap-0.5">
      <Link to="/analytics/committees/$forumId" params={{ forumId: c.forumId }} search={period} className={titleLink}>
        {c.name}
      </Link>
      <span className="text-xs text-muted-foreground">
        {intl.formatMessage(amv.meetingsHeld, { count: c.attendance.heldMeetings })}
      </span>
    </span>
  )
}

function columns(
  intl: IntlShape,
  terms: TermValues,
  limits: ReportLimits,
  period: PeriodSearch,
): DataTableColumn<CommitteeSummaryResponse>[] {
  return [
    {
      id: 'committee',
      phone: 'title',
      rowHeader: true,
      grow: true,
      header: intl.formatMessage(amt.committee, terms),
      cell: ({ row }) => <Name committee={row.original} period={period} />,
    },
    ...MEASURES.map((m): DataTableColumn<CommitteeSummaryResponse> => ({
      id: m.id,
      header: intl.formatMessage(m.label),
      cell: ({ row }) => figures(intl, row.original, limits, false)[m.id],
    })),
  ]
}

/** Phones: a card per committee, every figure on its own line with its label. */
function Cards({
  label,
  rows,
  limits,
  period,
}: {
  label: string
  rows: readonly CommitteeSummaryResponse[]
  limits: ReportLimits
  period: PeriodSearch
}) {
  const intl = useIntl()
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {rows.map((c) => {
        const values = figures(intl, c, limits, true)
        return (
          <li key={c.forumId} className="flex flex-col gap-2 rounded-[10px] border bg-card px-4 py-3 text-sm">
            <Name committee={c} period={period} />
            <dl>
              {MEASURES.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 border-t py-1.5">
                  <dt className="text-muted-foreground">{intl.formatMessage(m.label)}</dt>
                  <dd className="text-end">{values[m.id]}</dd>
                </div>
              ))}
            </dl>
          </li>
        )
      })}
    </ul>
  )
}
