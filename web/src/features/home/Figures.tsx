import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useIntl, type IntlShape } from 'react-intl'
import { approvalsDashboardOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { FigureRow, type Figure } from '@/components/page/FigureRow'
import { useScopeOptions } from '@/features/dashboard/scope'
import { useInboxSummary } from '@/features/inbox/summary'
import { daysBetween } from '@/lib/due'
import { hm, hmv } from './home-messages'
import { meetingDay, meetingTime } from './meetings'
import { daysWaiting, IN_PROGRESS_LINK, type useInProgress } from './progress'
import type { Waiting } from './waiting'
import { WAITING_ID } from './WaitingList'

/** What a figure shows when its read failed: a dash that says so, never a 0 that is not true. */
const unknown = (intl: IntlShape) => ({
  value: intl.formatMessage(hm.none),
  sub: intl.formatMessage(hm.notLoaded),
})

/**
 * Home's four figures (feature updates, item 37), each a link to the list or report behind it: what waits for the
 * person, their memos in progress, the meetings still to come this week, and the overdue tasks of a head's unit, or, for
 * everyone else, how long decisions usually take.
 */
export function Figures({
  waiting,
  progress,
  meetings,
  planned,
}: {
  waiting: Waiting
  progress: ReturnType<typeof useInProgress>
  meetings: UseQueryResult<MeetingSummaryResponse[]>
  /** The meetings to come, the soonest first. */
  planned: MeetingSummaryResponse[]
}) {
  const intl = useIntl()
  const fourth = useFourth()
  return (
    <FigureRow
      label={intl.formatMessage(hm.figures)}
      figures={[
        waitingFigure(intl, waiting),
        progressFigure(intl, progress),
        useMeetingsFigure(meetings, planned),
        fourth,
      ]}
    />
  )
}

function waitingFigure(intl: IntlShape, waiting: Waiting): Figure {
  const base = {
    key: 'waiting',
    label: intl.formatMessage(hm.waiting),
    link: { to: '/', hash: WAITING_ID },
  } satisfies Partial<Figure>
  if (waiting.pending) return base
  if (waiting.failed) return { ...base, ...unknown(intl) }
  return {
    ...base,
    value: intl.formatNumber(waiting.total),
    sub: intl.formatMessage(hmv.overdueCount, { count: waiting.overdue }),
    tone: waiting.overdue > 0 ? 'danger' : undefined,
  }
}

function progressFigure(intl: IntlShape, { query, memos, total }: ReturnType<typeof useInProgress>): Figure {
  const base = { key: 'progress', label: intl.formatMessage(hm.progress), link: IN_PROGRESS_LINK }
  if (query.isPending) return base
  if (!query.data) return { ...base, ...unknown(intl) }
  const longest = memos[0]
  return {
    ...base,
    value: intl.formatNumber(total),
    sub: longest
      ? intl.formatMessage(hmv.longestWait, { days: daysWaiting(longest) })
      : intl.formatMessage(hm.progressNone),
  }
}

/** The meetings still to come before the organisation's working week ends, and when the next one is. */
function useMeetingsFigure(meetings: UseQueryResult<MeetingSummaryResponse[]>, planned: MeetingSummaryResponse[]) {
  const intl = useIntl()
  const summary = useInboxSummary()
  const base = {
    key: 'meetings',
    label: intl.formatMessage(hm.meetingsWeek),
    link: { to: '/me/meetings' },
  } satisfies Partial<Figure>
  if ((meetings.isError && !meetings.data) || (summary.isError && !summary.data)) return { ...base, ...unknown(intl) }
  if (!meetings.data || !summary.data) return base
  const ends = Date.parse(summary.data.weekEndsAt)
  const count = planned.filter((m) => Date.parse(m.startsAt) < ends).length
  const next = planned[0]
  const day = (m: MeetingSummaryResponse) =>
    daysBetween(new Date(), new Date(m.startsAt)) <= 0
      ? intl.formatRelativeTime(0, 'day', { numeric: 'auto' })
      : meetingDay(intl, m, count ? { weekday: 'long' } : { day: 'numeric', month: 'short' })
  return {
    ...base,
    value: intl.formatNumber(count),
    sub: next
      ? intl.formatMessage(hmv.next, { when: meetingTime(intl, next, next.startsAt, day(next)) })
      : intl.formatMessage(hm.nonePlanned),
  }
}

/** "Overdue in your team" for someone with a unit in the reports (its first), else "Decisions usually take". */
function useFourth(): Figure {
  const intl = useIntl()
  const { options, pending } = useScopeOptions(intl)
  const unit = options.find((o) => o.value.startsWith('unit:'))
  const scope = unit?.value ?? 'me'
  const report = useQuery({ ...approvalsDashboardOptions({ query: { scope } }), enabled: !pending, retry: false })
  const base = {
    key: 'fourth',
    label: intl.formatMessage(unit ? hm.teamOverdue : hm.decisionsTake),
    link: { to: '/dashboards/approvals', search: { scope } },
  } satisfies Partial<Figure>
  if (pending || report.isPending) return base
  if (!report.data) return { ...base, ...unknown(intl) }
  if (unit) return { ...base, value: intl.formatNumber(report.data.overdue), sub: report.data.unit?.name ?? unit.label }
  const time = report.data.decisionTime
  return time
    ? {
        ...base,
        value: intl.formatMessage(hmv.days, { days: Math.round(time.medianDays) }),
        sub: intl.formatMessage(hm.decisionsPeriod),
      }
    : { ...base, value: intl.formatMessage(hm.none), sub: intl.formatMessage(hm.decisionsNone) }
}
