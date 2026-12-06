import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { CommitteeWorkCounts, CommitteeWorkItem, CommitteeWorkMeeting } from '@/api/generated/types.gen'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { cw, cwLines, cwv } from './committee-work-messages'
import { CARD_LIST, CARD_ROW, HeaderLink, HomeSection } from './HomeSection'

type Count = keyof CommitteeWorkCounts

/**
 * Where a line's work is done: a tab of the committee's page, or the next meeting's agenda builder or its Invitations
 * and replies tab. A meeting's line falls back to the committee's Meetings tab when the answer names no next meeting.
 */
type Place = 'submissions' | 'meetings' | 'actions' | 'agenda' | 'replies'

/** The pill's look: amber for what holds up a meeting, red for an invitation that did not arrive. */
type Tone = 'warn' | 'danger' | 'neutral'

/** The lines in the board's order (the Home board, viewer `secretary`), then the three it draws only when they exist. */
const LINES: { count: Count; place: Place; tone: Tone; meeting?: true }[] = [
  { count: 'triage', place: 'submissions', tone: 'warn' },
  { count: 'unpublishedAgenda', place: 'agenda', tone: 'warn', meeting: true },
  { count: 'suggestionsToAnswer', place: 'meetings', tone: 'neutral' },
  { count: 'invitationsUndelivered', place: 'replies', tone: 'danger', meeting: true },
  { count: 'actionsToVerify', place: 'actions', tone: 'neutral' },
  { count: 'lateAwaitingChair', place: 'agenda', tone: 'warn', meeting: true },
  { count: 'draftActions', place: 'actions', tone: 'neutral' },
  { count: 'minutesToCirculate', place: 'meetings', tone: 'neutral' },
]

const PILL: Record<Tone, string> = {
  warn: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
  danger: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
  neutral: 'border-border text-text-2',
}

const ROW =
  'flex items-center gap-3 py-2.5 ps-4 pe-3.5 text-card-foreground hover:bg-accent focus-visible:relative touch:min-h-11'

/**
 * "Your committee work" (web redesign E11 T7, design §5; IMPROVEMENTS 58): under Needs your decision, for a secretary,
 * each committee they run that has work waiting, from `GET /me/committee-work`. A committee's block has its name and
 * "You are its secretary", then a line for each count above zero: the count in a pill, what waits, the next meeting's
 * time for the meeting's own counts, each line a link to the page where the work is done. Home only loads this card
 * when there is a line to show ([committees] are those with work), so it never says "Nothing waiting".
 */
export function CommitteeWork({ committees }: { committees: CommitteeWorkItem[] }) {
  const intl = useIntl()
  const terms = useTerms()
  const only = committees.length === 1 ? committees[0] : undefined
  return (
    <HomeSection
      id="home-work"
      title={intl.formatMessage(cwv.title, terms)}
      link={
        only ? (
          <HeaderLink to="/committees/$forumId" params={{ forumId: only.forum.id }}>
            {intl.formatMessage(cwv.open, terms)}
          </HeaderLink>
        ) : undefined
      }
    >
      {committees.map((committee) => (
        <Committee key={committee.forum.id} committee={committee} />
      ))}
    </HomeSection>
  )
}

function Committee({ committee }: { committee: CommitteeWorkItem }) {
  const intl = useIntl()
  const { forum, nextMeeting, counts } = committee
  const id = `home-work-${forum.id}`
  return (
    <div className={CARD_LIST}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-hover px-4 py-3">
        <h3 id={id} className="text-sm font-semibold">
          <Link
            to="/committees/$forumId"
            params={{ forumId: forum.id }}
            className="underline-offset-4 hover:underline touch:min-h-11 touch:content-center"
          >
            {forum.name}
          </Link>
        </h3>
        <span className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(cw.secretary)}</span>
      </div>
      <ul aria-labelledby={id}>
        {LINES.filter((line) => counts[line.count] > 0).map((line) => (
          <li key={line.count} className={CARD_ROW}>
            <Line
              id={`${id}-${line.count}`}
              forumId={forum.id}
              meeting={nextMeeting ?? undefined}
              line={line}
              count={counts[line.count]}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * One line: the count in its pill, the words, and the next meeting's time under them for the meeting's own counts. The
 * link is named by those parts (`aria-labelledby`), so a screen reader reads them apart: "1 paper waiting for triage".
 */
function Line({
  id,
  forumId,
  meeting,
  line,
  count,
}: {
  id: string
  forumId: string
  meeting: CommitteeWorkMeeting | undefined
  line: (typeof LINES)[number]
  count: number
}) {
  const intl = useIntl()
  const when = line.meeting && meeting ? whenOf(intl, meeting) : undefined
  const parts = [`${id}-n`, `${id}-w`, ...(when ? [`${id}-m`] : [])].join(' ')
  return (
    <WorkLink forumId={forumId} meeting={meeting} place={line.place} labelledBy={parts}>
      <span
        id={`${id}-n`}
        className={cn(
          'inline-flex h-6 min-w-7 shrink-0 items-center justify-center rounded-full border px-1.5',
          'text-[0.8125rem] font-semibold tabular-nums',
          PILL[line.tone],
        )}
      >
        {intl.formatNumber(count)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-w`} className="text-[0.8125rem] font-medium max-sm:text-sm">
          {intl.formatMessage(cwLines[line.count], { count })}
        </span>
        {when ? (
          <span id={`${id}-m`} className="text-xs text-muted-foreground">
            {intl.formatMessage(cwv.next, { when })}
          </span>
        ) : null}
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </WorkLink>
  )
}

/** The next meeting's start on its own clock: "Wed, 18 Nov, 09:00". */
function whenOf(intl: IntlShape, meeting: CommitteeWorkMeeting): string {
  return intl.formatDate(meeting.startsAt, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: meeting.timeZone,
  })
}

/** The line's link to [place], the next meeting's when the line is about it and the answer names one. */
function WorkLink({
  forumId,
  meeting,
  place,
  labelledBy,
  children,
}: {
  forumId: string
  meeting: CommitteeWorkMeeting | undefined
  place: Place
  labelledBy: string
  children: ReactNode
}) {
  if (meeting && place === 'agenda') {
    return (
      <Link
        to="/meetings/$meetingId/agenda"
        params={{ meetingId: meeting.id }}
        className={ROW}
        aria-labelledby={labelledBy}
      >
        {children}
      </Link>
    )
  }
  if (meeting && place === 'replies') {
    return (
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: meeting.id }}
        search={{ tab: 'replies' }}
        className={ROW}
        aria-labelledby={labelledBy}
      >
        {children}
      </Link>
    )
  }
  const tab = place === 'agenda' || place === 'replies' ? 'meetings' : place
  return (
    <Link to="/committees/$forumId" params={{ forumId }} search={{ tab }} className={ROW} aria-labelledby={labelledBy}>
      {children}
    </Link>
  )
}
