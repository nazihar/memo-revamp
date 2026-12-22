import { useQueries, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Clock3, Vote } from 'lucide-react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getMeetingAgendaOptions,
  getMeetingOptions,
  getMyVotesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse, MemberItemResponse, MyVoteLine } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cityOf, viewerZone } from '@/features/meetings/time'
import { useLiveInterval } from '@/lib/live/live'
import { cn } from '@/lib/utils'
import { wm, wmv } from './votes-waiting-messages'

/** How often the card asks again when the live channel is down (a hint on `user.notifications` asks at once). */
const WAITING_POLL_MS = 60_000

interface Row {
  key: string
  meetingId: string
  kind: MyVoteLine['kind']
  form: MyVoteLine['form']
  /** The votes of a circulation (its motions); one for a vote in a meeting. */
  lines: MyVoteLine[]
}

/** One row per vote in a meeting, one per circulation (its motions together), in the server's order: most pressing first. */
function rowsOf(items: MyVoteLine[]): Row[] {
  const rows: Row[] = []
  for (const line of items) {
    if (line.kind === 'CIRCULATION') {
      const row = rows.find((r) => r.kind === 'CIRCULATION' && r.meetingId === line.meetingId)
      if (row) {
        row.lines.push(line)
        continue
      }
    }
    rows.push({ key: line.voteId, meetingId: line.meetingId, kind: line.kind, form: line.form, lines: [line] })
  }
  return rows
}

function findItem(items: MemberItemResponse[], id: string): MemberItemResponse | undefined {
  for (const item of items) {
    if (item.id === id) return item
    const inner = findItem(item.subItems, id)
    if (inner) return inner
  }
  return undefined
}

/**
 * "in 2 days", "in 5 hours": how long until [at]; "closing now" once it has passed (the sweep closes the vote within a
 * minute), never "in 1 hour" for a deadline gone.
 */
function untilWords(intl: IntlShape, at: string): string {
  const hours = (Date.parse(at) - Date.now()) / 3_600_000
  if (hours <= 0) return intl.formatMessage(wm.closingNow)
  return hours < 24
    ? intl.formatRelativeTime(Math.max(1, Math.round(hours)), 'hour', { numeric: 'always' })
    : intl.formatRelativeTime(Math.round(hours / 24), 'day', { numeric: 'always' })
}

/**
 * "Votes waiting for you" (Phase 5 E05 T9, board B4), on Home and on Meetings: each vote open in a meeting the person
 * may vote in, then each circulation out to them, most pressing first, with the committee, the form, the title, when it
 * closes in the person's own time zone, and Vote. Nothing at all while none waits (or while it loads).
 */
export function VotesWaiting({ className }: { className?: string }) {
  const intl = useIntl()
  const interval = useLiveInterval(WAITING_POLL_MS)
  const mine = useQuery({ ...getMyVotesOptions(), refetchInterval: interval })
  const items = mine.data?.items ?? []
  const meetingIds = [...new Set(items.map((i) => i.meetingId))]
  const meetings = useQueries({
    queries: meetingIds.map((meetingId) => ({ ...getMeetingOptions({ path: { meetingId } }), retry: false })),
  })
  const inMeetings = [...new Set(items.filter((i) => i.kind === 'MEETING').map((i) => i.meetingId))]
  const agendas = useQueries({
    queries: inMeetings.map((meetingId) => ({ ...getMeetingAgendaOptions({ path: { meetingId } }), retry: false })),
  })
  if (!items.length) return null
  const zone = intl.timeZone ?? viewerZone()
  const meetingOf = (id: string): MeetingResponse | undefined => meetings[meetingIds.indexOf(id)]?.data
  const itemOf = (meetingId: string, itemId: string) => {
    const agenda = agendas[inMeetings.indexOf(meetingId)]?.data
    return agenda
      ? findItem(
          agenda.sections.flatMap((s) => s.items),
          itemId,
        )
      : undefined
  }
  const rows = rowsOf(items)

  return (
    <section
      aria-labelledby="votes-waiting"
      className={cn('flex min-w-0 flex-col rounded-[10px] border bg-card text-card-foreground', className)}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Vote aria-hidden="true" className="size-4 shrink-0" />
        <h2 id="votes-waiting" className="text-base font-semibold">
          {intl.formatMessage(wm.title)}
        </h2>
        <Badge tone="neutral" aria-hidden="true">
          {intl.formatNumber(rows.length)}
        </Badge>
        <span className="sr-only">{intl.formatMessage(wmv.count, { count: rows.length })}</span>
      </div>
      <ul className="flex flex-col">
        {rows.map((row) => {
          const meeting = meetingOf(row.meetingId)
          const first = row.lines[0]
          const item = row.kind === 'MEETING' && first ? itemOf(row.meetingId, first.itemId) : undefined
          const title =
            row.kind === 'MEETING'
              ? item?.title
                ? item.number
                  ? intl.formatMessage(wmv.itemTitle, { number: item.number, title: item.title })
                  : item.title
                : (meeting?.title ?? meeting?.label ?? '')
              : (meeting?.title ?? meeting?.label ?? '')
          const deadline = first?.deadlineAt ?? meeting?.endsAt
          const line =
            row.kind === 'MEETING'
              ? intl.formatMessage(wm.openNow)
              : deadline
                ? intl.formatMessage(wmv.closes, {
                    count: row.lines.length,
                    when: intl.formatDate(deadline, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: zone,
                    }),
                    relative: untilWords(intl, deadline),
                  })
                : ''
          const urgent = row.kind === 'MEETING'
          // A vote in a meeting is cast on the agenda, which an officer's page does not open on while it is under way.
          const search = urgent ? { tab: 'agenda' as const } : {}
          return (
            <li
              key={row.key}
              className="flex items-center gap-2.5 border-t border-hover px-4 py-3 first:border-t-0 max-sm:flex-col max-sm:items-stretch"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={urgent ? 'warn' : 'neutral'} {...(urgent ? { icon: Clock3 } : {})}>
                    {intl.formatMessage(
                      urgent ? wm.inMeeting : wm[`form${row.form === 'MOTION' ? 'CIRCULAR_RESOLUTION' : row.form}`],
                    )}
                  </Badge>
                  {meeting ? (
                    <span className="flex flex-wrap gap-x-1.5 text-meta text-text-2">
                      {meeting.label ? <span className="font-mono">{meeting.label}</span> : null}
                      {meeting.label ? <span aria-hidden="true" className="before:content-['·']" /> : null}
                      <span>{meeting.forumName}</span>
                    </span>
                  ) : null}
                </span>
                <Link
                  to="/meetings/$meetingId"
                  params={{ meetingId: row.meetingId }}
                  search={search}
                  dir="auto"
                  className="text-sm font-medium hover:underline"
                >
                  {title}
                </Link>
                <span className="text-xs text-muted-foreground">{line}</span>
              </span>
              <Button
                variant={urgent ? 'default' : 'outline'}
                aria-label={intl.formatMessage(wmv.voteAria, { title })}
                render={<Link to="/meetings/$meetingId" params={{ meetingId: row.meetingId }} search={search} />}
              >
                {intl.formatMessage(wm.vote)}
              </Button>
            </li>
          )
        })}
      </ul>
      <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
        {intl.formatMessage(wmv.footer, { city: cityOf(zone) })}
      </p>
    </section>
  )
}
