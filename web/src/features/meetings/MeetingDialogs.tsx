import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { CalendarPlus, ExternalLink, ListOrdered } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingOptions } from '@/api/generated/@tanstack/react-query.gen'
import {
  addMeetingGuest,
  cancelMeeting,
  endMeeting,
  removeMeetingGuest,
  rescheduleMeeting,
  scheduleMeeting,
  startMeeting,
  updateMeeting,
} from '@/api/generated/sdk.gen'
import type { MeetingGuestResponse, MeetingResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Dialog } from '@/components/ui/dialog'
import { atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker } from '@/features/org/PeoplePicker'
import { sendHeldDrafts } from '@/features/actions/officer/issue'
import { HeldDraftsLine } from '@/features/actions/officer/MeetingActions'
import { HeldConsequences } from '@/features/decisions/HeldConsequences'
import { mn } from '@/features/minutes/messages'
import { WITH_MINUTES } from '@/features/minutes/standing'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { meetingFieldProblems, meetingValues, onMeetingFields, placeBody, timesBody } from './form'
import { ClassificationField, KindField, PlaceFields, ReasonField, TimesFields, TitleField } from './MeetingFields'
import { hasCommittee } from './committee'
import { mm, mmo, mmoEnd, mmv } from './messages'
import { pm, sm, smv } from './page/messages'
import { rm } from './replies/messages'
import { calendarOffered } from './replies/words'
import {
  actionsFor,
  ifMatch,
  meetingName,
  meetingRefusal,
  refreshMeetings,
  type MeetingAction,
  type MeetingStatus,
} from './shared'

/**
 * The colour of a step's button and its dialog: the state it leads to (owner feedback 2026-12-19). Schedule and Start
 * the blue of Scheduled and In progress, Mark as held the green of Held.
 */
const STEP_TONE = { schedule: 'submit', start: 'submit', end: 'approve' } as const

/** The menu label of [action] for a meeting in [status] (a draft's times are changed, a scheduled meeting is rescheduled). */
function actionLabel(action: MeetingAction, status: MeetingStatus) {
  switch (action) {
    case 'edit':
      return mm.editSettings
    case 'reschedule':
      return status === 'DRAFT' ? mm.changeTimes : mm.reschedule
    case 'schedule':
      return mm.scheduleAction
    case 'start':
      return mm.start
    case 'end':
      return mm.end
    case 'cancel':
      return status === 'DRAFT' ? mm.discard : mm.cancel
  }
}

/**
 * The meeting's ⋯ menu for its secretaries: the actions its state allows. With a full [meeting] the dialogs open at
 * once; from a list row ([status] and [meetingId] only) they load the meeting first, for its version (If-Match). On the
 * meeting page (with [meeting]) its trigger is the room's 44 px (decision 7); in a row, 28 px.
 */
export function MeetingMenu({
  meetingId,
  name,
  status,
  meeting,
}: {
  meetingId: string
  name: string
  status: MeetingStatus
  meeting?: MeetingResponse
}) {
  const intl = useIntl()
  const [open, setOpen] = useState<MeetingAction>()
  const actions = actionsFor(status)
  if (!actions.length) return null
  const close = () => {
    setOpen(undefined)
  }
  return (
    <>
      <ResponsiveMenu size="icon-sm" label={intl.formatMessage(mmv.actionsFor, { name })}>
        {actions.map((action) => (
          <Fragment key={action}>
            {/* Cancel ends the meeting: last, after a separator, in red (owner feedback 2026-12-19). */}
            {action === 'cancel' && actions.length > 1 ? <ResponsiveMenuSeparator /> : null}
            <ResponsiveMenuItem
              destructive={action === 'cancel'}
              onSelect={() => {
                setOpen(action)
              }}
            >
              {intl.formatMessage(actionLabel(action, status))}
            </ResponsiveMenuItem>
          </Fragment>
        ))}
      </ResponsiveMenu>
      {open ? (
        meeting ? (
          <ActionDialog action={open} meeting={meeting} onClose={close} />
        ) : (
          <LoadedAction action={open} meetingId={meetingId} onClose={close} />
        )
      ) : null}
    </>
  )
}

/** The step that moves the meeting on: a button of its own beside ⋯ on the meeting page. */
const NEXT: MeetingAction[] = ['schedule', 'start', 'end']

/** Puts the calendar file in the person's downloads, as the link "Add to my calendar" did. */
function download(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = ''
  document.body.append(a)
  a.click()
  a.remove()
}

/**
 * The meeting page's actions (the `Meeting` boards, 2026-12-16), in the header on desktop and in a bar at the foot on
 * phones ([phone]). For its secretaries the step that moves it on is the main button (Schedule, Start the meeting,
 * Mark as held; Open the minutes once held), beside "Agenda builder" and ⋯ with the rest (Edit settings, Reschedule,
 * Add to my calendar, then Cancel the meeting in red); on phones "Join the meeting" and "Agenda builder" are in ⋯.
 * For the people attending: "Join the meeting" and "Add to my calendar". Nothing for a reader outside the audience.
 */
export function MeetingSteps({ meeting: m, phone }: { meeting: MeetingResponse; phone: boolean }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const [open, setOpen] = useState<MeetingAction>()
  const officer = m.relation === 'OFFICER'
  const actions = m.canManage ? actionsFor(m.status) : []
  const next = actions.find((a) => NEXT.includes(a))
  const rest = actions.filter((a) => a !== next)
  const minutes = officer && WITH_MINUTES.includes(m.status)
  const builder = officer && m.status !== 'CANCELLED'
  const join =
    m.joinUrl && m.relation !== 'READER' && ['DRAFT', 'SCHEDULED', 'IN_PROGRESS'].includes(m.status)
      ? m.joinUrl
      : undefined
  const calendar = m.status === 'SCHEDULED' && calendarOffered(m) ? `/api/v1/meetings/${m.id}/calendar.ics` : undefined
  const name = meetingName(m)

  const menuCalendar = officer ? calendar : undefined
  const menuJoin = phone && officer ? join : undefined
  const menuBuilder = phone && builder
  const hasMenu = rest.length > 0 || Boolean(menuCalendar) || Boolean(menuJoin) || menuBuilder
  const main = next ? (
    <Button
      variant={next === 'schedule' || next === 'start' || next === 'end' ? STEP_TONE[next] : 'default'}
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      onClick={() => {
        setOpen(next)
      }}
    >
      {intl.formatMessage(actionLabel(next, m.status))}
    </Button>
  ) : minutes ? (
    <Button
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      render={<Link to="/meetings/$meetingId/minutes" params={{ meetingId: m.id }} />}
    >
      {intl.formatMessage(mn.openMinutes)}
    </Button>
  ) : null
  const menu = hasMenu ? (
    <ResponsiveMenu label={intl.formatMessage(smv.more, { name })} size={phone ? 'room' : 'icon'} outline>
      {menuJoin ? (
        <ResponsiveMenuItem
          onSelect={() => {
            window.open(menuJoin, '_blank', 'noopener,noreferrer')
          }}
        >
          {intl.formatMessage(mm.join)}
        </ResponsiveMenuItem>
      ) : null}
      {menuBuilder ? (
        <ResponsiveMenuItem
          onSelect={() => {
            void navigate({ to: '/meetings/$meetingId/agenda', params: { meetingId: m.id } })
          }}
        >
          {intl.formatMessage(pm.builder)}
        </ResponsiveMenuItem>
      ) : null}
      {rest
        .filter((a) => a !== 'cancel')
        .map((action) => (
          <ResponsiveMenuItem
            key={action}
            onSelect={() => {
              setOpen(action)
            }}
          >
            {intl.formatMessage(actionLabel(action, m.status))}
          </ResponsiveMenuItem>
        ))}
      {menuCalendar ? (
        <ResponsiveMenuItem
          onSelect={() => {
            download(menuCalendar)
          }}
        >
          {intl.formatMessage(rm.addToCalendar)}
        </ResponsiveMenuItem>
      ) : null}
      {rest.includes('cancel') ? (
        <>
          <ResponsiveMenuSeparator />
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              setOpen('cancel')
            }}
          >
            {intl.formatMessage(actionLabel('cancel', m.status))}
          </ResponsiveMenuItem>
        </>
      ) : null}
    </ResponsiveMenu>
  ) : null
  const joinButton = join ? (
    <Button
      variant={officer ? 'outline' : 'default'}
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      render={<a href={join} target="_blank" rel="noopener noreferrer" />}
    >
      <ExternalLink aria-hidden="true" />
      {intl.formatMessage(mm.join)}
      <span className="sr-only"> {intl.formatMessage(mm.joinNewTab)}</span>
    </Button>
  ) : null
  const calendarButton =
    calendar && !officer ? (
      <Button
        variant="outline"
        size={phone ? 'room' : 'default'}
        className={phone && !join ? 'flex-1' : undefined}
        render={<a href={calendar} download />}
      >
        <CalendarPlus aria-hidden="true" />
        {intl.formatMessage(rm.addToCalendar)}
      </Button>
    ) : null
  const parts = phone
    ? officer
      ? [main ?? (hasMenu ? <span key="gap" className="flex-1" /> : null), menu]
      : [joinButton, calendarButton]
    : [
        builder ? (
          <Button
            key="builder"
            variant="outline"
            render={<Link to="/meetings/$meetingId/agenda" params={{ meetingId: m.id }} />}
          >
            <ListOrdered aria-hidden="true" />
            {intl.formatMessage(pm.builder)}
          </Button>
        ) : null,
        joinButton,
        calendarButton,
        main,
        menu,
      ]
  if (!parts.some(Boolean) && !open) return null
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
            <Fragment key={i}>{part}</Fragment>
          ))}
        </div>
      ) : null}
      {open ? (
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

/** Loads the meeting, then opens [action]'s dialog on it. */
function LoadedAction({
  action,
  meetingId,
  onClose,
}: {
  action: MeetingAction
  meetingId: string
  onClose: () => void
}) {
  const intl = useIntl()
  const meeting = useQuery(getMeetingOptions({ path: { meetingId } }))
  if (meeting.data) return <ActionDialog action={action} meeting={meeting.data} onClose={onClose} />
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={intl.formatMessage(mm.actions)}
    >
      {meeting.isError ? (
        <ErrorState error={meeting.error} onRetry={() => void meeting.refetch()} />
      ) : (
        <LoadingState rows={2} />
      )}
    </Dialog>
  )
}

/** The dialog of a step, on [meeting]. */
export function ActionDialog({
  action,
  meeting,
  onClose,
}: {
  action: MeetingAction
  meeting: MeetingResponse
  onClose: () => void
}) {
  switch (action) {
    case 'edit':
      return <EditDialog meeting={meeting} onClose={onClose} />
    case 'reschedule':
      return <RescheduleDialog meeting={meeting} onClose={onClose} />
    case 'cancel':
      return <CancelDialog meeting={meeting} onClose={onClose} />
    default:
      return <StepDialog step={action} meeting={meeting} onClose={onClose} />
  }
}

/**
 * Runs [change]; on success refreshes the meetings, says [done] and closes; on a refusal returns it: in words, or (in a
 * form, [otherDay] given) the field problems under the form's fields.
 */
function useChange(onClose: () => void) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  return async (
    change: () => Promise<unknown>,
    done: string | (() => string),
    form?: { otherDay: boolean },
  ): Promise<Refusal | undefined> => {
    try {
      await change()
      await refreshMeetings(queryClient)
      toast.show(typeof done === 'function' ? done() : done, 'success')
      onClose()
      return undefined
    } catch (problem) {
      if (isProblem(problem) && (problem.status === 412 || problem.status === 409)) await refreshMeetings(queryClient)
      const fields = form ? meetingFieldProblems(intl, terms, problem) : {}
      return form && Object.keys(fields).length
        ? { fields: onMeetingFields(fields, form.otherDay) }
        : meetingRefusal(intl, terms, problem)
    }
  }
}

/** The meeting's settings (flow N): kind, title, how and where, the link and the classification (If-Match). */
function EditDialog({ meeting, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const committee = hasCommittee(meeting)
  const form = useAppForm({ defaultValues: meetingValues(meeting) })
  const change = useChange(onClose)
  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(mmv.editTitle, { name: meetingName(meeting) })}
      submitLabel={intl.formatMessage(mm.save)}
      cancelLabel={intl.formatMessage(mm.dismiss)}
      onSubmit={(values) =>
        change(
          () =>
            updateMeeting({
              path: { meetingId: meeting.id },
              headers: ifMatch(meeting),
              body: {
                kind: values.kind,
                title: values.title.trim() || null,
                ...placeBody(values),
                classificationId: values.classificationId,
              },
              throwOnError: true,
            }),
          intl.formatMessage(mm.saved),
          values,
        )
      }
      onClose={onClose}
    >
      {committee ? <KindField form={form} /> : null}
      <TitleField form={form} open={!committee} />
      <PlaceFields form={form} />
      <ClassificationField form={form} open={!committee} />
    </FormDialog>
  )
}

/**
 * New date and time (flow N2): a scheduled meeting needs a reason ("Chair unavailable"); a draft's times just change.
 * The zone stays the meeting's unless another city is chosen.
 */
function RescheduleDialog({ meeting, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const draft = meeting.status === 'DRAFT'
  const form = useAppForm({ defaultValues: meetingValues(meeting) })
  const change = useChange(onClose)
  const name = meetingName(meeting)
  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(draft ? mmv.changeTimesTitle : mmv.rescheduleTitle, { name })}
      description={
        draft ? undefined : intl.formatMessage(hasCommittee(meeting) ? mm.rescheduleExplain : mmo.rescheduleExplain)
      }
      submitLabel={intl.formatMessage(draft ? mm.save : mm.rescheduleSubmit)}
      cancelLabel={intl.formatMessage(mm.dismiss)}
      onSubmit={(values) =>
        change(
          () =>
            rescheduleMeeting({
              path: { meetingId: meeting.id },
              headers: ifMatch(meeting),
              body: { ...timesBody(values), ...(values.reason.trim() ? { reason: values.reason.trim() } : {}) },
              throwOnError: true,
            }),
          intl.formatMessage(draft ? mm.saved : mm.rescheduled),
          values,
        )
      }
      onClose={onClose}
    >
      <TimesFields form={form} />
      {draft ? null : <ReasonField form={form} hint={intl.formatMessage(mm.rescheduleReasonHint)} />}
    </FormDialog>
  )
}

/**
 * Cancel a scheduled meeting, or discard a draft, with a reason and what happens in plain words (flow N2): "Members
 * will be told. Items from the queue go back to the papers waiting for a meeting."
 */
function CancelDialog({ meeting, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const draft = meeting.status === 'DRAFT'
  const form = useAppForm({ defaultValues: meetingValues(meeting) })
  const change = useChange(onClose)
  const name = meetingName(meeting)
  const words = hasCommittee(meeting) ? mm : mmo
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(draft ? mmv.discardTitle : mmv.cancelTitle, { name })}
      description={intl.formatMessage(draft ? words.discardExplain : words.cancelExplain)}
      submitLabel={intl.formatMessage(draft ? mm.discardSubmit : mm.cancelSubmit)}
      cancelLabel={intl.formatMessage(mm.keep)}
      destructive
      onSubmit={(values) =>
        change(
          () =>
            cancelMeeting({
              path: { meetingId: meeting.id },
              headers: ifMatch(meeting),
              body: { reason: values.reason.trim() },
              throwOnError: true,
            }),
          intl.formatMessage(draft ? mm.discarded : mm.cancelled),
          values,
        )
      }
      onClose={onClose}
    >
      <ReasonField form={form} hint={intl.formatMessage(mm.cancelReasonHint)} />
    </FormDialog>
  )
}

/** Schedule a draft, start the meeting or mark it held: one sentence on what follows, and one button. */
function StepDialog({
  step,
  meeting,
  onClose,
}: {
  step: 'schedule' | 'start' | 'end'
  meeting: MeetingResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const change = useChange(onClose)
  const name = meetingName(meeting)
  const committee = hasCommittee(meeting)
  const words = committee ? mm : mmo
  const options = { path: { meetingId: meeting.id }, headers: ifMatch(meeting), throwOnError: true } as const
  // "Send the n draft actions to their owners now" (E07 T10, flow AJ3), ticked by default; sent once the meeting is held.
  const [drafts, setDrafts] = useState({ send: true, count: 0 })
  const [issueKey] = useState(() => newIdempotencyKey())
  const heldSaid = { text: '' }
  const texts = {
    schedule: {
      title: mmv.scheduleTitle,
      explain: mm.scheduleConfirm,
      submit: mm.scheduleSubmit,
      done: mm.scheduled,
      run: () => scheduleMeeting(options),
    },
    start: {
      title: mmv.startTitle,
      explain: words.startExplain,
      submit: mm.startSubmit,
      done: mm.started,
      run: () => startMeeting(options),
    },
    end: {
      title: committee ? mmv.endTitle : mmoEnd,
      explain: words.endExplain,
      submit: words.endSubmit,
      done: words.ended,
      run: () => endMeeting(options),
    },
  }[step]
  return (
    <FormDialog
      title={intl.formatMessage(texts.title, { name })}
      description={intl.formatMessage(texts.explain)}
      submitLabel={intl.formatMessage(texts.submit)}
      tone={STEP_TONE[step]}
      cancelLabel={intl.formatMessage(mm.dismiss)}
      onSubmit={() =>
        step === 'end' && drafts.send && drafts.count > 0 && meeting.canManage
          ? change(
              async () => {
                await texts.run()
                heldSaid.text = await sendHeldDrafts(intl, terms, meeting.id, issueKey)
              },
              () => heldSaid.text || intl.formatMessage(texts.done),
            )
          : change(texts.run, intl.formatMessage(texts.done))
      }
      onClose={onClose}
    >
      {step === 'end' && committee ? <HeldConsequences meeting={meeting} /> : null}
      {step === 'end' && committee && meeting.canManage ? (
        <HeldDraftsLine
          meetingId={meeting.id}
          send={drafts.send}
          onChange={(send, count) => {
            setDrafts({ send, count })
          }}
        />
      ) : null}
    </FormDialog>
  )
}

/** Add a guest for the whole meeting, with their role at it ("Chief Financial Officer"). */
export function AddGuestDialog({ meeting, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: meetingValues(meeting) })
  const change = useChange(onClose)
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(mmv.addGuestTitle, { name: meetingName(meeting) })}
      description={intl.formatMessage(mm.guestsHint)}
      submitLabel={intl.formatMessage(mm.addGuest)}
      cancelLabel={intl.formatMessage(mm.dismiss)}
      onSubmit={(values) =>
        change(
          () =>
            addMeetingGuest({
              path: { meetingId: meeting.id },
              body: { userId: values.person?.id ?? '', ...(values.note.trim() ? { note: values.note.trim() } : {}) },
              throwOnError: true,
            }),
          intl.formatMessage(mm.guestAdded),
          values,
        )
      }
      onClose={onClose}
    >
      <form.AppField name="person" validators={{ onDynamic: required }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(mm.guestPerson)} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                kind="user"
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                  field.handleBlur()
                }}
                invalid={p['aria-invalid']}
                describedBy={p['aria-describedby']}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="note" validators={{ onDynamic: atMost(200) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(mm.guestNote)}
            hint={intl.formatMessage(mm.guestNoteHint)}
            optional
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Remove a guest: they no longer see the meeting; the record that they were invited stays. */
export function RemoveGuestDialog({
  meeting,
  guest,
  onClose,
}: {
  meeting: MeetingResponse
  guest: MeetingGuestResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const change = useChange(onClose)
  return (
    <FormDialog
      title={intl.formatMessage(mmv.removeGuestTitle, { name: guest.name })}
      description={intl.formatMessage(mm.removeGuestText)}
      submitLabel={intl.formatMessage(mm.remove)}
      cancelLabel={intl.formatMessage(mm.dismiss)}
      destructive
      onSubmit={() =>
        change(
          () => removeMeetingGuest({ path: { meetingId: meeting.id, userId: guest.userId }, throwOnError: true }),
          intl.formatMessage(mm.guestRemoved),
        )
      }
      onClose={onClose}
    />
  )
}
