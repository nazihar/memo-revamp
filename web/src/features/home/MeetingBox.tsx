import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingSummaryResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useCurrentItem } from '@/lib/live/current-item'
import { cn } from '@/lib/utils'
import { mb, mbv } from './meeting-box-messages'
import { meetingName, meetingTime, placeOf } from './meetings'

/**
 * The box at the top of Home (feature updates, item 37): green while a meeting the person is part of is under way, with
 * the item it is on, followed live; blue from 15 minutes before one starts. One box for each such meeting.
 */
export function MeetingBoxes({ meetings, now }: { meetings: MeetingSummaryResponse[]; now: number }) {
  return meetings.map((m) =>
    m.status === 'IN_PROGRESS' ? <NowBox key={m.id} meeting={m} /> : <SoonBox key={m.id} meeting={m} now={now} />,
  )
}

function NowBox({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const item = useItemNow(m)
  const time = meetingTime(intl, m, m.startsAt)
  const line = !item?.title
    ? intl.formatMessage(mbv.started, { time })
    : item.number
      ? intl.formatMessage(mbv.startedItem, { time, number: item.number, title: item.title })
      : intl.formatMessage(mbv.startedTitle, { time, title: item.title })
  return (
    <Box
      meeting={m}
      live
      label={
        <>
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-current" />
          {intl.formatMessage(mb.now)}
        </>
      }
      line={line}
      action={intl.formatMessage(mb.join)}
    />
  )
}

/** The agenda item the meeting is on, as the reader's own agenda names it: nothing for one they may not see. */
function useItemNow(m: MeetingSummaryResponse): MemberItemResponse | undefined {
  // Only a committee's meeting keeps the register that says which item it is on.
  const current = useCurrentItem(m.id, Boolean(m.forumId)).data
  const agenda = useQuery({
    ...getMeetingAgendaOptions({ path: { meetingId: m.id } }),
    enabled: Boolean(current),
    retry: false,
  })
  if (!current) return undefined
  return find(agenda.data?.sections.flatMap((s) => s.items) ?? [], current.itemId)
}

function find(items: MemberItemResponse[], id: string): MemberItemResponse | undefined {
  for (const item of items) {
    const found = item.id === id ? item : find(item.subItems, id)
    if (found) return found
  }
  return undefined
}

function SoonBox({ meeting: m, now }: { meeting: MeetingSummaryResponse; now: number }) {
  const intl = useIntl()
  const minutes = Math.ceil((Date.parse(m.startsAt) - now) / 60_000)
  const place = placeOf(intl, m)
  const times = {
    from: intl.formatTime(m.startsAt, { hour: 'numeric', minute: '2-digit', timeZone: m.timeZone }),
    to: meetingTime(intl, m, m.endsAt),
  }
  return (
    <Box
      meeting={m}
      label={
        minutes > 0
          ? intl.formatMessage(mbv.startsIn, { minutes })
          : minutes > -1
            ? intl.formatMessage(mb.startsNow)
            : intl.formatMessage(mbv.dueToStart, { time: meetingTime(intl, m, m.startsAt) })
      }
      line={place ? intl.formatMessage(mbv.timesAt, { ...times, place }) : intl.formatMessage(mbv.times, times)}
      action={intl.formatMessage(m.agendaRevision ? mb.papers : mb.open)}
    />
  )
}

function Box({
  meeting: m,
  live = false,
  label,
  line,
  action,
}: {
  meeting: MeetingSummaryResponse
  live?: boolean
  label: ReactNode
  line: string
  action: string
}) {
  const intl = useIntl()
  const id = `home-box-${m.id}`
  const name = meetingName(m)
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[10px] border px-5 py-4',
        live ? 'border-status-ok-fg/50 bg-status-ok-bg' : 'border-info-fg/50 bg-info-bg',
      )}
    >
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
        <p className={cn('flex items-center gap-2 text-sm font-semibold', live ? 'text-status-ok-fg' : 'text-info-fg')}>
          {label}
        </p>
        <h2 id={id} className="text-lg leading-6 font-semibold">
          <bdi>{name}</bdi>
        </h2>
        <p className="text-sm">{line}</p>
      </div>
      <Button
        className="max-sm:w-full"
        aria-label={intl.formatMessage(mbv.action, { action, name })}
        render={<Link to="/meetings/$meetingId" params={{ meetingId: m.id }} />}
      >
        {action}
      </Button>
    </section>
  )
}
