import { Link, useNavigate } from '@tanstack/react-router'
import { CalendarPlus, ExternalLink, Pencil, Play } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useIntl } from 'react-intl'
import { sendMeetingInvitation } from '@/api/generated/sdk.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useTerms } from '@/features/terms/terms'
import { fmt } from '../formal/messages'
import { ActionDialog } from '../MeetingDialogs'
import { mm } from '../messages'
import { sm, smv } from '../page/messages'
import { rm } from '../replies/messages'
import { calendarOffered } from '../replies/words'
import { ifMatch, meetingName, type MeetingAction } from '../shared'
import { HandOverDialog } from './HandOverDialog'
import { om } from './messages'
import { PagerButtons, type Pager } from './Running'
import { useShare } from './use-share'
import { useStep } from './use-step'
import { organises } from './words'

type OpenAction = MeetingAction | 'handOver' | 'makeFormal'

const MakeFormalDialog = lazy(() =>
  import('../formal/MakeFormalDialog').then((module) => ({ default: module.MakeFormalDialog })),
)

/** Correcting what was agreed on the page, after the meeting: whether it is open, and how to open and close it. */
export interface Editing {
  on: boolean
  set: (on: boolean) => void
}

/**
 * The page's actions (boards 4 to 6): for the organiser the step that moves the meeting on, "Edit the agenda" before it
 * and ⋯ with the rest; for someone invited, joining and their calendar. In the header, or in a bar at a phone's foot,
 * where the running meeting has Previous and Next instead ([pager]).
 */
export function OpenSteps({
  meeting: m,
  phone,
  editing,
  pager,
  onRefused,
}: {
  meeting: MeetingResponse
  phone: boolean
  editing: Editing
  pager: Pager
  onRefused: (refusal: string | undefined) => void
}) {
  const intl = useIntl()
  const { run, busy } = useStep()
  const [open, setOpen] = useState<OpenAction>()
  const { share, busy: sharing } = useShare(m, onRefused)
  const mine = organises(m)
  const { status } = m
  const size = phone ? 'room' : 'default'
  const grow = phone ? 'flex-1 px-2' : undefined
  const calendar = status === 'SCHEDULED' && calendarOffered(m) ? `/api/v1/meetings/${m.id}/calendar.ics` : undefined
  const join = m.joinUrl && (status === 'SCHEDULED' || status === 'IN_PROGRESS') ? m.joinUrl : undefined

  const send = async () => {
    onRefused(undefined)
    onRefused(
      await run(
        () => sendMeetingInvitation({ path: { meetingId: m.id }, headers: ifMatch(m), throwOnError: true }),
        intl.formatMessage(om.sent),
      ),
    )
  }
  const step = (action: MeetingAction, words: string) => (
    <Button
      variant={action === 'end' ? 'approve' : 'submit'}
      size={size}
      className={grow}
      onClick={() => {
        setOpen(action)
      }}
    >
      {action === 'start' ? <Play aria-hidden="true" /> : null}
      {words}
    </Button>
  )
  // On a phone both buttons after the meeting are at the foot: Edit, and Share while it is not shared.
  const sharesHere = phone && mine && status === 'HELD' && !m.agreedSharedAt
  const main = !mine ? null : status === 'DRAFT' ? (
    <Button variant="submit" size={size} className={grow} disabled={busy} onClick={() => void send()}>
      {intl.formatMessage(om.send)}
    </Button>
  ) : status === 'SCHEDULED' ? (
    step('start', intl.formatMessage(om.start))
  ) : status === 'IN_PROGRESS' ? (
    phone ? (
      <PagerButtons {...pager} phone />
    ) : (
      step('end', intl.formatMessage(om.end))
    )
  ) : status === 'HELD' ? (
    <Button
      variant="outline"
      size={size}
      className={sharesHere ? undefined : grow}
      onClick={() => {
        editing.set(!editing.on)
      }}
    >
      {phone || editing.on ? null : <Pencil aria-hidden="true" />}
      {intl.formatMessage(editing.on ? om.doneEditing : sharesHere ? om.editShort : om.editAgreed)}
    </Button>
  ) : null
  const joinButton = join ? (
    <Button
      variant={mine ? 'outline' : 'default'}
      size={size}
      className={grow}
      render={<a href={join} target="_blank" rel="noopener noreferrer" />}
    >
      <ExternalLink aria-hidden="true" />
      {intl.formatMessage(mm.join)}
      <span className="sr-only"> {intl.formatMessage(mm.joinNewTab)}</span>
    </Button>
  ) : null
  const calendarButton =
    calendar && !mine ? (
      <Button variant="outline" size={size} className={grow} render={<a href={calendar} download />}>
        <CalendarPlus aria-hidden="true" />
        {intl.formatMessage(rm.addToCalendar)}
      </Button>
    ) : null
  const builds = mine && (status === 'DRAFT' || status === 'SCHEDULED')
  const parts = [
    builds && !phone ? (
      <Button
        key="agenda"
        variant="outline"
        render={<Link to="/meetings/$meetingId/agenda" params={{ meetingId: m.id }} />}
      >
        <Pencil aria-hidden="true" />
        {intl.formatMessage(om.editAgenda)}
      </Button>
    ) : null,
    phone && mine ? null : joinButton,
    calendarButton,
    main,
    sharesHere ? (
      <Button key="share" variant="submit" size={size} className={grow} disabled={sharing} onClick={() => void share()}>
        {intl.formatMessage(om.share)}
      </Button>
    ) : null,
    mine && status !== 'CANCELLED' ? (
      <Menu key="menu" meeting={m} phone={phone} onOpen={setOpen} join={phone ? join : undefined} />
    ) : null,
  ]
  return (
    <>
      {parts.some(Boolean) ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(sm.actions)}
          {...(phone ? { 'data-slot': 'decision-bar' } : {})}
          className={
            phone
              ? 'fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] print:hidden'
              : 'flex shrink-0 flex-wrap items-center gap-2 print:hidden'
          }
        >
          {parts.map((part, i) => (
            <span key={i} className="contents">
              {part}
            </span>
          ))}
        </div>
      ) : null}
      {open === 'handOver' ? (
        <HandOverDialog
          meeting={m}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : open === 'makeFormal' ? (
        <Suspense fallback={null}>
          <MakeFormalDialog
            meeting={m}
            onClose={() => {
              setOpen(undefined)
            }}
          />
        </Suspense>
      ) : open ? (
        <ActionDialog
          action={open}
          meeting={m}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : null}
    </>
  )
}

/** ⋯: what is needed now and then, cancelling last and in red. */
function Menu({
  meeting: m,
  phone,
  join,
  onOpen,
}: {
  meeting: MeetingResponse
  phone: boolean
  join: string | undefined
  onOpen: (action: OpenAction) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const before = m.status === 'DRAFT' || m.status === 'SCHEDULED'
  return (
    <ResponsiveMenu
      label={intl.formatMessage(smv.more, { name: meetingName(m) })}
      size={phone ? 'room' : 'icon'}
      outline
    >
      {phone && m.status === 'IN_PROGRESS' ? (
        <ResponsiveMenuItem
          onSelect={() => {
            onOpen('end')
          }}
        >
          {intl.formatMessage(om.end)}
        </ResponsiveMenuItem>
      ) : null}
      {join ? (
        <ResponsiveMenuItem
          onSelect={() => {
            window.open(join, '_blank', 'noopener,noreferrer')
          }}
        >
          {intl.formatMessage(mm.join)}
        </ResponsiveMenuItem>
      ) : null}
      {(phone && before) || m.status === 'IN_PROGRESS' ? (
        <ResponsiveMenuItem
          onSelect={() => {
            void navigate({ to: '/meetings/$meetingId/agenda', params: { meetingId: m.id } })
          }}
        >
          {intl.formatMessage(om.editAgenda)}
        </ResponsiveMenuItem>
      ) : null}
      {before ? (
        <>
          <ResponsiveMenuItem
            onSelect={() => {
              onOpen('edit')
            }}
          >
            {intl.formatMessage(mm.editSettings)}
          </ResponsiveMenuItem>
          <ResponsiveMenuItem
            onSelect={() => {
              onOpen('reschedule')
            }}
          >
            {intl.formatMessage(mm.changeTimes)}
          </ResponsiveMenuItem>
        </>
      ) : null}
      <ResponsiveMenuItem
        onSelect={() => {
          onOpen('handOver')
        }}
      >
        {intl.formatMessage(om.handOver)}
      </ResponsiveMenuItem>
      <ResponsiveMenuItem
        onSelect={() => {
          onOpen('makeFormal')
        }}
      >
        {intl.formatMessage(m.status === 'DRAFT' ? fmt.make : fmt.carryOn, terms)}
      </ResponsiveMenuItem>
      {before ? (
        <>
          <ResponsiveMenuSeparator />
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              onOpen('cancel')
            }}
          >
            {intl.formatMessage(m.status === 'DRAFT' ? mm.discard : mm.cancel)}
          </ResponsiveMenuItem>
        </>
      ) : null}
    </ResponsiveMenu>
  )
}
