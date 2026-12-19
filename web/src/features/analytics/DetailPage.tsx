import { Link, useNavigate } from '@tanstack/react-router'
import { Check, CirclePlus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type {
  MeetingPapersResponse,
  QuarterDeferralResponse,
  QuarterTimingResponse,
  TimingSummary,
} from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { useListBatch } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { DETAIL_TABS, periodOf, type DetailSearch, type DetailTab } from './analytics-params'
import { AttendanceTab } from './AttendanceTab'
import { DataBar } from './bars'
import { am, amt, amv } from './messages'
import { PeriodButton } from './PeriodButton'
import { formatDay, formatPercent } from './period'
import { Arrow, Loaded, type Detail } from './shared'
import { titleLink } from '@/components/ui/link-styles'
import { End } from './table-bits'
import { LINK, quarterWords, rateWords, searchOf, useCommitteeDetail } from './words'

const TAB_LABELS = {
  attendance: am.tabAttendance,
  actions: am.tabActions,
  decisions: am.tabDecisions,
  meetings: am.tabMeetings,
} satisfies Record<DetailTab, unknown>

/**
 * `/analytics/committees/$forumId` (Phase 4 E08 T7, flows AV and AW; the CommitteeAnalyticsDetail boards, 2026-12-17):
 * "Back to Committee analytics" above the title, the period, one line of figures, then tabs in the address, each a kit
 * table: Attendance per member (it was a page of its own) with its sort and export; Actions overdue by owner; Decisions,
 * time to decision and items deferred by quarter with the bar in the row; Meetings, papers on time per meeting. The
 * overview's figures open the tab they come from.
 */
export function DetailPage({ forumId, search }: { forumId: string; search: DetailSearch }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const navigate = useNavigate()
  const detail = useCommitteeDetail(forumId, search)
  const period = periodOf(search)
  const tab: DetailTab = search.tab ?? 'attendance'
  const go = (next: DetailSearch) => {
    void navigate({ to: '/analytics/committees/$forumId', params: { forumId }, search: next, replace: true })
  }
  const rest = { ...(search.tab ? { tab: search.tab } : {}), ...(search.sort ? { sort: search.sort } : {}) }
  return (
    <section aria-labelledby="analytics-detail-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <BackLink to="/analytics/committees" search={searchOf(period)} className="mb-0 w-fit">
          {intl.formatMessage(amt.backToOverview, terms)}
        </BackLink>
        <PageHeader
          className="mb-0"
          title={
            <span id="analytics-detail-title">{detail.data?.name ?? intl.formatMessage(amt.linkDetail, terms)}</span>
          }
          description={intl.formatMessage(am.overviewLead)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PeriodButton
          search={search}
          onChange={(next) => {
            go({ ...next, ...rest })
          }}
        />
      </div>
      <Loaded query={detail}>
        {(data) => {
          const a = data.attendance.summary
          return (
            <>
              <p aria-live="polite" className="text-meta text-muted-foreground">
                {intl.formatMessage(amv.dot, {
                  first: intl.formatMessage(amv.periodDates, {
                    from: formatDay(intl, data.from),
                    to: formatDay(intl, data.to),
                  }),
                  second:
                    a.ratePercent == null || a.heldMeetings === 0
                      ? intl.formatMessage(am.noMeetingsHeld)
                      : intl.formatMessage(amv.heldAndRate, {
                          meetings: a.heldMeetings,
                          rate: formatPercent(intl, a.ratePercent),
                        }),
                })}
              </p>
              <Tabs
                value={tab}
                onValueChange={(next: DetailTab) => {
                  go({
                    ...period,
                    ...(search.sort ? { sort: search.sort } : {}),
                    ...(next === 'attendance' ? {} : { tab: next }),
                  })
                }}
                className="gap-4"
              >
                {/* The page's main switch, as on the committee page: segmented, pills on a phone. */}
                <TabsList look={phone ? 'pills' : 'segmented'} aria-label={data.name} activateOnFocus={false}>
                  {DETAIL_TABS.map((t) => (
                    <TabsTrigger key={t} value={t}>
                      {intl.formatMessage(TAB_LABELS[t])}
                    </TabsTrigger>
                  ))}
                </TabsList>
                <TabsContent value={tab} className="flex flex-col gap-3">
                  {tab === 'attendance' ? (
                    <AttendanceTab
                      data={data}
                      sort={search.sort}
                      period={period}
                      onSort={(sort) => {
                        go({ ...period, ...(sort ? { sort } : {}) })
                      }}
                    />
                  ) : tab === 'actions' ? (
                    <ActionsTab data={data} />
                  ) : tab === 'decisions' ? (
                    <DecisionsTab data={data} />
                  ) : (
                    <MeetingsTab data={data} />
                  )}
                </TabsContent>
              </Tabs>
            </>
          )
        }}
      </Loaded>
    </section>
  )
}

/** A sentence over a tab's table, and its basis in muted words after it. */
function Sentence({ text, basis }: { text: string; basis?: string | undefined }) {
  return (
    <p className="text-sm">
      {text}
      {basis ? <span className="text-muted-foreground"> {basis}</span> : null}
    </p>
  )
}

/** The list's line over a tab's table ("12 meetings · latest first"). */
function Line({ children }: { children: string }) {
  return <p className="text-meta text-muted-foreground">{children}</p>
}

function ActionsTab({ data }: { data: Detail }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const a = data.actions.summary
  const owners = data.actions.owners
  type Owner = (typeof owners)[number]
  const ownerName = (o: Owner) => {
    const owner = o.ownerName ?? intl.formatMessage(am.unknownOwner)
    return o.ownerPositionId && o.holderName
      ? intl.formatMessage(amv.ownerHolder, { owner, holder: o.holderName })
      : owner
  }
  const count = (id: string, header: string, value: (o: Owner) => number): DataTableColumn<Owner> => ({
    id,
    header: () => <End>{header}</End>,
    cell: ({ row }) => <End>{intl.formatNumber(value(row.original))}</End>,
  })
  const columns: DataTableColumn<Owner>[] = phone
    ? [
        { id: 'owner', phone: 'title', header: '', cell: ({ row }) => ownerName(row.original) },
        {
          id: 'overdue',
          phone: 'meta',
          header: '',
          cell: ({ row }) => intl.formatMessage(amv.cardOverdue, { count: row.original.overdue }),
        },
        {
          id: 'ages',
          phone: { line: 1 },
          header: '',
          cell: ({ row }) =>
            intl.formatMessage(amv.cardAges, {
              a: row.original.days1To30,
              b: row.original.days31To90,
              c: row.original.over90,
            }),
        },
        {
          id: 'revised',
          phone: { line: 2 },
          header: '',
          cell: ({ row }) => intl.formatMessage(amv.cardRevised, { count: row.original.revised }),
        },
      ]
    : [
        {
          id: 'owner',
          phone: 'title',
          rowHeader: true,
          grow: true,
          header: intl.formatMessage(am.colOwner),
          cell: ({ row }) => <span className="font-medium">{ownerName(row.original)}</span>,
        },
        count('overdue', intl.formatMessage(am.colOverdue), (o) => o.overdue),
        count('days1To30', intl.formatMessage(am.col1To30), (o) => o.days1To30),
        count('days31To90', intl.formatMessage(am.col31To90), (o) => o.days31To90),
        count('over90', intl.formatMessage(am.colOver90), (o) => o.over90),
        count('revised', intl.formatMessage(am.colRevised), (o) => o.revised),
      ]
  return (
    <>
      <Sentence
        text={
          a.overdue === 0
            ? intl.formatMessage(am.actionsNone)
            : intl.formatMessage(amv.actionsSummary, { count: a.overdue, over90: a.overdueOver90 })
        }
        basis={intl.formatMessage(amv.closedSummary, {
          closed: a.closed,
          original: a.closedByOriginalDate,
          agreed: a.closedByAgreedDate,
        })}
      />
      {owners.length > 0 ? (
        <>
          <Line>{intl.formatMessage(amv.ownersLine, { count: owners.length })}</Line>
          <DataTable
            caption={intl.formatMessage(am.actionsTitle)}
            columns={columns}
            rows={owners}
            getRowId={(o) => `${o.ownerPositionId ?? o.ownerUserId ?? 'none'}-${String(owners.indexOf(o))}`}
          />
        </>
      ) : null}
      <Link
        to="/committees/$forumId"
        params={{ forumId: data.forumId }}
        search={{ tab: 'actions' }}
        className={cn(LINK, 'self-start text-sm')}
      >
        {intl.formatMessage(amt.linkActions, terms)}
        <Arrow />
      </Link>
    </>
  )
}

function timingValue(t: TimingSummary, working: boolean, which: 'median' | 'p90') {
  const days = working
    ? which === 'median'
      ? t.medianWorkingDays
      : t.p90WorkingDays
    : which === 'median'
      ? t.medianDays
      : t.p90Days
  return t.enough && days != null ? days : null
}

function DecisionsTab({ data }: { data: Detail }) {
  const intl = useIntl()
  const phone = usePhone()
  const [working, setWorking] = useState(false)
  const t = data.timeToDecision
  const d = data.deferrals
  const median = timingValue(t.overall, working, 'median')
  const p90 = timingValue(t.overall, working, 'p90')
  const days = (value: number | null) =>
    value == null ? (
      <span className="text-xs text-muted-foreground">{intl.formatMessage(am.tooFewShort)}</span>
    ) : (
      intl.formatMessage(amv.days, { days: value })
    )
  const longest = Math.max(0, ...t.byQuarter.map((q) => timingValue(q.timing, working, 'median') ?? 0))
  const quarter = (q: { quarter: string }) => quarterWords(intl, q.quarter)
  const timingColumns: DataTableColumn<QuarterTimingResponse>[] = phone
    ? [
        { id: 'quarter', phone: 'title', header: '', cell: ({ row }) => quarter(row.original) },
        {
          id: 'decisions',
          phone: 'meta',
          header: '',
          cell: ({ row }) => intl.formatMessage(amv.cardDecisions, { count: row.original.timing.decisions }),
        },
        {
          id: 'median',
          phone: { line: 1 },
          header: '',
          cell: ({ row }) => {
            const m = timingValue(row.original.timing, working, 'median')
            const p = timingValue(row.original.timing, working, 'p90')
            return m == null || p == null
              ? intl.formatMessage(am.tooFew)
              : intl.formatMessage(amv.cardMedian, { median: m, p90: p })
          },
        },
      ]
    : [
        {
          id: 'quarter',
          phone: 'title',
          rowHeader: true,
          grow: true,
          header: intl.formatMessage(am.colQuarter),
          cell: ({ row }) => <span className="font-medium whitespace-nowrap">{quarter(row.original)}</span>,
        },
        {
          id: 'decisions',
          header: () => <End>{intl.formatMessage(am.colDecisions)}</End>,
          cell: ({ row }) => <End>{intl.formatNumber(row.original.timing.decisions)}</End>,
        },
        {
          id: 'median',
          grow: true,
          header: intl.formatMessage(am.colMedian),
          cell: ({ row }) => {
            const m = timingValue(row.original.timing, working, 'median')
            return m == null ? (
              days(null)
            ) : (
              <span className="flex items-center gap-2">
                <DataBar value={m} max={longest} className="w-24 min-w-24 flex-none" />
                <span className="tabular-nums">{days(m)}</span>
              </span>
            )
          },
        },
        {
          id: 'p90',
          header: () => <End>{intl.formatMessage(am.colP90)}</End>,
          cell: ({ row }) => <End>{days(timingValue(row.original.timing, working, 'p90'))}</End>,
        },
      ]
  const deferralColumns: DataTableColumn<QuarterDeferralResponse>[] = phone
    ? [
        { id: 'quarter', phone: 'title', header: '', cell: ({ row }) => quarter(row.original) },
        {
          id: 'decisions',
          phone: 'meta',
          header: '',
          cell: ({ row }) => intl.formatMessage(amv.cardDecisions, { count: row.original.deferrals.decisions }),
        },
        {
          id: 'deferred',
          phone: { line: 1 },
          header: '',
          cell: ({ row }) =>
            intl.formatMessage(amv.cardDeferredShare, {
              count: row.original.deferrals.deferred,
              share: rateWords(intl, row.original.deferrals.deferredPercent),
            }),
        },
      ]
    : [
        {
          id: 'quarter',
          phone: 'title',
          rowHeader: true,
          grow: true,
          header: intl.formatMessage(am.colQuarter),
          cell: ({ row }) => <span className="font-medium whitespace-nowrap">{quarter(row.original)}</span>,
        },
        {
          id: 'decisions',
          header: () => <End>{intl.formatMessage(am.colDecisions)}</End>,
          cell: ({ row }) => <End>{intl.formatNumber(row.original.deferrals.decisions)}</End>,
        },
        {
          id: 'deferred',
          header: () => <End>{intl.formatMessage(am.colDeferred)}</End>,
          cell: ({ row }) => <End>{intl.formatNumber(row.original.deferrals.deferred)}</End>,
        },
        {
          id: 'share',
          grow: true,
          header: intl.formatMessage(am.colShare),
          cell: ({ row }) => (
            <span className="flex items-center gap-2">
              {row.original.deferrals.deferredPercent != null ? (
                <DataBar value={row.original.deferrals.deferredPercent} className="w-24 min-w-24 flex-none" />
              ) : null}
              <span className="tabular-nums">{rateWords(intl, row.original.deferrals.deferredPercent)}</span>
            </span>
          ),
        },
      ]
  const types = t.byMemoType.map((m) => {
    const type = m.memoTypeName ?? intl.formatMessage(am.noMemoType)
    const value = timingValue(m.timing, working, 'median')
    return value == null
      ? intl.formatMessage(amv.memoTypeFew, { type, decisions: m.timing.decisions })
      : intl.formatMessage(amv.memoTypeTiming, { type, days: value, decisions: m.timing.decisions })
  })
  return (
    <>
      {t.overall.decisions > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            variant="outline"
            aria-pressed={working}
            aria-describedby="timing-working-hint"
            className={cn('border-border-strong', !working && 'border-dashed')}
            onClick={() => {
              setWorking((w) => !w)
            }}
          >
            {working ? <Check aria-hidden="true" /> : <CirclePlus aria-hidden="true" />}
            {intl.formatMessage(am.workingDays)}
          </Button>
          <span id="timing-working-hint" className="text-xs text-muted-foreground">
            {intl.formatMessage(am.workingDaysHint)}
          </span>
        </div>
      ) : null}
      <section aria-labelledby="timing-title" className="flex flex-col gap-2">
        <h2 id="timing-title" className="text-base font-semibold">
          {intl.formatMessage(am.timingTitle)}
        </h2>
        <Sentence
          text={
            t.overall.decisions === 0
              ? intl.formatMessage(am.timingNone)
              : median != null && p90 != null
                ? intl.formatMessage(amv.timingSummary, { median, p90 })
                : intl.formatMessage(am.timingTooFew)
          }
          basis={t.overall.decisions > 0 ? intl.formatMessage(amv.basis, { count: t.overall.decisions }) : undefined}
        />
        {t.byQuarter.length > 0 ? (
          <DataTable
            caption={intl.formatMessage(am.timingTitle)}
            columns={timingColumns}
            rows={t.byQuarter}
            getRowId={(q) => q.quarter}
          />
        ) : null}
        {types.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage(amv.byMemoType, { list: intl.formatList(types, { type: 'unit', style: 'short' }) })}
          </p>
        ) : null}
        {t.overall.decisions > 0 ? (
          <Link
            to="/decisions"
            search={{ committee: data.forumId, from: data.from, to: data.to }}
            className={cn(LINK, 'self-start text-sm')}
          >
            {intl.formatMessage(am.linkDecisions)}
            <Arrow />
          </Link>
        ) : null}
      </section>
      <section aria-labelledby="deferrals-title" className="flex flex-col gap-2">
        <h2 id="deferrals-title" className="text-base font-semibold">
          {intl.formatMessage(am.deferralsTitle)}
        </h2>
        <Sentence
          text={
            d.overall.decisions === 0
              ? intl.formatMessage(am.timingNone)
              : intl.formatMessage(amv.deferralsSummary, {
                  deferred: d.overall.deferred,
                  decisions: d.overall.decisions,
                  percent: rateWords(intl, d.overall.deferredPercent),
                  twice: d.overall.deferredTwice,
                })
          }
        />
        {d.byQuarter.length > 0 ? (
          <DataTable
            caption={intl.formatMessage(am.deferralsTitle)}
            columns={deferralColumns}
            rows={d.byQuarter}
            getRowId={(q) => q.quarter}
          />
        ) : null}
        {d.overall.deferred > 0 ? (
          <Link
            to="/decisions"
            search={{ committee: data.forumId, from: data.from, to: data.to, outcome: 'DEFERRED' }}
            className={cn(LINK, 'self-start text-sm')}
          >
            {intl.formatMessage(am.linkDeferred)}
            <Arrow />
          </Link>
        ) : null}
      </section>
    </>
  )
}

/** A meeting's papers: on time, late, or no deadline. */
function PapersBadge({ onTime }: { onTime: boolean | null | undefined }) {
  const intl = useIntl()
  return onTime == null ? (
    <Badge tone="neutral">{intl.formatMessage(am.noDeadlineWord)}</Badge>
  ) : onTime ? (
    <Badge tone="ok">{intl.formatMessage(am.onTime)}</Badge>
  ) : (
    <Badge tone="danger">{intl.formatMessage(am.late)}</Badge>
  )
}

function MeetingsTab({ data }: { data: Detail }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const batch = useListBatch()
  const [shown, setShown] = useState(batch)
  const p = data.papers.summary
  const full = data.access === 'FULL'
  // The latest first, as on the Meetings page's Past tab.
  const meetings = [...data.papers.meetings].sort((x, y) => y.date.localeCompare(x.date))
  const name = (m: MeetingPapersResponse) =>
    m.label ?? intl.formatMessage(amv.meetingOf, { date: formatDay(intl, m.date) })
  const link = (m: MeetingPapersResponse) => (
    <Link to="/meetings/$meetingId" params={{ meetingId: m.meetingId }} className={titleLink}>
      {name(m)}
    </Link>
  )
  const attended = (m: MeetingPapersResponse) =>
    intl.formatMessage(amv.attendedOf, { attended: m.attended, expected: m.expected })
  const columns: DataTableColumn<MeetingPapersResponse>[] = phone
    ? [
        { id: 'meeting', phone: 'title', header: '', cell: ({ row }) => link(row.original) },
        { id: 'date', phone: 'meta', header: '', cell: ({ row }) => formatDay(intl, row.original.date) },
        {
          id: 'attendance',
          phone: 'meta',
          header: '',
          cell: ({ row }) => intl.formatMessage(amv.cardAttendedOf, { attended: attended(row.original) }),
        },
        {
          id: 'papers',
          phone: { line: 1 },
          header: '',
          cell: ({ row }) => <PapersBadge onTime={row.original.onTime} />,
        },
        {
          id: 'late',
          phone: { line: 1 },
          header: '',
          cell: ({ row }) =>
            full && (row.original.lateItems ?? 0) + (row.original.latePapers ?? 0) > 0
              ? intl.formatMessage(amv.lateCounts, {
                  items: row.original.lateItems ?? 0,
                  papers: row.original.latePapers ?? 0,
                })
              : '',
        },
      ]
    : [
        {
          id: 'meeting',
          phone: 'title',
          rowHeader: true,
          grow: true,
          header: intl.formatMessage(am.colMeeting),
          cell: ({ row }) => link(row.original),
        },
        {
          id: 'date',
          header: intl.formatMessage(am.colDate),
          cell: ({ row }) => <span className="whitespace-nowrap">{formatDay(intl, row.original.date)}</span>,
        },
        {
          id: 'papers',
          header: intl.formatMessage(am.colPapers),
          cell: ({ row }) => <PapersBadge onTime={row.original.onTime} />,
        },
        ...(full
          ? [
              {
                id: 'lateItems',
                header: () => <End>{intl.formatMessage(am.colLateItems)}</End>,
                cell: ({ row }) => <End>{intl.formatNumber(row.original.lateItems ?? 0)}</End>,
              } satisfies DataTableColumn<MeetingPapersResponse>,
              {
                id: 'latePapers',
                header: () => <End>{intl.formatMessage(am.colLatePapers)}</End>,
                cell: ({ row }) => <End>{intl.formatNumber(row.original.latePapers ?? 0)}</End>,
              } satisfies DataTableColumn<MeetingPapersResponse>,
            ]
          : []),
        {
          id: 'attendance',
          header: () => <End>{intl.formatMessage(am.colAttendedOf)}</End>,
          cell: ({ row }) => <End>{attended(row.original)}</End>,
        },
      ]
  return (
    <>
      <Sentence
        text={
          meetings.length === 0
            ? intl.formatMessage(am.papersNone)
            : p.withDeadline === 0
              ? intl.formatMessage(am.noDeadline)
              : intl.formatMessage(amv.papersSummary, { onTime: p.onTime, meetings: p.withDeadline })
        }
        basis={
          full && p.latePapers != null && p.lateItems != null
            ? intl.formatMessage(amv.papersLate, { papers: p.latePapers, items: p.lateItems })
            : undefined
        }
      />
      {meetings.length > 0 ? (
        <>
          <Line>{intl.formatMessage(amv.meetingsLine, { count: meetings.length })}</Line>
          <DataTable
            caption={intl.formatMessage(am.papersTitle)}
            columns={columns}
            rows={meetings.slice(0, shown)}
            getRowId={(m) => m.meetingId}
            {...(meetings.length > shown
              ? {
                  more: {
                    hasMore: true,
                    loading: false,
                    onShowMore: () => {
                      setShown(shown + batch)
                    },
                  },
                }
              : {})}
          />
        </>
      ) : null}
      <Link
        to="/committees/$forumId"
        params={{ forumId: data.forumId }}
        search={{ tab: 'meetings' }}
        className={cn(LINK, 'self-start text-sm')}
      >
        {intl.formatMessage(amt.linkMeetings, terms)}
        <Arrow />
      </Link>
    </>
  )
}
