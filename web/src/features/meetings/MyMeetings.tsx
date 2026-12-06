import { Link } from '@tanstack/react-router'
import { defineMessages, useIntl } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MinutesToRead } from '@/features/minutes/MinutesToRead'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { mms, mmt, mmv, mym } from './messages'
import { upcoming, useMyMeetings } from './mine'
import { CardReply } from './replies/CardReply'
import { rm } from './replies/messages'
import { fullName, whenLine } from './shared'
import { StatusBadge } from './StatusBadge'
import { notEnded, yourTimes } from './time'

/**
 * One meeting as a card (flow N3): the date and times in the meeting's zone and the viewer's own when it differs, the
 * committee and the meeting's number, how it is held, "Agenda published · 2 changes since you last looked", and
 * "Open meeting". Above the button, the viewer's answer to "Will you attend?" and, while one is wanted, the answers
 * themselves (Phase 4 E05 T7, flow V6). The `MyMeetings` board's card (redesign E09 T5): the date line, the meeting
 * and how in 16 px, the agenda's state small and quiet, the answer, then the button.
 */
export function MeetingCard({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const mine = yourTimes(intl, m)
  const name = fullName(intl, m)
  const titleId = `meeting-card-${m.id}`
  const when = whenLine(intl, m)
  return (
    <li>
      <article
        aria-labelledby={titleId}
        className="flex flex-col gap-1.5 rounded-[10px] border bg-card p-4 text-card-foreground sm:px-[18px]"
      >
        <p className="flex flex-wrap gap-x-1 text-sm font-semibold">
          <span>{when}</span>
          {mine ? <span className="font-normal">{intl.formatMessage(mmv.yourTimes, { times: mine })}</span> : null}
        </p>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 id={titleId} className="text-base font-semibold">
            {intl.formatMessage(mmv.dot, { first: name, second: intl.formatMessage(mms[m.mode]) })}
          </h3>
          {m.status !== 'SCHEDULED' ? <StatusBadge meeting={m} officer={m.relation === 'OFFICER'} /> : null}
        </div>
        {m.agendaRevision ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {m.changesSinceSeen
              ? intl.formatMessage(mmv.dot, {
                  first: intl.formatMessage(mym.cardAgenda),
                  second: intl.formatMessage(mmv.cardChanges, { count: m.changesSinceSeen }),
                })
              : intl.formatMessage(mym.cardAgenda)}
          </p>
        ) : null}
        {m.relation === 'GUEST' ? (
          <p className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(mym.asGuest)}</p>
        ) : null}
        <CardReply meeting={m} titleId={titleId} />
        <div className="mt-1">
          <Button
            variant="outline"
            size="room"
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
      </article>
    </li>
  )
}

/** The home card's own words (redesign E04 T10); `meetings` ids, so they load with the home page's meetings part. */
const homeMessages = defineMessages({
  agendaNotYet: { id: 'meetings.home.agendaNotYet', defaultMessage: 'Agenda not published yet' },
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
        <h2 id="home-meetings" className="text-sm font-semibold">
          {intl.formatMessage(mym.myTitle)}
        </h2>
        <Link
          to="/me/meetings"
          className="inline-flex items-center text-[0.8125rem] font-medium underline-offset-4 hover:underline touch:-my-3 touch:min-h-11"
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
        <span className="text-[0.625rem] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          {intl.formatDate(m.startsAt, { month: 'short', timeZone: m.timeZone })}
        </span>
        <span className="text-lg leading-5.5 font-semibold">
          {intl.formatDate(m.startsAt, { day: 'numeric', timeZone: m.timeZone })}
        </span>
      </span>
      <article aria-label={name} className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
        <h3 className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold">{m.forumName}</span>
          {(m.label ?? m.title) ? (
            <span className="font-mono text-xs text-muted-foreground">{m.label ?? m.title}</span>
          ) : null}
          {m.status !== 'SCHEDULED' ? <StatusBadge meeting={m} officer={m.relation === 'OFFICER'} /> : null}
        </h3>
        <p className="text-[0.8125rem] text-text-2">
          {intl.formatMessage(mmv.dot, { first: when, second: how })}
          {mine ? <> {intl.formatMessage(mmv.yourTimes, { times: mine })}</> : null}
        </p>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
          {m.agendaRevision ? (
            <Badge tone="ok">{intl.formatMessage(mym.cardAgenda)}</Badge>
          ) : (
            <Badge tone="neutral" icon={null}>
              {intl.formatMessage(homeMessages.agendaNotYet)}
            </Badge>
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
  if (r.answer && !r.stale) return { words: rm[r.answer], ask: false }
  if (!r.canAnswer) return undefined
  return { words: r.stale ? rm.replyAgain : homeMessages.notYet, ask: true }
}

/**
 * `/me/meetings` (flow N3; redesign E09 T5, the `MyMeetings` boards): Minutes to read, then the meetings coming up,
 * the soonest first (a cancelled one says so), then those of the last 30 days, the latest first; one column up to
 * 760 px. Home's `MyMeetingsCard` and My committees' `NextMeeting` are exported from here.
 */
export function MyMeetingsPage() {
  const intl = useIntl()
  const terms = useTerms()
  const mine = useMyMeetings()
  const coming = (mine.data ?? []).filter((m) => notEnded(m))
  const recent = (mine.data ?? []).filter((m) => !notEnded(m)).reverse()
  return (
    <section aria-labelledby="my-meetings-title" className="flex max-w-[760px] flex-col gap-5">
      <PageHeader
        className="mb-0"
        title={<span id="my-meetings-title">{intl.formatMessage(mym.myTitle)}</span>}
        description={intl.formatMessage(mmt.myLead, terms)}
      />
      {mine.isPending ? (
        <LoadingState rows={3} />
      ) : mine.isError ? (
        <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />
      ) : (
        <>
          <MinutesToRead meetings={mine.data} />
          <section aria-labelledby="my-meetings-upcoming" className="flex flex-col gap-2.5">
            <h2 id="my-meetings-upcoming" className="text-base font-semibold">
              {intl.formatMessage(mym.myUpcoming)}
            </h2>
            {coming.length ? (
              <ul className="flex flex-col gap-3">
                {coming.map((m) => (
                  <MeetingCard key={m.id} meeting={m} />
                ))}
              </ul>
            ) : (
              <EmptyState title={intl.formatMessage(mym.myEmpty)} />
            )}
          </section>
          {recent.length ? (
            <section aria-labelledby="my-meetings-recent" className="flex flex-col gap-2.5">
              <h2 id="my-meetings-recent" className="text-base font-semibold">
                {intl.formatMessage(mym.myRecent)}
              </h2>
              <ul className="flex flex-col gap-3">
                {recent.map((m) => (
                  <MeetingCard key={m.id} meeting={m} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </section>
  )
}

/** "Next meeting: …" on a "My committees" card, linking to the meeting; nothing when none is coming up. */
export function NextMeeting({ forumId, meetings }: { forumId: string; meetings: MeetingSummaryResponse[] }) {
  const intl = useIntl()
  const next = upcoming(meetings).find((m) => m.forumId === forumId)
  if (!next) return null
  return (
    <p className="text-sm">
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: next.id }}
        className="inline-flex items-center underline underline-offset-4 touch:min-h-11"
      >
        {intl.formatMessage(mmv.nextMeeting, { when: whenLine(intl, next) })}
      </Link>
    </p>
  )
}
