import { Link, useLocation } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { useIntl } from 'react-intl'
import { PageTitle } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { useMyMeetings } from '@/features/meetings/mine'
import { memoTitles } from '@/features/memo/memo-messages'
import { orgToday } from '@/lib/org-today'
import { usePhone } from '@/lib/use-media-query'
import { ComingUp } from './ComingUp'
import { Figures } from './Figures'
import { GoTo } from './GoTo'
import { dayPart, firstName, longDay } from './greeting'
import { hmv } from './home-messages'
import { InProgress } from './InProgress'
import { boxMeetings, plannedMeetings } from './meetings'
import { useInProgress } from './progress'
import { useNow } from './use-now'
import { useWaiting } from './waiting'
import { WAITING_ID, WaitingList } from './WaitingList'

// Loads only while a meeting is under way or about to start: it is not in everyone's first page (NFR P5).
const MeetingBoxes = lazy(() => import('./MeetingBox').then((m) => ({ default: m.MeetingBoxes })))

/** How often the clock moves on: a meeting's box comes, counts down and changes within this. */
const TICK_MS = 15_000
/** How often Home reads the meetings again: one that starts shows without a reload. */
const MEETINGS_POLL_MS = 60_000

/**
 * Home (feature updates, item 37): what needs the person, first. A meeting under way or about to start; four figures;
 * "Waiting for you", one list of everything they have to do; then what is coming up and their own memos, side by side;
 * then a few links. A section with nothing in it is left out. On phones the figures come after the list.
 */
export function HomePage() {
  const phone = usePhone()
  const now = useNow(TICK_MS)
  const opened = useLocation({ select: (location) => location.hash === WAITING_ID })
  const meetings = useMyMeetings(MEETINGS_POLL_MS)
  const waiting = useWaiting(meetings)
  const progress = useInProgress()
  const box = boxMeetings(meetings.data ?? [], now)
  const planned = plannedMeetings(meetings.data ?? [], now)
  const figures = <Figures waiting={waiting} progress={progress} meetings={meetings} planned={planned} />
  const quiet = !waiting.pending && !waiting.failed && waiting.total === 0 && !box.length
  return (
    <div className="flex flex-col gap-7 max-sm:gap-6">
      <Header quiet={quiet} />
      {box.length ? (
        <Suspense fallback={null}>
          <MeetingBoxes meetings={box} now={now} />
        </Suspense>
      ) : null}
      {phone ? null : figures}
      {/* Keyed, so that the figure's link opens the whole list again after "Show fewer" elsewhere. */}
      <WaitingList key={String(opened)} waiting={waiting} opened={opened} />
      {phone ? figures : null}
      <div className="grid items-start gap-7 empty:hidden max-sm:gap-6 lg:grid-flow-col lg:auto-cols-fr">
        <ComingUp query={meetings} meetings={planned.filter((m) => !box.includes(m))} />
        <InProgress progress={progress} />
      </div>
      <GoTo />
    </div>
  )
}

/** The greeting, the organisation's date and New memo: filled on a quiet day, when nothing else asks for attention. */
function Header({ quiet }: { quiet: boolean }) {
  const intl = useIntl()
  const session = useSession()
  const name = firstName(session.data?.user?.displayName ?? '')
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <PageTitle>{intl.formatMessage(hmv.greeting, { part: dayPart(), name })}</PageTitle>
        <p className="text-meta text-muted-foreground">{longDay(intl, session.data?.today ?? orgToday())}</p>
      </div>
      <Button variant={quiet ? 'default' : 'outline'} className="shrink-0" render={<Link to="/memos/new" />}>
        {intl.formatMessage(memoTitles.newMemo)}
      </Button>
    </div>
  )
}
