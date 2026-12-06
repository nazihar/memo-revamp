import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { CircleAlert, ExternalLink, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingOptions, listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingGuestResponse, MeetingResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MeetingActions } from '@/features/actions/officer/MeetingActions'
import { WITH_ACTIONS } from '@/features/actions/officer/shared'
import { DecisionsPanel } from '@/features/decisions/DecisionsPanel'
import { dm } from '@/features/decisions/messages'
import { MinutesCard } from '@/features/minutes/MinutesCard'
import { usePhone } from '@/lib/use-media-query'
import { AgendaLink } from './agenda/AgendaLink'
import { AtTheMeeting } from './attendance/AtTheMeeting'
import { AttendancePanel } from './attendance/AttendancePanel'
import { am } from './attendance/messages'
import { QuorumBanner } from './attendance/QuorumBanner'
import { om } from './declarations/officer-messages'
import { useChairSeat } from './declarations/chair-seat'
import { LateRequests } from './declarations/LateRequests'
import { OfficerDeclarations } from './declarations/OfficerDeclarations'
import { AddGuestDialog, MeetingMenu, RemoveGuestDialog } from './MeetingDialogs'
import { mm, mms, mmv } from './messages'
import { MeetingAgenda } from './page/MeetingAgenda'
import { pm, pmv } from './page/messages'
import { ROOM_HEADING } from './page/room'
import { useScheduleNotice } from './page/schedule-notice'
import { MEETING_TABS, withTab, type MeetingTab } from './page/search'
import { InvitationsPanel } from './replies/InvitationsPanel'
import { rm } from './replies/messages'
import { CalendarLink, WillYouAttend } from './replies/WillYouAttend'
import { fullName } from './shared'
import { StatusBadge } from './StatusBadge'
import { cityOf, viewerZone, whenIn, yourTimes } from './time'

/**
 * `/meetings/$meetingId` (flow P, Phase 4 E03 T8; redesign E09 T5, design §4.2, the `Meeting` boards): the meeting page
 * for everyone who may see it (the link notifications open), one reading column up to 1000 px at the room's size
 * (`text-room`, decision 7), its buttons 44 px. From the top:
 * 1. "Back to {committee}" above the title, the status and, for its secretaries, the ⋯ menu by state (`MeetingMenu`).
 * 2. The date and times in the meeting's zone (and the reader's own when it differs); a cancelled meeting's reason;
 *    the draft's line; what went wrong after "Schedule a meeting" saved the draft (decision 8, `ScheduleNotice`).
 * 3. How and where, with "Join the meeting" for online and hybrid meetings; hidden from `forum.read` holders outside
 *    the audience.
 * 4. Exactly one of "Will you attend?" (E05 T7, flow V; with "Add to my calendar"), "At the meeting" while it runs for
 *    the audience (flow Y1), or "Add to my calendar".
 * 5. For the officers while it runs, the live quorum banner (flows X and Y, E09 T6's); the late papers the chair
 *    decides (T7's); the minutes' card (T9's).
 * 6. The agenda as the reader may see it, with "Declarations of interest" above it (`MeetingAgenda`). Members get no
 *    tabs. The officers (and the committee's chair or vice-chair, for Declarations) get the tabs in this order:
 *    Agenda; Attendance and Decisions from the start (opening on Attendance while it runs); Invitations and replies
 *    once scheduled; Declarations. Underlined on desktop, pills on phones; the tab is in the address (`?tab=`). The
 *    panels are T6's (Attendance, Invitations and replies) and T7's (Decisions, Declarations), at the room's size.
 * 7. For the officers from the start, "Actions from this meeting" (E07 T10, T7's); then "About this meeting" (kind,
 *    title, classification); the guests for officers; the agenda builder link for officers.
 * Printing gives a plain agenda without the application's frame.
 */
export function MeetingPage({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const meeting = useQuery(getMeetingOptions({ path: { meetingId } }))
  const chairSeat = useChairSeat(meeting.data)
  if (meeting.isPending) return <LoadingState />
  if (meeting.isError) {
    return pageStateFor(meeting.error, {
      onRetry: () => void meeting.refetch(),
      missing: {
        title: intl.formatMessage(mm.notFound),
        actions: <Button render={<Link to="/me/meetings" />}>{intl.formatMessage(mm.goToMine)}</Button>,
      },
    })
  }
  const m = meeting.data
  const name = fullName(intl, m)
  const officer = m.relation === 'OFFICER'
  // The tabs (E05 T7, E04 T7): Invitations and replies for the officers once the meeting is scheduled; Declarations
  // for the officers and the committee's chair or vice-chair, who rules on declarations even as a member.
  const replies = officer && m.status !== 'DRAFT'
  const declarations = (officer || chairSeat) && m.status !== 'CANCELLED'
  // Late papers the viewer decides (E04 §1.7 as built): the chair, or the vice-chair on the items the chair has declared
  // an interest in. Read only by the officers and the committee's chair or vice-chair; the server lists what they decide.
  const decides = (officer || chairSeat) && ['DRAFT', 'SCHEDULED', 'IN_PROGRESS'].includes(m.status)
  // The register (E05 T8, flow X) from the start of the meeting, for the officers; the tab they land on while it runs.
  const attendance = officer && ATTENDANCE_STATUSES.includes(m.status)
  const live = m.status === 'IN_PROGRESS'
  // Decisions (E06 T10, flow AA): the officers record them from the start of the meeting; read-only once approved.
  const decisionsTab = attendance
  // The audience during the meeting sees how they are recorded and, as members, whether it is quorate (flow Y1).
  const atTheMeeting = live && !officer && m.relation !== 'READER'
  return (
    <section aria-labelledby="meeting-title" className="meeting-print flex max-w-[1000px] flex-col gap-5 text-room">
      <div className="flex flex-col">
        <BackLink to={`/committees/${m.forumId}`} search={{ tab: 'meetings' }} className="w-fit print:hidden">
          {intl.formatMessage(mmv.backTo, { name: m.forumName })}
        </BackLink>
        <PageHeader
          className="mb-0"
          title={<span id="meeting-title">{name}</span>}
          status={<StatusBadge meeting={m} officer={officer} />}
          actions={
            m.canManage ? (
              <span className="print:hidden">
                <MeetingMenu meetingId={m.id} name={name} status={m.status} meeting={m} />
              </span>
            ) : null
          }
        />
      </div>
      <When meeting={m} />
      {m.status === 'CANCELLED' && m.statusReason ? (
        <p
          role="note"
          className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-fg"
        >
          {intl.formatMessage(mmv.cancelledBecause, { reason: m.statusReason })}
        </p>
      ) : null}
      {m.status === 'DRAFT' ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(mm.draftHint)}</p>
      ) : null}
      <ScheduleNoticeAlert meeting={m} />
      <Place meeting={m} />
      {atTheMeeting ? (
        <AtTheMeeting meeting={m} />
      ) : m.rsvp ? (
        <WillYouAttend meeting={m} />
      ) : (
        <CalendarLink meeting={m} />
      )}
      {officer && live ? <QuorumBanner meeting={m} /> : null}
      {decides ? <LateRequests meeting={m} /> : null}
      <MinutesCard meeting={m} />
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
            <MeetingAgenda meetingId={m.id} relation={m.relation} />
          </TabsContent>
          {attendance ? (
            <TabsContent value="attendance" className={`${TAB_PANEL} print:hidden`}>
              <AttendancePanel meeting={m} />
            </TabsContent>
          ) : null}
          {decisionsTab ? (
            <TabsContent value="decisions" className={`${TAB_PANEL} print:hidden`}>
              <DecisionsPanel meeting={m} />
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
      ) : (
        <MeetingAgenda meetingId={m.id} relation={m.relation} />
      )}
      {officer && WITH_ACTIONS.includes(m.status) ? <MeetingActions meeting={m} /> : null}
      <About meeting={m} />
      {officer || m.canManage ? <Guests meeting={m} /> : null}
      {officer ? (
        <section aria-label={intl.formatMessage(pm.builder)} className="print:hidden">
          <AgendaLink meetingId={m.id} />
        </section>
      ) : null}
    </section>
  )
}

/** The statuses with a register to show: from the start until the meeting is closed (read-only once frozen). */
const ATTENDANCE_STATUSES: MeetingResponse['status'][] = ['IN_PROGRESS', 'HELD', 'MINUTES_APPROVED', 'CLOSED']

/** A tab's panel: at the room's size (the kit's panel is 14 px). */
const TAB_PANEL = 'flex flex-col gap-5 pt-2 text-room'

/** The date and times in the meeting's zone, and the reader's own when their zone differs. */
function When({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const { times } = whenIn(intl, m, m.timeZone)
  const date = intl.formatDate(m.startsAt, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: m.timeZone,
  })
  const zone = viewerZone()
  const mine = yourTimes(intl, m, zone)
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-xl font-semibold">{date}</p>
      <p>{intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(m.timeZone) })}</p>
      {mine ? (
        <p className="text-muted-foreground">
          {intl.formatMessage(pmv.yourTimes, { times: mine, city: cityOf(zone) })}
        </p>
      ) : null}
    </div>
  )
}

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
          <TabsTrigger key={t} value={t} className={phone ? 'min-h-11' : 'min-h-11 text-[0.9375rem]'}>
            {labels[t]}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  )
}

/** How and where, and the join link as a large button; hidden from `forum.read` holders outside the audience. */
function Place({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  if (m.relation === 'READER') {
    return (
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage(mmv.dot, {
          first: intl.formatMessage(mms[m.mode]),
          second: intl.formatMessage(mm.placeHidden),
        })}
      </p>
    )
  }
  const rows: Fact[] = [
    { term: intl.formatMessage(mm.how), value: intl.formatMessage(mms[m.mode]) },
    ...(m.location ? [{ term: intl.formatMessage(mm.where), value: m.location }] : []),
    ...(m.joinDetails
      ? [
          {
            term: intl.formatMessage(mm.joinDetails),
            value: <span className="whitespace-pre-line">{m.joinDetails}</span>,
          },
        ]
      : []),
  ]
  return (
    <div className="flex flex-col gap-3">
      <Facts rows={rows} />
      {m.joinUrl && (m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS' || m.status === 'DRAFT') ? (
        <div className="print:hidden">
          <Button size="room" render={<a href={m.joinUrl} target="_blank" rel="noopener noreferrer" />}>
            <ExternalLink aria-hidden="true" />
            {intl.formatMessage(mm.join)}
            <span className="sr-only"> {intl.formatMessage(mm.joinNewTab)}</span>
          </Button>
        </div>
      ) : null}
    </div>
  )
}

interface Fact {
  term: string
  value: ReactNode
}

/** Facts as the board's list: the term small and quiet in a 180 px column (above the value on phones). */
function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl className="flex flex-col">
      {rows.map(({ term, value }) => (
        <div
          key={term}
          className="grid gap-x-3 gap-y-0.5 border-t border-hover py-2 first:border-t-0 sm:grid-cols-[180px_1fr]"
        >
          <dt className="text-sm text-muted-foreground sm:pt-0.5">{term}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** "About this meeting": kind, the title when the meeting has a number too, and the classification. */
function About({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const levels = useQuery(listClassificationLevelsOptions())
  const level = levels.data?.find((l) => l.id === m.classificationId)?.name
  const rows: Fact[] = [
    { term: intl.formatMessage(mm.kind), value: intl.formatMessage(mm[m.kind]) },
    ...(m.title && m.label ? [{ term: intl.formatMessage(mm.title), value: m.title }] : []),
    ...(level ? [{ term: intl.formatMessage(mm.classification), value: level }] : []),
  ]
  return (
    <section aria-labelledby="meeting-about" className="flex flex-col gap-1 print:hidden">
      <h2 id="meeting-about" className={ROOM_HEADING}>
        {intl.formatMessage(pm.about)}
      </h2>
      <Facts rows={rows} />
    </section>
  )
}

/** The guests for the whole meeting; its secretaries add and remove them until it is held. */
function Guests({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<MeetingGuestResponse>()
  const changeable = m.canManage && ['DRAFT', 'SCHEDULED', 'IN_PROGRESS'].includes(m.status)
  if (!m.guests.length && !changeable) return null
  return (
    <section aria-labelledby="meeting-guests" className="flex flex-col gap-2 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="meeting-guests" className={ROOM_HEADING}>
          {intl.formatMessage(mm.guests)}
        </h2>
        {changeable ? (
          <Button
            variant="outline"
            size="room"
            onClick={() => {
              setAdding(true)
            }}
          >
            <UserPlus aria-hidden="true" />
            {intl.formatMessage(mm.addGuest)}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(mm.guestsHint)}</p>
      {m.guests.length ? (
        <ul className="flex flex-col rounded-[10px] border bg-card text-card-foreground">
          {m.guests.map((g) => (
            <li
              key={g.userId}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-hover px-4 py-2 first:border-t-0"
            >
              <span className="flex flex-wrap gap-x-2">
                <span className="font-medium">{g.name}</span>
                {g.note ? <span className="text-muted-foreground">{g.note}</span> : null}
              </span>
              {changeable ? (
                <Button
                  variant="ghost"
                  size="room"
                  aria-label={intl.formatMessage(mmv.removeGuest, { name: g.name })}
                  onClick={() => {
                    setRemoving(g)
                  }}
                >
                  {intl.formatMessage(mm.remove)}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p>{intl.formatMessage(mm.noGuests)}</p>
      )}
      {adding ? (
        <AddGuestDialog
          meeting={m}
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveGuestDialog
          meeting={m}
          guest={removing}
          onClose={() => {
            setRemoving(undefined)
          }}
        />
      ) : null}
    </section>
  )
}
