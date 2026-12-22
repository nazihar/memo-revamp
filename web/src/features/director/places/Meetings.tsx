import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BookOpen, CalendarDays } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingSummaryResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { mms, mmv } from '@/features/meetings/messages'
import { BookLine } from '@/features/meetings/page/BookCard'
import { useMyBook } from '@/features/meetings/page/my-book'
import { MY_COPY } from '@/features/meetings/page/search'
import { rm, rmv } from '@/features/meetings/replies/messages'
import { fullName, whenLine } from '@/features/meetings/shared'
import { useCurrentItem } from '@/lib/live/current-item'
import { dm, dmv } from './messages'

/** "In person · Board Room, Level 12", or the mode alone. */
function whereWords(intl: ReturnType<typeof useIntl>, m: MeetingSummaryResponse): string {
  return m.location
    ? intl.formatMessage(mmv.dot, { first: intl.formatMessage(mms[m.mode]), second: m.location })
    : intl.formatMessage(mms[m.mode])
}

/** The reader's answer in words, once given: "You said: Yes, in person" (the reply itself is asked in Waiting for you). */
function answerWords(intl: ReturnType<typeof useIntl>, m: MeetingSummaryResponse): string | undefined {
  const r = m.rsvp
  if (!r?.answer || r.stale) return undefined
  return r.answer === 'APOLOGIES'
    ? intl.formatMessage(rm.sentApologies)
    : intl.formatMessage(rmv.youSaid, { answer: intl.formatMessage(rm[r.answer]) })
}

/** Open the book (the reader's own copy, `?copy=mine`) and Open the meeting. */
function MeetingButtons({
  meeting,
  bookReady,
  live,
}: {
  meeting: MeetingSummaryResponse
  bookReady: boolean
  live?: boolean
}) {
  const intl = useIntl()
  const name = fullName(intl, meeting)
  return (
    <div className="flex flex-wrap gap-2 max-sm:flex-col">
      {live ? (
        <Button render={<Link to="/meetings/$meetingId" params={{ meetingId: meeting.id }} />}>
          {intl.formatMessage(dm.joinMeeting)}
        </Button>
      ) : null}
      {bookReady ? (
        <Button
          variant={live ? 'outline' : 'default'}
          aria-label={intl.formatMessage(dmv.openBookAria, { name })}
          render={<Link to="/meetings/$meetingId" params={{ meetingId: meeting.id }} search={{ copy: MY_COPY }} />}
        >
          <BookOpen aria-hidden="true" />
          {intl.formatMessage(dm.openBook)}
        </Button>
      ) : null}
      {live ? null : (
        <Button
          variant="outline"
          aria-label={intl.formatMessage(dmv.openMeetingAria, { name })}
          render={<Link to="/meetings/$meetingId" params={{ meetingId: meeting.id }} />}
        >
          {intl.formatMessage(dm.openMeeting)}
        </Button>
      )}
    </div>
  )
}

/**
 * One of "Your next meetings" (board D2): the committee, the meeting, when on its own clock and where, the reader's
 * answer, and the book's line from `book/mine` (E03), with Open the book and Open the meeting.
 */
export function MeetingCard({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const titleId = useId()
  const published = Boolean(m.agendaRevision)
  const mine = useMyBook(m.id, { enabled: published })
  const answer = answerWords(intl, m)
  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{m.forumName}</span>
        <h3 id={titleId} className="text-lg font-semibold" dir="auto">
          {m.label ?? m.title ?? m.forumName}
        </h3>
        <p className="flex items-center gap-2 text-base">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-text-2" />
          {whenLine(intl, m)}
        </p>
        <p className="text-base text-text-2">{whereWords(intl, m)}</p>
        {answer ? <p className="text-base text-text-2">{answer}</p> : null}
      </div>
      {published ? (
        <BookLine
          mine={mine.data}
          className="flex flex-col gap-1 rounded-lg border bg-muted/40 px-3.5 py-3 text-base"
        />
      ) : (
        <p className="text-base text-muted-foreground">{intl.formatMessage(dm.agendaNotYet)}</p>
      )}
      <MeetingButtons meeting={m} bookReady={mine.data?.state === 'READY'} />
    </li>
  )
}

function numberOf(items: MemberItemResponse[], id: string): string | undefined {
  for (const item of items) {
    if (item.id === id) return item.number ?? undefined
    const inner = numberOf(item.subItems, id)
    if (inner) return inner
  }
  return undefined
}

/**
 * A meeting in progress leads Home (board D2's live card): "In progress now · Now: item 5" from E07's item in progress
 * and the reader's own agenda, with Join the meeting in memo and Open the book. An item the reader's agenda does not
 * hold is not named (ADR-0062).
 */
export function LiveCard({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const titleId = useId()
  const current = useCurrentItem(m.id)
  const agenda = useQuery({ ...getMeetingAgendaOptions({ path: { meetingId: m.id } }), retry: false })
  const mine = useMyBook(m.id, { enabled: Boolean(m.agendaRevision) })
  const itemId = current.data?.itemId
  const number =
    itemId && agenda.data
      ? numberOf(
          agenda.data.sections.flatMap((s) => s.items),
          itemId,
        )
      : undefined
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2.5 rounded-xl border-2 border-status-ok-border bg-card p-4.5 text-card-foreground"
    >
      <p className="flex items-center gap-2 text-base font-semibold text-status-ok-fg">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-status-ok-fg" />
        {number ? intl.formatMessage(dmv.liveNow, { item: number }) : intl.formatMessage(dmv.liveNowNone)}
      </p>
      <h2 id={titleId} className="text-title font-semibold" dir="auto">
        {fullName(intl, m)}
      </h2>
      <p className="text-base text-text-2">{whenLine(intl, m)}</p>
      <MeetingButtons meeting={m} bookReady={mine.data?.state === 'READY'} live />
    </section>
  )
}
