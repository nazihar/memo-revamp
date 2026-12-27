import { Link } from '@tanstack/react-router'
import { defineMessages, useIntl } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { mms, mmv, mym } from './messages'
import { upcoming, useMyMeetings } from './mine'
import { rm } from './replies/messages'
import { fullName, whenLine } from './shared'
import { StatusBadge } from './StatusBadge'
import { yourTimes } from './time'

/** The home card's own words (redesign E04 T10); `meetings` ids, so they load with the home page's meetings part. */
const homeMessages = defineMessages({
  notYet: { id: 'meetings.home.notYet', defaultMessage: 'Not yet' },
})

/**
 * The home page's "My meetings" card (flow N3; redesign E04 T10, the Home board): the next three meetings, one row each,
 * and "All my meetings"; absent without any. A row has the date in a tile, the committee and the meeting's number, when
 * and how it is held, the agenda's state, "{n} changes since you last looked", "You attend as a guest.", the viewer's
 * answer to "Will you attend?" and "Open meeting". Answering is on the meeting page and on My meetings.
 */
export function MyMeetingsCard() {
  const intl = useIntl()
  const mine = useMyMeetings()
  const next = upcoming(mine.data ?? []).slice(0, 3)
  if (!next.length) return null
  return (
    <section aria-labelledby="home-meetings" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="home-meetings" className="text-base font-semibold">
          {intl.formatMessage(mym.myTitle)}
        </h2>
        <Link
          to="/me/meetings"
          className="inline-flex items-center text-meta font-medium underline-offset-4 hover:underline touch:-my-3 touch:min-h-11"
        >
          {intl.formatMessage(mym.myAll)}
        </Link>
      </div>
      <ul className="overflow-hidden rounded-[10px] border bg-card text-card-foreground">
        {next.map((m) => (
          <HomeMeetingRow key={m.id} meeting={m} />
        ))}
      </ul>
    </section>
  )
}

/** One meeting on the home card (the Home board's row). */
function HomeMeetingRow({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const name = fullName(intl, m)
  const when = whenLine(intl, m)
  const mine = yourTimes(intl, m)
  const how = m.location
    ? intl.formatMessage(mmv.dot, { first: intl.formatMessage(mms[m.mode]), second: m.location })
    : intl.formatMessage(mms[m.mode])
  const reply = replyOf(m)
  return (
    <li className="flex flex-wrap items-start gap-x-3.5 gap-y-2 border-t border-hover px-4 py-3.5 first:border-t-0">
      <span
        aria-hidden="true"
        className="flex h-13 w-12 shrink-0 flex-col items-center justify-center rounded-lg border bg-muted"
      >
        <span className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          {intl.formatDate(m.startsAt, { month: 'short', timeZone: m.timeZone })}
        </span>
        <span className="text-lg leading-5.5 font-semibold">
          {intl.formatDate(m.startsAt, { day: 'numeric', timeZone: m.timeZone })}
        </span>
      </span>
      <article aria-label={name} className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
        <h3 className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold">{m.forumName ?? m.title}</span>
          {m.forumName && (m.label ?? m.title) ? (
            <span className="font-mono text-xs text-muted-foreground">{m.label ?? m.title}</span>
          ) : null}
          {m.status !== 'SCHEDULED' ? <StatusBadge meeting={m} officer={m.relation === 'OFFICER'} /> : null}
        </h3>
        <p className="text-meta text-text-2">
          {intl.formatMessage(mmv.dot, { first: when, second: how })}
          {mine ? <> {intl.formatMessage(mmv.yourTimes, { times: mine })}</> : null}
        </p>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
          {m.agendaRevision ? (
            <Badge tone="ok">{intl.formatMessage(mym.cardAgenda)}</Badge>
          ) : (
            <Badge tone="neutral">{intl.formatMessage(mym.agendaNotYet)}</Badge>
          )}
          {m.agendaRevision && m.changesSinceSeen ? (
            <span>{intl.formatMessage(mmv.cardChanges, { count: m.changesSinceSeen })}</span>
          ) : null}
          {m.relation === 'GUEST' ? <span>{intl.formatMessage(mym.asGuest)}</span> : null}
        </p>
      </article>
      <div className="flex shrink-0 flex-col items-end gap-1.5 max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:justify-between">
        {reply ? (
          <span className="inline-flex flex-wrap gap-x-1 text-xs text-muted-foreground">
            <span>{intl.formatMessage(rm.title)}</span>
            <span className={cn('font-medium', reply.ask ? 'text-status-warn-fg' : 'text-foreground')}>
              {intl.formatMessage(reply.words)}
            </span>
          </span>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          render={
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: m.id }}
              aria-label={intl.formatMessage(mmv.openNamed, { name, date: when })}
            />
          }
        >
          {intl.formatMessage(mym.openMeeting)}
        </Button>
      </div>
    </li>
  )
}

/** The viewer's answer to "Will you attend?" in a word or two, or "Not yet" while one is wanted (flow V6). */
function replyOf(m: MeetingSummaryResponse) {
  const r = m.rsvp
  if (!r || m.status === 'DRAFT' || m.status === 'CANCELLED') return undefined
  if (r.answer && !r.stale) {
    const cannot = r.answer === 'APOLOGIES' && !m.forumId
    return { words: cannot ? rm.cannotAttend : rm[r.answer], ask: false }
  }
  if (!r.canAnswer) return undefined
  return { words: r.stale ? rm.replyAgain : homeMessages.notYet, ask: true }
}
