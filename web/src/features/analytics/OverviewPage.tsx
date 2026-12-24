import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getCommitteeAnalyticsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CommitteeSummaryResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { ListFilters, type ListFilter } from '@/components/page/ListFilters'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { periodOf, type DetailTab, type OverviewSearch, type PeriodSearch } from './analytics-params'
import { DataBar } from './bars'
import { am, amt, amv } from './messages'
import { PeriodButton } from './PeriodButton'
import { formatDay, formatPercent, periodQuery } from './period'
import { Loaded } from './shared'
import { titleLink } from '@/components/ui/link-styles'
import { FIGURE, NoValue } from './table-bits'

/**
 * `/analytics/committees` (Phase 4 E08 T7, flow AU; the CommitteeAnalytics boards, 2026-12-17): the period as a solid
 * button and, with more than one committee, a Committee filter; the list's line ("4 committees · the dates"); then the
 * kit table, a committee a row and a column per measure (ADR-0070). Each figure links to the committee's tab it comes
 * from, the row opens the committee; a dash where there is nothing to count. Cards on a phone.
 */
export function OverviewPage({ search }: { search: OverviewSearch }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const navigate = useNavigate()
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
        description={intl.formatMessage(am.overviewLead)}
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
        {(data) => (
          <>
            <p aria-live="polite" className="text-meta text-muted-foreground">
              {intl.formatMessage(amv.overviewLine, {
                ...words,
                count: shown.length,
                from: formatDay(intl, data.from),
                to: formatDay(intl, data.to),
              })}
            </p>
            <DataTable
              caption={intl.formatMessage(amt.overviewTitle, terms)}
              columns={phone ? phoneColumns(intl, period) : tableColumns(intl, terms, period)}
              rows={shown}
              getRowId={(c) => c.forumId}
              note={intl.formatMessage(am.decisionBasis)}
              empty={<EmptyState title={intl.formatMessage(amt.noScope, terms)} />}
            />
          </>
        )}
      </Loaded>
    </section>
  )
}

type Column = DataTableColumn<CommitteeSummaryResponse>

/** A figure: its value as a link to the committee's tab it comes from, a bar for a share, and a word under it. */
function Figure({
  committee: c,
  period,
  tab,
  value,
  bar,
  under,
}: {
  committee: CommitteeSummaryResponse
  period: PeriodSearch
  tab: DetailTab
  value: string
  bar?: number | null | undefined
  under?: string | undefined
}) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="flex items-center gap-2">
        <Link
          to="/analytics/committees/$forumId"
          params={{ forumId: c.forumId }}
          search={{ ...period, ...(tab === 'attendance' ? {} : { tab }) }}
          className={FIGURE}
        >
          {value}
        </Link>
        {bar != null ? <DataBar value={bar} className="w-14 min-w-14 flex-none" /> : null}
      </span>
      {under ? <span className="text-xs text-muted-foreground">{under}</span> : null}
    </span>
  )
}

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

const ofTotal = (intl: IntlShape, part: number, total: number) => intl.formatMessage(amv.ofTotal, { part, total })
const share = (intl: IntlShape, percent: number | null | undefined) =>
  percent == null ? undefined : formatPercent(intl, percent)

/** Each measure's figure, or nothing to count. */
function figures(intl: IntlShape, c: CommitteeSummaryResponse, period: PeriodSearch) {
  const a = c.actions
  const t = c.timeToDecision
  const d = c.deferrals
  const p = c.papers
  const at = { committee: c, period }
  const attendance: ReactNode =
    c.attendance.ratePercent == null ? (
      <NoValue />
    ) : (
      <Figure
        {...at}
        tab="attendance"
        value={formatPercent(intl, c.attendance.ratePercent)}
        bar={c.attendance.ratePercent}
      />
    )
  const overdue = (
    <Figure
      {...at}
      tab="actions"
      value={intl.formatNumber(a.overdue)}
      under={a.overdue ? intl.formatMessage(amv.over90, { count: a.overdueOver90 }) : undefined}
    />
  )
  const closed =
    a.closed === 0 ? (
      <NoValue />
    ) : (
      <Figure
        {...at}
        tab="actions"
        value={ofTotal(intl, a.closedByOriginalDate, a.closed)}
        under={share(intl, a.closedByOriginalPercent)}
      />
    )
  const timing =
    t.decisions === 0 ? (
      <NoValue />
    ) : t.enough && t.medianDays != null ? (
      <Figure
        {...at}
        tab="decisions"
        value={intl.formatMessage(amv.days, { days: t.medianDays })}
        under={intl.formatMessage(am.median)}
      />
    ) : (
      <Figure
        {...at}
        tab="decisions"
        value={intl.formatMessage(am.notShown)}
        under={intl.formatMessage(am.tooFewShort)}
      />
    )
  const deferred =
    d.decisions === 0 ? (
      <NoValue />
    ) : (
      <Figure
        {...at}
        tab="decisions"
        value={ofTotal(intl, d.deferred, d.decisions)}
        under={share(intl, d.deferredPercent)}
      />
    )
  const papers =
    p.withDeadline === 0 ? (
      <NoValue />
    ) : (
      <Figure {...at} tab="meetings" value={ofTotal(intl, p.onTime, p.withDeadline)} bar={p.onTimePercent} />
    )
  return { attendance, overdue, closed, timing, deferred, papers }
}

function tableColumns(intl: IntlShape, terms: TermValues, period: PeriodSearch): Column[] {
  const measure = (id: keyof ReturnType<typeof figures>, header: string): Column => ({
    id,
    header,
    cell: ({ row }) => figures(intl, row.original, period)[id],
  })
  return [
    {
      id: 'committee',
      phone: 'title',
      rowHeader: true,
      grow: true,
      header: intl.formatMessage(amt.committee, terms),
      cell: ({ row }) => <Name committee={row.original} period={period} />,
    },
    measure('attendance', intl.formatMessage(am.measureAttendance)),
    measure('overdue', intl.formatMessage(am.colOverdueNow)),
    measure('closed', intl.formatMessage(am.colClosedOnTime)),
    measure('timing', intl.formatMessage(am.measureTiming)),
    measure('deferred', intl.formatMessage(am.colDeferred)),
    measure('papers', intl.formatMessage(am.measurePapers)),
  ]
}

/**
 * Phones: a card per committee. Its name; its meetings and attendance; actions overdue and closed on time; then the
 * decisions' time, those deferred and papers on time.
 */
function phoneColumns(intl: IntlShape, period: PeriodSearch): Column[] {
  const line = (n: number, id: string, words: (c: CommitteeSummaryResponse) => string | undefined): Column => ({
    id,
    phone: { line: n },
    header: '',
    cell: ({ row }) => words(row.original) ?? '',
  })
  const held = (c: CommitteeSummaryResponse) => c.attendance.heldMeetings > 0
  return [
    {
      id: 'committee',
      phone: 'title',
      header: '',
      cell: ({ row }) => (
        <Link
          to="/analytics/committees/$forumId"
          params={{ forumId: row.original.forumId }}
          search={period}
          className={titleLink}
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'held',
      phone: 'meta',
      header: '',
      cell: ({ row }) =>
        held(row.original)
          ? intl.formatMessage(amv.meetingsHeld, { count: row.original.attendance.heldMeetings })
          : intl.formatMessage(am.noMeetingsHeld),
    },
    {
      id: 'attendance',
      phone: 'meta',
      header: '',
      cell: ({ row }) =>
        row.original.attendance.ratePercent == null
          ? ''
          : intl.formatMessage(amv.cardAttendance, { rate: formatPercent(intl, row.original.attendance.ratePercent) }),
    },
    line(1, 'overdue', (c) =>
      held(c) || c.actions.overdue ? intl.formatMessage(amv.cardOverdue, { count: c.actions.overdue }) : undefined,
    ),
    line(1, 'closed', (c) =>
      c.actions.closed
        ? intl.formatMessage(amv.cardClosed, { part: c.actions.closedByOriginalDate, total: c.actions.closed })
        : undefined,
    ),
    line(2, 'timing', (c) =>
      c.timeToDecision.enough && c.timeToDecision.medianDays != null
        ? intl.formatMessage(amv.cardTiming, { days: c.timeToDecision.medianDays })
        : undefined,
    ),
    line(2, 'deferred', (c) =>
      c.deferrals.decisions
        ? intl.formatMessage(amv.cardDeferred, { part: c.deferrals.deferred, total: c.deferrals.decisions })
        : undefined,
    ),
    line(2, 'papers', (c) =>
      c.papers.withDeadline
        ? intl.formatMessage(amv.cardPapers, { part: c.papers.onTime, total: c.papers.withDeadline })
        : undefined,
    ),
  ]
}
