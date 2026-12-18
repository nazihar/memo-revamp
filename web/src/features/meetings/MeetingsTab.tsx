import { useInfiniteQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CalendarPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { listForumMeetingsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse, MeetingSummaryResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MeetingMenu } from './MeetingDialogs'
import { mm, mms, mmv } from './messages'
import { ScheduleSheet } from './ScheduleSheet'
import { DONE, meetingName, OPEN, type MeetingStatus } from './shared'
import { StatusBadge } from './StatusBadge'
import { cityOf, whenIn, yourTimes } from './time'

type List = 'upcoming' | 'past' | 'cancelled'

/** Meetings shown at first in Upcoming and Cancelled; Show more adds as many again (2026-12-15). */
const STEP = 10

/** A year before [day] (`YYYY-MM-DD`), [years] times. */
function yearsBefore(years: number): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() - years)
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The committee page's Meetings tab (flow N1): upcoming, past and cancelled meetings with their date and times in the
 * meeting's zone (and the viewer's when it differs), how they are held and their state. Drafts reach only the officers
 * (the server leaves them out for everyone else). "Schedule a meeting" is for the secretaries and administrators.
 */
export function MeetingsTab({ forum, policy }: { forum: ForumResponse; policy?: ForumPolicyResponse }) {
  const intl = useIntl()
  const [list, setList] = useState<List>('upcoming')
  const [scheduling, setScheduling] = useState(false)
  const officer = forum.canManageMembers
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        value={list}
        onValueChange={(v) => {
          setList(v as List)
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList look="segmented" aria-label={intl.formatMessage(mm.lists)}>
            <TabsTrigger value="upcoming">{intl.formatMessage(mm.upcoming)}</TabsTrigger>
            <TabsTrigger value="past">{intl.formatMessage(mm.past)}</TabsTrigger>
            <TabsTrigger value="cancelled">{intl.formatMessage(mm.cancelledList)}</TabsTrigger>
          </TabsList>
          {officer && forum.status === 'ACTIVE' ? (
            <Button
              onClick={() => {
                setScheduling(true)
              }}
            >
              <CalendarPlus aria-hidden="true" />
              {intl.formatMessage(mm.schedule)}
            </Button>
          ) : null}
        </div>
        <TabsContent value="upcoming" className="pt-4">
          <MeetingList forum={forum} statuses={OPEN} empty={intl.formatMessage(mm.emptyUpcoming)} />
        </TabsContent>
        <TabsContent value="past" className="pt-4">
          <PastList forum={forum} />
        </TabsContent>
        <TabsContent value="cancelled" className="pt-4">
          <MeetingList forum={forum} statuses={['CANCELLED']} empty={intl.formatMessage(mm.emptyCancelled)} />
        </TabsContent>
      </Tabs>
      {scheduling ? (
        <ScheduleSheet
          forum={forum}
          policy={policy}
          onClose={() => {
            setScheduling(false)
          }}
        />
      ) : null}
    </div>
  )
}

/** Held meetings, the latest first, a year at a time ("Show earlier meetings" reaches a year further back). */
function PastList({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const [years, setYears] = useState(1)
  return (
    <MeetingList
      forum={forum}
      statuses={DONE}
      from={yearsBefore(years)}
      latestFirst
      empty={intl.formatMessage(mm.emptyPast)}
      earlier={() => {
        setYears(years + 1)
      }}
    />
  )
}

function MeetingList({
  forum,
  statuses,
  from,
  latestFirst = false,
  empty,
  earlier,
}: {
  forum: ForumResponse
  statuses: MeetingStatus[]
  from?: string
  latestFirst?: boolean
  empty: string
  earlier?: () => void
}) {
  const intl = useIntl()
  const [shown, setShown] = useState(STEP)
  const page = { path: { forumId: forum.id }, query: { status: statuses, ...(from ? { from } : {}) } }
  const meetings = useInfiniteQuery({
    ...listForumMeetingsInfiniteOptions(page),
    initialPageParam: page,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
  // The latest first needs the whole window: a year of one committee's meetings is a page or two.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = meetings
  useEffect(() => {
    if (latestFirst && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [latestFirst, hasNextPage, isFetchingNextPage, fetchNextPage])

  const all = meetings.data ? meetings.data.pages.flatMap((p) => p.items) : []
  if (latestFirst) all.reverse()
  // The latest first shows its whole year; the others a few at a time, the next page loading once those run out.
  const rows = latestFirst ? all : all.slice(0, shown)
  const more = !latestFirst && (all.length > shown || meetings.hasNextPage)
  const officer = forum.canManageMembers
  const columns: DataTableColumn<MeetingSummaryResponse>[] = [
    {
      id: 'date',
      phone: 'meta',
      header: intl.formatMessage(mm.colDate),
      cell: ({ row }) => <When meeting={row.original} />,
    },
    {
      id: 'meeting',
      phone: 'title',
      header: intl.formatMessage(mm.colMeeting),
      cell: ({ row }) => <Name meeting={row.original} />,
    },
    {
      id: 'mode',
      header: intl.formatMessage(mm.colMode),
      cell: ({ row }) => intl.formatMessage(mms[row.original.mode]),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(mm.colStatus),
      cell: ({ row }) => <StatusBadge meeting={row.original} officer={officer} />,
    },
    ...(officer
      ? [
          {
            id: 'actions',
            phone: 'actions',
            header: () => <span className="sr-only">{intl.formatMessage(mm.colActions)}</span>,
            cell: ({ row }) => (
              <div className="text-end">
                <MeetingMenu
                  meetingId={row.original.id}
                  name={meetingName(row.original)}
                  status={row.original.status}
                />
              </div>
            ),
          } satisfies DataTableColumn<MeetingSummaryResponse>,
        ]
      : []),
  ]
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        caption={intl.formatMessage(mmv.caption, { name: forum.name })}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        state={meetings.isPending ? 'loading' : meetings.isError ? 'error' : 'ready'}
        error={{ error: meetings.error, onRetry: () => void meetings.refetch() }}
        empty={<EmptyState title={empty} />}
        more={
          more
            ? {
                hasMore: true,
                loading: meetings.isFetchingNextPage,
                failed: meetings.isFetchNextPageError,
                onShowMore: () => {
                  setShown(shown + STEP)
                  if (all.length <= shown + STEP && meetings.hasNextPage) void meetings.fetchNextPage()
                },
              }
            : undefined
        }
      />
      {earlier && !meetings.isPending && !meetings.isError && !meetings.hasNextPage ? (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              earlier()
            }}
          >
            {intl.formatMessage(mm.showEarlier)}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** The date and times in the meeting's zone, and the viewer's when they differ. */
function When({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const { date, times } = whenIn(intl, m, m.timeZone)
  const mine = yourTimes(intl, m)
  return (
    <>
      <span className="block font-medium">{date}</span>
      <span className="block">{intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(m.timeZone) })}</span>
      {mine ? (
        <span className="block text-muted-foreground">{intl.formatMessage(mmv.yourTimes, { times: mine })}</span>
      ) : null}
    </>
  )
}

function Name({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  return (
    <>
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: m.id }}
        className="inline-flex items-center font-medium underline-offset-4 hover:underline touch:min-h-11"
      >
        {meetingName(m)}
      </Link>
      {m.label && m.title ? <span className="block">{m.title}</span> : null}
      {m.kind === 'SPECIAL' ? (
        <span className="block text-muted-foreground">{intl.formatMessage(mm.special)}</span>
      ) : null}
    </>
  )
}
