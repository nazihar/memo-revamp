import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { MemberMeetingResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { useListBatch } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { usePhone } from '@/lib/use-media-query'
import { periodOf, type PeriodSearch } from './analytics-params'
import { am, amv } from './messages'
import { PeriodButton } from './PeriodButton'
import { formatDay } from './period'
import { Loaded } from './shared'
import { titleLink } from '@/components/ui/link-styles'
import { nameOf, rateWords, roleWords, searchOf, useCommitteeDetail } from './words'

const SEAT_TONE = { IN_PERSON: 'ok', REMOTE: 'ok', APOLOGIES: 'neutral', ABSENT: 'danger' } as const

/**
 * `/analytics/committees/$forumId/attendance/$userId` (Phase 4 E08 T7, design §2.6 "a member's row"; the
 * CommitteeAttendanceMember boards, 2026-12-17): "Back to" the committee above the person's name, the period, the
 * sentence, then the held meetings of their seat as the kit table, the latest first: the meeting (it opens), its date and
 * the attendance as a badge with joined late or left early beside it. From the committee's detail, so a member reaches
 * their own row only. Cards on a phone.
 */
export function MemberPage({ forumId, userId, search }: { forumId: string; userId: string; search: PeriodSearch }) {
  const intl = useIntl()
  const phone = usePhone()
  const navigate = useNavigate()
  const batch = useListBatch()
  const [shown, setShown] = useState(batch)
  const detail = useCommitteeDetail(forumId, search)
  const period = periodOf(search)
  const row = detail.data?.attendance.members.find((m) => m.userId === userId)
  return (
    <section aria-labelledby="analytics-member-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <BackLink to={`/analytics/committees/${forumId}`} search={searchOf(period)} className="mb-0 w-fit">
          {detail.data
            ? intl.formatMessage(amv.backTo, { name: detail.data.name })
            : intl.formatMessage(am.linkBackToAttendance)}
        </BackLink>
        <PageHeader
          className="mb-0"
          title={
            <span id="analytics-member-title">
              {row
                ? intl.formatMessage(amv.memberHeading, { name: nameOf(intl, row) })
                : intl.formatMessage(am.memberTitle)}
            </span>
          }
          description={
            detail.data && row
              ? intl.formatMessage(amv.dot, { first: detail.data.name, second: roleWords(intl, row.role) })
              : detail.data?.name
          }
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PeriodButton
          search={search}
          onChange={(next) => {
            void navigate({
              to: '/analytics/committees/$forumId/attendance/$userId',
              params: { forumId, userId },
              search: next,
              replace: true,
            })
          }}
        />
      </div>
      <Loaded query={detail}>
        {(data) => {
          if (!row) return <EmptyState title={intl.formatMessage(am.memberNone)} />
          const labels = new Map(data.papers.meetings.map((m) => [m.meetingId, m.label]))
          const meetings = [...row.meetings].sort((x, y) => y.date.localeCompare(x.date))
          const name = (m: MemberMeetingResponse) =>
            labels.get(m.meetingId) ?? intl.formatMessage(amv.meetingOf, { date: formatDay(intl, m.date) })
          return (
            <>
              <p className="text-sm">
                {intl.formatMessage(amv.memberLead, {
                  attended: row.attended,
                  expected: row.expected,
                  rate: rateWords(intl, row.ratePercent),
                })}
              </p>
              {meetings.length > 0 ? (
                <>
                  <p aria-live="polite" className="text-meta text-muted-foreground">
                    {intl.formatMessage(amv.memberLine, {
                      count: meetings.length,
                      from: formatDay(intl, data.from),
                      to: formatDay(intl, data.to),
                    })}
                  </p>
                  <DataTable
                    caption={intl.formatMessage(am.memberTitle)}
                    columns={columns(intl, phone, name)}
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
            </>
          )
        }}
      </Loaded>
    </section>
  )
}

/** The attendance as a badge ("In person"), with what else happened beside it ("joined late"). */
function Seat({ meeting: m }: { meeting: MemberMeetingResponse }) {
  const intl = useIntl()
  const notes = notesOf(intl, m)
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge tone={SEAT_TONE[m.attendance]} className="whitespace-nowrap">
        {intl.formatMessage(am[`seatShort${m.attendance}`])}
      </Badge>
      {notes ? <span className="text-xs text-muted-foreground">{notes}</span> : null}
    </span>
  )
}

function notesOf(intl: IntlShape, m: MemberMeetingResponse) {
  const notes = [
    m.byAlternate ? intl.formatMessage(am.byAlternateWord) : null,
    m.joinedLate ? intl.formatMessage(am.joinedLateWord) : null,
    m.leftEarly ? intl.formatMessage(am.leftEarlyWord) : null,
  ].filter((n): n is string => n !== null)
  return notes.length ? intl.formatList(notes, { type: 'conjunction' }) : ''
}

function columns(
  intl: IntlShape,
  phone: boolean,
  name: (m: MemberMeetingResponse) => string,
): DataTableColumn<MemberMeetingResponse>[] {
  const link = (m: MemberMeetingResponse) => (
    <Link to="/meetings/$meetingId" params={{ meetingId: m.meetingId }} className={titleLink}>
      {name(m)}
    </Link>
  )
  return phone
    ? [
        { id: 'meeting', phone: 'title', header: '', cell: ({ row }) => link(row.original) },
        { id: 'date', phone: 'meta', header: '', cell: ({ row }) => formatDay(intl, row.original.date) },
        { id: 'seat', phone: { line: 1 }, header: '', cell: ({ row }) => <Seat meeting={row.original} /> },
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
          grow: true,
          header: intl.formatMessage(am.colDate),
          cell: ({ row }) => <span className="whitespace-nowrap">{formatDay(intl, row.original.date)}</span>,
        },
        {
          id: 'seat',
          grow: true,
          header: intl.formatMessage(am.colAttendance),
          cell: ({ row }) => <Seat meeting={row.original} />,
        },
      ]
}
