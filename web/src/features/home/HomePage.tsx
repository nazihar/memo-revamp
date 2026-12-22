import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, FilePlus2, UsersRound } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { useIntl } from 'react-intl'
import {
  getMyCommitteeWorkOptions,
  getMyVotesOptions,
  listMyForumsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { CommitteeWorkItem } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { upcoming, useMyMeetings } from '@/features/meetings/mine'
import { memoTitles } from '@/features/memo/memo-messages'
import { useTerms } from '@/features/terms/terms'
import { useLiveInterval } from '@/lib/live/live'
import { orgToday } from '@/lib/org-today'
import { usePhone } from '@/lib/use-media-query'
import { AtAGlance } from './AtAGlance'
import { dayPart, firstName, longDay } from './greeting'
import { HomeNotifications } from './HomeNotifications'
import { HomeSaved } from './HomeSaved'
import { hm, hmv } from './home-messages'
import { CardError } from './HomeSection'
import { NeedsDecision } from './NeedsDecision'
import { YourMemos } from './YourMemos'
import { YourUnit } from './YourUnit'
import { useRoomsToReview } from '@/features/rooms/to-review'
import { PageTitle } from '@/components/page/PageHeader'

// The card, its replies and their messages load only for someone with a meeting to show: they are not in Home's script
// for everyone else (NFR P5).
const MyMeetingsCard = lazy(() => import('@/features/meetings/MyMeetings').then((m) => ({ default: m.MyMeetingsCard })))

// The same for Your committee work (E11 T7): its card and words load only for a secretary with work waiting.
const CommitteeWork = lazy(() => import('./CommitteeWork').then((m) => ({ default: m.CommitteeWork })))

// And for Votes waiting for you (Phase 5 E05 T9): only while a vote waits for the person.
const VotesWaiting = lazy(() => import('@/features/voting/VotesWaiting').then((m) => ({ default: m.VotesWaiting })))

// And for To review (Phase 5 E09 T7, board R5): only while a review room waits for the person.
const ToReview = lazy(() => import('@/features/rooms/ToReview').then((m) => ({ default: m.ToReview })))

/** How often Home asks for the votes waiting when the live channel is down (a hint asks at once). */
const WAITING_POLL_MS = 60_000

/**
 * Home (redesign E04 T10, design §3; the Home and HomePhone boards): the organisation's date and "Good morning,
 * {first}" at once, from the session, then each card reading on its own. Desktop: At a glance across the top; a main
 * column of Needs your decision, Your committee work, My meetings, My committees and Your memos; a 360 px column of Your unit, Notifications
 * and Saved searches from 1024 px, below the main one under it. Phones: one column in the HomePhone order, without
 * Saved searches (it is in the sidebar).
 */
export function HomePage() {
  const intl = useIntl()
  const session = useSession()
  const phone = usePhone()
  const name = firstName(session.data?.user?.displayName ?? '')
  return (
    <div className="flex flex-col gap-5 max-sm:gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="text-meta text-muted-foreground">{longDay(intl, session.data?.today ?? orgToday())}</p>
          <PageTitle>{intl.formatMessage(hmv.greeting, { part: dayPart(), name })}</PageTitle>
        </div>
        {phone ? null : (
          <Button render={<Link to="/memos/new" />}>
            <FilePlus2 aria-hidden="true" />
            {intl.formatMessage(memoTitles.newMemo)}
          </Button>
        )}
      </div>
      <AtAGlance />
      {phone ? (
        <>
          <NeedsDecision />
          <Work />
          <Waiting />
          <Review />
          <Seat />
          <YourUnit compact />
          <YourMemos />
          <HomeNotifications />
        </>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
          <div className="flex min-w-0 flex-col gap-5">
            <NeedsDecision />
            <Work />
            <Waiting />
            <Review />
            <Seat />
            <YourMemos />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <YourUnit />
            <HomeNotifications />
            <HomeSaved />
          </div>
        </div>
      )}
    </div>
  )
}

/** "Votes waiting for you" (Phase 5 E05 T9, board B4), above My meetings, only while a vote waits: its code loads then. */
function Waiting() {
  const interval = useLiveInterval(WAITING_POLL_MS)
  const mine = useQuery({ ...getMyVotesOptions(), refetchInterval: interval })
  if (!mine.data?.items.length) return null
  return (
    <Suspense fallback={null}>
      <VotesWaiting />
    </Suspense>
  )
}

/** "To review" (Phase 5 E09 T7, board R5), under the votes, only while a review room waits: its code loads then. */
function Review() {
  const rooms = useRoomsToReview()
  if (!rooms.data?.rooms.length) return null
  return (
    <Suspense fallback={null}>
      <ToReview />
    </Suspense>
  )
}

/**
 * My meetings and My committees (design §3.2), for people on a committee or invited to its meetings: the meetings card
 * while one is coming or under way, then the line naming the committees the person sits on, or will.
 */
function Seat() {
  const intl = useIntl()
  const terms = useTerms()
  const meetings = useMyMeetings()
  const forums = useQuery(listMyForumsOptions())
  const coming = upcoming(meetings.data ?? []).length > 0
  const sitting = (forums.data ?? []).filter((m) => m.state === 'IN_OFFICE' || m.state === 'UPCOMING')
  if (!coming && !sitting.length && !meetings.isError && !forums.isError) return null
  return (
    <div className="flex flex-col gap-2">
      {meetings.isError ? (
        <CardError
          title={intl.formatMessage(hm.meetingsFailed)}
          error={meetings.error}
          onRetry={() => void meetings.refetch()}
        />
      ) : coming ? (
        <Suspense fallback={null}>
          <MyMeetingsCard />
        </Suspense>
      ) : null}
      {forums.isError ? (
        <CardError
          title={intl.formatMessage(hmv.committeesFailed, terms)}
          error={forums.error}
          onRetry={() => void forums.refetch()}
        />
      ) : sitting.length ? (
        <CommitteesLine names={sitting.map((m) => m.name)} />
      ) : null}
    </div>
  )
}

/** "Your committees · Management Credit Committee", a link to Committees (Mine) (the organisation's word for committees). */
function CommitteesLine({ names }: { names: string[] }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <Link
      to="/committees"
      className="flex items-center gap-2.5 rounded-[10px] border bg-card px-3.5 py-2.5 text-meta text-card-foreground hover:bg-accent touch:min-h-11"
    >
      <UsersRound aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-1.5">
        <strong className="font-semibold">{intl.formatMessage(hmv.committees, terms)}</strong>
        <span aria-hidden="true" className="before:content-['·']" />
        <span>{intl.formatList(names)}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
    </Link>
  )
}

/** Whether [committee] has any work waiting: a committee with none is left out of the card. */
function hasWork(committee: CommitteeWorkItem): boolean {
  return Object.values(committee.counts).some((count) => count > 0)
}

/**
 * Your committee work (E11 T7), for a secretary: `GET /me/committee-work`, read again each time Home opens, so
 * a paper triaged a moment ago is no longer counted. Nothing until the answer is in, and nothing when no committee the person
 * runs has work waiting (everyone else gets an empty list) or when the read fails: the card is extra to Home, and
 * someone who runs no committee should not be told that it could not be loaded.
 */
function Work() {
  const work = useQuery({ ...getMyCommitteeWorkOptions(), staleTime: 0 })
  const committees = (work.data?.committees ?? []).filter(hasWork)
  if (!committees.length) return null
  return (
    <Suspense fallback={null}>
      <CommitteeWork committees={committees} />
    </Suspense>
  )
}
