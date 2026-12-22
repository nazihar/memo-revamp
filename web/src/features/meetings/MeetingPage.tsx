import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { BackLink } from '@/components/page/BackLink'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MeetingActions } from '@/features/actions/officer/MeetingActions'
import { WITH_ACTIONS } from '@/features/actions/officer/shared'
import { DecisionsPanel } from '@/features/decisions/DecisionsPanel'
import { dm } from '@/features/decisions/messages'
import { MinutesCard } from '@/features/minutes/MinutesCard'
import { dfm } from '@/features/director/frame-messages'
import { useInDirectorFrame } from '@/features/director/mode'
import { CirculationTop } from '@/features/voting/CirculationPage'
import { useLiveMeeting } from '@/lib/live/live'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { AttendancePanel } from './attendance/AttendancePanel'
import { am } from './attendance/messages'
import { om } from './declarations/officer-messages'
import { useChairSeat } from './declarations/chair-seat'
import { LateRequests } from './declarations/LateRequests'
import { OfficerDeclarations } from './declarations/OfficerDeclarations'
import { MeetingSteps } from './MeetingDialogs'
import { mm, mms, mmv } from './messages'
import { MeetingAgenda } from './page/MeetingAgenda'
import { MeetingBanner } from './page/MeetingBanner'
import { pm, pmv, sm, smv } from './page/messages'
import { useScheduleNotice } from './page/schedule-notice'
import { MEETING_TABS, withTab, type MeetingTab } from './page/search'
import { LiveStatus } from './live/LiveStatus'
import { InvitationsPanel } from './replies/InvitationsPanel'
import { rm } from './replies/messages'
import { meetingName, whenLine } from './shared'
import { StatusBadge } from './StatusBadge'
import { cityOf, viewerZone, yourTimes } from './time'
import { PageTitle } from '@/components/page/PageHeader'

// The reader's book viewer (Phase 5 E03 T5) loads only when the address opens it (`?copy=`), with PDF.js after it.
const MyBook = lazy(() => import('./page/MyBook'))

// A review room's page (Phase 5 E09): its code loads only when a room is opened.
const RoomPage = lazy(() => import('@/features/rooms/RoomPage').then((m) => ({ default: m.RoomPage })))
const EndedRoom = lazy(() => import('@/features/rooms/RoomPage').then((m) => ({ default: m.EndedRoom })))

/** The reader's own copy of the board book, open over the page whatever its tab while the address says `?copy=`. */
function ReaderBook({ meeting }: { meeting: MeetingResponse }) {
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  if (!search.copy) return null
  return (
    <Suspense fallback={null}>
      <MyBook meeting={meeting} />
    </Suspense>
  )
}

/**
 * `/meetings/$meetingId` (flow P, Phase 4 E03 T8; redesign E09 T5, design §4.2; the `Meeting` boards as redrawn on
 * 2026-12-17): the meeting page for everyone who may see it (the link notifications open), at the kit's sizes
 * (14 px text, 32 px buttons, as every page since 2026-12-17). From the top:
 * 1. "Back to {committee}", the meeting's number as the title with its status (and, while it runs, "Live" or "Updates every 15
 *    seconds", E07 T6), and under it the committee, the date and
 *    times on the meeting's clock (and the reader's own when it differs) and the place. Its actions on the right
 *    (`MeetingSteps`): for the secretaries the step that moves it on, "Agenda builder" and ⋯; for the people attending,
 *    "Join the meeting" and "Add to my calendar". On phones they are in a bar at the foot.
 * 2. What went wrong after "Schedule a meeting" saved the draft (decision 8, `ScheduleNotice`).
 * 3. Where the meeting stands (`MeetingBanner`): a draft, cancelled, "Will you attend?", the replies so far, the quorum,
 *    how the reader is recorded, the minutes.
 * 4. The late papers the chair decides; a reader's "Minutes to read".
 * 5. The agenda as the reader may see it in two columns (`MeetingAgenda`): beside it "Your declarations", "From this
 *    meeting", "About this meeting" and the guests for officers; under it, for the officers from the start, "Actions
 *    from this meeting". The other tabs take the whole width. Members get no
 *    tabs. The officers (and the committee's chair or vice-chair, for Declarations) get the tabs in this order:
 *    Agenda; Attendance and Decisions from the start (opening on Attendance while it runs); Invitations and replies
 *    once scheduled; Declarations. Underlined on desktop, pills on phones; the tab is in the address (`?tab=`).
 * Printing gives a plain agenda without the application's frame.
 */
export function MeetingPage({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const phone = usePhone()
  // While the page is open the live stream holds the meeting's topic (E07 T4): its screens refresh as it changes.
  useLiveMeeting(meetingId)
  const meeting = useQuery(getMeetingOptions({ path: { meetingId } }))
  const chairSeat = useChairSeat(meeting.data)
  // In director mode's frame (E08 D7, log Q3) the page is the member's: the officers' tabs, steps and actions are in
  // the full app, one press away (Open in the full app); the chair's own cards stay.
  const inFrame = useInDirectorFrame()
  if (meeting.isPending) return <LoadingState />
  if (meeting.isError) {
    const state = pageStateFor(meeting.error, {
      onRetry: () => void meeting.refetch(),
      missing: {
        title: intl.formatMessage(mm.notFound),
        description: intl.formatMessage(sm.hiddenDescription),
        actions: <Button render={<Link to="/me/meetings" />}>{intl.formatMessage(mm.goToMine)}</Button>,
      },
    })
    // A review room its invitee no longer opens (closed, or withdrawn after it opened) still shows their sign-offs.
    return isProblem(meeting.error) && meeting.error.status === 404 ? (
      <Suspense fallback={<LoadingState />}>
        <EndedRoom meetingId={meetingId} missing={state} />
      </Suspense>
    ) : (
      state
    )
  }
  const m = meeting.data
  // A review room (Phase 5 E09, boards R2–R4) has its own page: set-up and tracker, or reading and signing off.
  if (m.kind === 'REVIEW') {
    return (
      <section aria-labelledby="meeting-title" className="flex flex-col gap-5 text-sm">
        <Suspense fallback={<LoadingState rows={4} />}>
          <RoomPage meeting={m} />
        </Suspense>
        <ReaderBook meeting={m} />
      </section>
    )
  }
  const officer = m.relation === 'OFFICER' && !inFrame
  // A circulation (Phase 5 E05 T8, board B5) has its own top, its agenda and declarations; nobody meets.
  const circulation = m.kind === 'CIRCULATION'
  // The tabs (E05 T7, E04 T7): Invitations and replies for the officers once the meeting is scheduled; Declarations
  // for the officers and the committee's chair or vice-chair, who rules on declarations even as a member.
  const replies = officer && m.status !== 'DRAFT' && !circulation
  // A draft circulation is not published: its items and motions are in its top (`CirculationTop`), not an agenda.
  const draftCirculation = circulation && m.status === 'DRAFT'
  const declarations = (officer || chairSeat) && m.status !== 'CANCELLED' && !draftCirculation
  // Open in the full app: in the frame, for the officers and the committee's chair or vice-chair.
  const toFullApp = inFrame && (m.relation === 'OFFICER' || chairSeat)
  // Late papers the viewer decides (E04 §1.7 as built): the chair, or the vice-chair on the items the chair has declared
  // an interest in. Read only by the officers and the committee's chair or vice-chair; the server lists what they decide.
  const decides = !circulation && (officer || chairSeat) && ['DRAFT', 'SCHEDULED', 'IN_PROGRESS'].includes(m.status)
  // The register (E05 T8, flow X) from the start of the meeting, for the officers; the tab they land on while it runs.
  const attendance = officer && !circulation && ATTENDANCE_STATUSES.includes(m.status)
  const live = m.status === 'IN_PROGRESS'
  // Decisions (E06 T10, flow AA): the officers record them from the start of the meeting; read-only once approved.
  const decisionsTab = attendance
  const actions = officer && WITH_ACTIONS.includes(m.status) ? <MeetingActions meeting={m} /> : null
  return (
    <section
      aria-labelledby="meeting-title"
      className={cn('meeting-print flex flex-col gap-5 text-sm', phone && 'pb-20')}
    >
      {circulation ? (
        <CirculationTop meeting={inFrame && m.canManage ? { ...m, canManage: false } : m} />
      ) : (
        <>
          <Header
            meeting={m}
            actions={phone || (inFrame && m.relation === 'OFFICER') ? null : <MeetingSteps meeting={m} phone={false} />}
          />
          <ScheduleNoticeAlert meeting={m} />
          <MeetingBanner meeting={m} />
          {decides ? <LateRequests meeting={m} /> : null}
          <MinutesCard meeting={m} />
        </>
      )}
      {toFullApp ? <OpenInFullApp meetingId={m.id} /> : null}
      {/* "Actions from this meeting", for the officers from the start: under the agenda, and under the decisions. */}
      {replies || declarations ? (
        <MeetingTabs
          live={live && attendance}
          tabs={[
            'agenda',
            ...(attendance ? (['attendance'] as const) : []),
            ...(decisionsTab ? (['decisions'] as const) : []),
            ...(replies ? (['replies'] as const) : []),
            ...(declarations ? (['declarations'] as const) : []),
          ]}
          labels={{
            agenda: intl.formatMessage(rm.tabAgenda),
            attendance: intl.formatMessage(am.tab),
            decisions: intl.formatMessage(dm.tab),
            replies: intl.formatMessage(rm.tabReplies),
            declarations: intl.formatMessage(om.tab),
          }}
        >
          <TabsContent value="agenda" className={TAB_PANEL}>
            <MeetingAgenda meeting={m} below={actions} />
          </TabsContent>
          {attendance ? (
            <TabsContent value="attendance" className={`${TAB_PANEL} print:hidden`}>
              <AttendancePanel meeting={m} />
            </TabsContent>
          ) : null}
          {decisionsTab ? (
            <TabsContent value="decisions" className={`${TAB_PANEL} print:hidden`}>
              <DecisionsPanel meeting={m} />
              {actions}
            </TabsContent>
          ) : null}
          {replies ? (
            <TabsContent value="replies" className={`${TAB_PANEL} print:hidden`}>
              <InvitationsPanel meeting={m} />
            </TabsContent>
          ) : null}
          {declarations ? (
            <TabsContent value="declarations" className={`${TAB_PANEL} print:hidden`}>
              <OfficerDeclarations meeting={m} />
            </TabsContent>
          ) : null}
        </MeetingTabs>
      ) : draftCirculation ? null : (
        <MeetingAgenda meeting={m} below={actions} />
      )}
      {phone && !circulation && !(inFrame && m.relation === 'OFFICER') ? <MeetingSteps meeting={m} phone /> : null}
      <ReaderBook meeting={m} />
    </section>
  )
}

/**
 * "Open in the full app" (E08 T5, log Q3): in director mode's frame, for a chair or an officer, the same page in the full
 * app's frame (`?frame=full`), with its tabs and the agenda builder; the band there leads back.
 */
function OpenInFullApp({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border bg-card px-4 py-3 text-base print:hidden">
      <p className="text-text-2">{intl.formatMessage(dfm.openFullNote)}</p>
      <Button
        variant="outline"
        render={<Link to="/meetings/$meetingId" params={{ meetingId }} search={{ frame: 'full' }} />}
      >
        {intl.formatMessage(dfm.openFull)}
      </Button>
    </div>
  )
}

/**
 * The meeting's number as the title (its title, or the committee, before it is numbered) with its status; under it
 * the committee, the date and times on its own clock (and the reader's when it differs), and the place: "In person"
 * alone for a reader outside the audience.
 */
function Header({ meeting: m, actions }: { meeting: MeetingResponse; actions: ReactNode }) {
  const intl = useIntl()
  const name = meetingName(m)
  const zone = viewerZone()
  const mine = yourTimes(intl, m, zone)
  const mode = intl.formatMessage(mms[m.mode])
  const place =
    m.relation === 'READER' || !m.location
      ? mode
      : m.mode === 'HYBRID'
        ? intl.formatMessage(smv.withOnline, { place: m.location })
        : m.mode === 'ONLINE'
          ? mode
          : m.location
  const meta = [
    name === m.forumName ? undefined : m.forumName,
    whenLine(intl, m),
    mine ? intl.formatMessage(pmv.yourTimes, { times: mine, city: cityOf(zone) }) : undefined,
    place,
  ].filter((part): part is string => Boolean(part))
  return (
    <div className="flex flex-col gap-2">
      <BackLink to={`/committees/${m.forumId}`} search={{ tab: 'meetings' }} className="w-fit print:hidden">
        {intl.formatMessage(mmv.backTo, { name: m.forumName })}
      </BackLink>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <PageTitle id="meeting-title" dir="auto">
              {name}
            </PageTitle>
            <StatusBadge meeting={m} officer={m.relation === 'OFFICER'} />
            {m.status === 'IN_PROGRESS' ? <LiveStatus meetingId={m.id} /> : null}
          </div>
          {/* Each part carries its dot in front; the dot that starts a line is clipped, so none dangles at a line's end. */}
          <p className="overflow-hidden text-base text-text-2 max-sm:text-sm">
            <span className="-ms-5 flex flex-wrap gap-y-1">
              {meta.map((part, i) => (
                <span key={i} className="flex min-w-0">
                  <span aria-hidden="true" className="w-5 shrink-0 text-center before:content-['·']" />
                  <span className="min-w-0">{part}</span>
                </span>
              ))}
            </span>
          </p>
        </div>
        {actions}
      </div>
    </div>
  )
}

/** The statuses with a register to show: from the start until the meeting is closed (read-only once frozen). */
const ATTENDANCE_STATUSES: MeetingResponse['status'][] = ['IN_PROGRESS', 'HELD', 'MINUTES_APPROVED', 'CLOSED']

/** A tab's panel, at the kit's 14 px. */
const TAB_PANEL = 'flex flex-col gap-5 pt-2 text-sm'

/**
 * What went wrong after "Schedule a meeting" saved this draft (decision 8): said at the top of the draft's page, where
 * Schedule is in the ⋯ menu, while the meeting is still a draft (the guests while the reader can add them). Never a
 * toast.
 */
function ScheduleNoticeAlert({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const notice = useScheduleNotice()
  if (!notice) return null
  const notScheduled = notice.notScheduled && m.status === 'DRAFT' ? notice.notScheduled : undefined
  const guestsFailed = notice.guestsFailed && m.canManage ? notice.guestsFailed : 0
  if (!notScheduled && !guestsFailed) return null
  return (
    <div className="flex flex-col gap-2 print:hidden">
      {notScheduled ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>{intl.formatMessage(pm.notScheduledTitle)}</AlertTitle>
          <AlertDescription>{notScheduled}</AlertDescription>
        </Alert>
      ) : null}
      {guestsFailed ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>{intl.formatMessage(pm.guestsFailedTitle)}</AlertTitle>
          <AlertDescription>{intl.formatMessage(pmv.guestsFailed, { count: guestsFailed })}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}

/**
 * The meeting page's tabs ([tabs], those the viewer has, named by [labels]): the agenda first, or the register while
 * the meeting runs ([live]). Underlined on desktop, pills that scroll sideways on phones. Another tab is in the address
 * (`?tab=`), so a reload, Back and a change of language keep it; a tab the viewer does not have opens the one the page
 * opens on. When the secretary starts the meeting from this page, the register opens.
 */
function MeetingTabs({
  live,
  tabs,
  labels,
  children,
}: {
  live: boolean
  tabs: MeetingTab[]
  labels: Record<MeetingTab, string>
  children: ReactNode
}) {
  const intl = useIntl()
  const phone = usePhone()
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const opening: MeetingTab = live ? 'attendance' : 'agenda'
  const tab = search.tab && tabs.includes(search.tab) ? search.tab : opening
  const asked = search.tab
  const wasLive = useRef(live)
  useEffect(() => {
    if (wasLive.current === live) return
    wasLive.current = live
    if (live || asked === 'attendance') void navigate({ search: (prev) => withTab(prev, undefined), replace: true })
  }, [live, asked, navigate])
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        const next = MEETING_TABS.find((t) => t === value)
        if (next) void navigate({ search: (prev) => withTab(prev, next === opening ? undefined : next), replace: true })
      }}
      className="print:contents"
    >
      <TabsList look={phone ? 'pills' : 'underline'} aria-label={intl.formatMessage(rm.tabs)} className="print:hidden">
        {tabs.map((t) => (
          <TabsTrigger key={t} value={t} className={phone ? 'min-h-11' : undefined}>
            {labels[t]}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  )
}
