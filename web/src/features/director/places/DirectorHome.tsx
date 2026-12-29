import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { PageTitle } from '@/components/page/PageHeader'
import { useSession } from '@/features/auth/session'
import { dayPart, firstName, longDay } from '@/features/home/greeting'
import { hmv } from '@/features/home/home-messages'
import { upcoming, useMyMeetings } from '@/features/meetings/mine'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import type { CataloguePart } from '@/i18n/catalogue-parts'
import { orgToday } from '@/lib/org-today'
import { IntroCard } from '../IntroCard'
import { LiveCard, MeetingCard } from './Meetings'
import { dm } from './messages'
import { PlaceSection } from './Section'
import { WaitingForYou } from './Waiting'

/**
 * The words director Home reuses besides its own: the meetings', their replies, E03's book line and E05's vote words. Home's
 * address is the full view's (`/`), so they load here, not with every Home.
 */
const HOME_PARTS: readonly CataloguePart[] = [
  'director',
  'meetings',
  'meetingPage',
  'meetingReplies',
  'votesWaiting',
  'roomsToReview',
]

/**
 * Home in Simple view (Phase 5 E08 T4, board D2): "Good morning, {first}" and the organisation's date; the intro
 * card the first time the mode is on by default; a meeting in progress first; "Waiting for you", most pressing first;
 * then "Your next meetings" (the next three), each with its book line. Each section reads on its own (design §5).
 */
export function DirectorHome() {
  return (
    <CatalogueGate parts={HOME_PARTS}>
      <Home />
    </CatalogueGate>
  )
}

function Home() {
  const intl = useIntl()
  const session = useSession()
  const name = firstName(session.data?.user?.displayName ?? '')
  const meetings = useMyMeetings()
  const coming = upcoming(meetings.data ?? [])
  const live = coming.filter((m) => m.status === 'IN_PROGRESS')
  // Circulations are not meetings to attend: they wait under "Waiting for you" as votes (review N11).
  const next = coming
    .filter((m) => m.kind !== 'CIRCULATION' && m.status !== 'IN_PROGRESS' && m.status !== 'DRAFT')
    .slice(0, 3)
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <PageTitle>{intl.formatMessage(hmv.greeting, { part: dayPart(), name })}</PageTitle>
        <p className="text-base text-text-2">{longDay(intl, session.data?.today ?? orgToday())}</p>
      </div>
      <IntroCard />
      {live.map((m) => (
        <LiveCard key={m.id} meeting={m} />
      ))}
      <WaitingForYou meetings={meetings} />
      <PlaceSection
        id="director-meetings"
        title={intl.formatMessage(dm.meetingsTitle)}
        loading={meetings.isPending}
        error={meetings.error}
        errorTitle={intl.formatMessage(dm.meetingsError)}
        onRetry={() => void meetings.refetch()}
        empty={next.length ? undefined : intl.formatMessage(dm.noMeetings)}
      >
        <ul aria-label={intl.formatMessage(dm.meetingsTitle)} className="flex flex-col gap-2.5">
          {next.map((m) => (
            <MeetingCard key={m.id} meeting={m} />
          ))}
        </ul>
      </PlaceSection>
      <Link
        to="/me/meetings"
        className="inline-flex min-h-11 w-fit items-center text-base font-medium underline underline-offset-4"
      >
        {intl.formatMessage(dm.allMeetings)}
      </Link>
    </div>
  )
}
