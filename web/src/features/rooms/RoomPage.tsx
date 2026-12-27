import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Send } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getMeetingQueryKey,
  getReviewRoomQueryKey,
  listMyForumsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { RoomSummaryResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { BackLink } from '@/components/page/BackLink'
import { PageTitle } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { useInDirectorFrame } from '@/features/director/mode'
import { cn } from '@/lib/utils'
import { zoned } from './data'
import { ROOM_HEADING } from './focus'
import { useRoomSummary } from './room-summary'
import { EndedRoomBody, InviteeRoom } from './InviteeRoom'
import { rm, rmv } from './messages'
import { OfficerRoom } from './OfficerRoom'
import { CloseRoomDialog, ExtendDialog, OpenRoomDialog, RemindDialog, WithdrawRoomDialog } from './RoomDialogs'
import { daysBetween, longWhen, roomState, shortWhen, STATE_TONE, STATE_WORDS, until, type RoomState } from './words'

export type RoomDialog = 'open' | 'extend' | 'close' | 'withdraw' | 'remind'

/**
 * A review room's page (Phase 5 E09 T6 and T7, boards R2–R4), in place of a meeting's at `/meetings/{id}`: "Back to
 * Review rooms", its title with where it stands (Draft, Open, Closed, Withdrawn), its number, "Review room", the
 * committee and when it closes; for its secretaries the step that moves it on (Open the room; Remind those pending,
 * Extend, and Close now and Withdraw in ⋯). Under it the officers' set-up and tracker (`OfficerRoom`), or the
 * invitee's matters and sign-offs (`InviteeRoom`).
 *
 * Where the room stands comes from its summary, read again while it is a draft or open, not from the meeting as it
 * was first read (review S1): a page left open over a close or a withdrawal follows it, the meeting read again behind
 * it. In the director frame (board D7) the officers' parts are left out, as on a meeting's page, and the reader gets
 * the invitee's view of the room (review B2).
 */
export function RoomPage({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const inFrame = useInDirectorFrame()
  const summary = useRoomSummary(m.id, true)
  const [dialog, setDialog] = useState<RoomDialog>()
  const moved = summary.data !== undefined && summary.data.state !== roomState(m.status)
  useEffect(() => {
    // Opened, closed or withdrawn meanwhile (by someone else or the clock): whichever was read first, both are read again:
    // the meeting for its version (If-Match), its reason, and for an invitee the 404 that leaves only their sign-offs;
    // the summary for where the room stands now.
    if (!moved) return
    const path = { path: { meetingId: m.id } }
    void queryClient.invalidateQueries({ queryKey: getMeetingQueryKey(path) })
    void queryClient.invalidateQueries({ queryKey: getReviewRoomQueryKey(path) })
  }, [moved, queryClient, m.id])
  if (summary.isPending) return <LoadingState rows={4} />
  if (summary.isError) return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
  const s = summary.data
  const state = s.state
  const officer = m.relation === 'OFFICER' && !inFrame
  const manages = officer && (s.mayManage || m.canManage)
  const close = () => {
    setDialog(undefined)
  }
  if (!officer && (state === 'CLOSED' || state === 'WITHDRAWN')) {
    // The room is no longer theirs: its number, never its title (as EndedRoom once the meeting answers 404).
    return (
      <>
        <RoomHeader
          forumId={m.forumId}
          officer={false}
          title={s.label ?? s.committee}
          label={undefined}
          state={state}
          committee={s.committee}
          line={headerLine(intl, s, state)}
        />
        <EndedRoomBody summary={s} />
      </>
    )
  }
  const name = s.label ?? m.title ?? ''
  const actions = manages ? (
    <RoomActions
      // Drawn anew when the room moves on, so its old buttons go rather than change their words under focus.
      key={state}
      state={state}
      name={name}
      sees={s.canSeeSignOffs}
      onDialog={(d) => {
        setDialog(d)
      }}
    />
  ) : null
  return (
    <>
      <RoomHeader
        forumId={m.forumId}
        officer={officer}
        title={m.title ?? s.title ?? name}
        label={s.label ?? undefined}
        state={state}
        committee={s.committee}
        line={headerLine(intl, s, state)}
        actions={actions}
      />
      {officer ? <OfficerRoom meeting={m} summary={s} /> : <InviteeRoom meeting={m} summary={s} />}
      {dialog === 'open' ? <OpenRoomDialog meeting={m} summary={s} onClose={close} /> : null}
      {dialog === 'extend' ? <ExtendDialog meeting={m} summary={s} onClose={close} /> : null}
      {dialog === 'close' ? <CloseRoomDialog meeting={m} summary={s} onClose={close} /> : null}
      {dialog === 'withdraw' ? <WithdrawRoomDialog meeting={m} summary={s} name={name} onClose={close} /> : null}
      {dialog === 'remind' ? <RemindDialog meeting={m} summary={s} onDone={close} onClose={close} /> : null}
    </>
  )
}

/**
 * The secretaries' actions (board R2/R4): a draft's Open the room and ⋯; an open room's reminders, Extend and ⋯.
 * Remind those pending only for those who see the sign-offs ([sees], review B1): it names who is pending.
 */
function RoomActions({
  state,
  name,
  sees,
  onDialog,
}: {
  state: RoomState
  name: string
  sees: boolean
  onDialog: (d: RoomDialog) => void
}) {
  const intl = useIntl()
  if (state === 'DRAFT') {
    return (
      <>
        <Button
          onClick={() => {
            onDialog('open')
          }}
        >
          <Send aria-hidden="true" />
          {intl.formatMessage(rm.openRoom)}
        </Button>
        <ResponsiveMenu label={intl.formatMessage(rm.actionsDraft)} size="icon" outline>
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              onDialog('withdraw')
            }}
          >
            {intl.formatMessage(rm.discardDraft)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      </>
    )
  }
  if (state !== 'OPEN') return null
  return (
    <>
      {sees ? (
        <Button
          variant="outline"
          onClick={() => {
            onDialog('remind')
          }}
        >
          <Bell aria-hidden="true" />
          {intl.formatMessage(rm.remindPending)}
        </Button>
      ) : null}
      <Button
        variant="outline"
        onClick={() => {
          onDialog('extend')
        }}
      >
        {intl.formatMessage(rm.extend)}
      </Button>
      <ResponsiveMenu label={intl.formatMessage(rmv.actionsFor, { name })} size="icon" outline>
        <ResponsiveMenuItem
          onSelect={() => {
            onDialog('close')
          }}
        >
          {intl.formatMessage(rm.closeNow)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          destructive
          onSelect={() => {
            onDialog('withdraw')
          }}
        >
          {intl.formatMessage(rm.withdraw)}
        </ResponsiveMenuItem>
      </ResponsiveMenu>
    </>
  )
}

/**
 * "Closes in 2 days (Thu 26 Nov, 17:00 Dhaka time)", "Closes 3 days after it opens" (or that its closing time has
 * passed, review S12), "Closed … Dhaka time", "Withdrawn … Dhaka time": every time on the room's clock, with its city.
 */
function headerLine(intl: ReturnType<typeof useIntl>, s: RoomSummaryResponse, state: RoomState): string {
  const zone = s.timeZone
  switch (state) {
    case 'DRAFT':
      return Date.parse(s.closesAt) <= Date.now()
        ? intl.formatMessage(rm.closingPassed)
        : intl.formatMessage(rmv.closesAfter, { days: daysBetween(new Date().toISOString(), s.closesAt) })
    case 'OPEN':
      return intl.formatMessage(rmv.closesIn, {
        relative: until(intl, s.closesAt),
        when: zoned(intl, shortWhen(intl, s.closesAt, zone), zone),
      })
    case 'WITHDRAWN':
      return intl.formatMessage(rmv.withdrawnLine, {
        when: s.endedAt ? zoned(intl, longWhen(intl, s.endedAt, zone), zone) : '',
      })
    default:
      return intl.formatMessage(rmv.closedLine, {
        when: zoned(intl, longWhen(intl, s.endedAt ?? s.closesAt, zone), zone),
      })
  }
}

/** The room's title, state, and the line under them; the actions beside them (under on phones). */
export function RoomHeader({
  forumId,
  officer,
  title,
  label,
  state,
  committee: committeeName,
  line,
  actions,
}: {
  forumId: string
  /** Its officers go back to the committee's rooms; so do its members (owner Q6); anyone else, Home. */
  officer: boolean
  title: string
  label: string | undefined
  state: RoomState
  committee: string
  line: string
  actions?: ReactNode
}) {
  const intl = useIntl()
  const mine = useQuery({ ...listMyForumsOptions(), enabled: !officer })
  const committee = officer || Boolean(mine.data?.some((f) => f.forumId === forumId && f.canOpen))
  const meta: { text: string; mono?: boolean }[] = [
    label ? { text: label, mono: true } : { text: state === 'DRAFT' ? intl.formatMessage(rm.notNumbered) : '' },
    { text: intl.formatMessage(rm.reviewRoom) },
    { text: committeeName },
    { text: line },
  ].filter((p) => p.text)
  return (
    <div className="flex flex-col gap-2">
      {committee ? (
        <BackLink to={`/committees/${forumId}`} search={{ tab: 'rooms' }} className="w-fit print:hidden">
          {intl.formatMessage(rm.backToRooms)}
        </BackLink>
      ) : (
        <BackLink to="/" className="w-fit print:hidden">
          {intl.formatMessage(rm.backHome)}
        </BackLink>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            {/* Focusable from script: focus comes here after a change of the room's state (review S13). */}
            <PageTitle id={ROOM_HEADING} tabIndex={-1} dir="auto" className="outline-none">
              {title}
            </PageTitle>
            <Badge tone={STATE_TONE[state]}>{intl.formatMessage(STATE_WORDS[state])}</Badge>
          </div>
          <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-base text-text-2 max-sm:text-sm">
            {meta.map((part, i) => (
              <span key={i} className={cn('flex gap-2.5', part.mono && 'font-mono')}>
                {part.text}
                {/* The separator ends each part but the last, so a wrapped line never starts with it. */}
                {i < meta.length - 1 ? <span aria-hidden="true" className="after:content-['·']" /> : null}
              </span>
            ))}
          </p>
        </div>
        {actions ? (
          <div
            role="toolbar"
            aria-label={intl.formatMessage(rmv.actionsFor, { name: label ?? title })}
            className="flex flex-wrap items-center gap-2 print:hidden"
          >
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * A room its invitee may no longer open (board R3): once it has closed, or was withdrawn after it opened, the meeting is
 * gone for them (404) but the room's summary still answers with their own sign-offs. Anything else is [missing], the
 * page's usual "not found" (a draft room among it: nothing says a room exists).
 */
export function EndedRoom({ meetingId, missing }: { meetingId: string; missing: ReactNode }) {
  const intl = useIntl()
  const summary = useRoomSummary(meetingId, false)
  if (summary.isPending) return <LoadingState rows={4} />
  if (summary.isError || (summary.data.state !== 'CLOSED' && summary.data.state !== 'WITHDRAWN')) return missing
  const s = summary.data
  return (
    <section aria-labelledby={ROOM_HEADING} className="flex flex-col gap-5 text-sm">
      <RoomHeader
        forumId={s.forumId}
        officer={false}
        title={s.label ?? s.committee}
        label={undefined}
        state={s.state}
        committee={s.committee}
        line={headerLine(intl, s, s.state)}
      />
      <EndedRoomBody summary={s} />
    </section>
  )
}
