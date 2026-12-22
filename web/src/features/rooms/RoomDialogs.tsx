import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import {
  getAgendaDraftOptions,
  getReviewRoomTrackerOptions,
  listRoomInviteesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  closeReviewRoom,
  extendReviewRoom,
  openReviewRoom,
  remindRoomReviewers,
  withdrawCirculation,
} from '@/api/generated/sdk.gen'
import type { MeetingResponse, RoomSummaryResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { all, atMost, formatFormError, formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { refreshMeetings } from '@/features/meetings/shared'
import { cityOf, joinLocal, splitLocal } from '@/features/meetings/time'
import { fieldCode } from '@/features/voting/data'
import { isoDay } from '@/lib/org-today'
import { refreshRooms, roomRefusal } from './data'
import { rm, rmv } from './messages'
import { ClosesRow } from './RoomsTab'
import { longWhen } from './words'

const MAX_REASON = 500

/** If-Match on the room's meeting. */
function ifMatch(m: Pick<MeetingResponse, 'version'>): { 'If-Match': string } {
  return { 'If-Match': `"${String(m.version)}"` }
}

/** The people with a matter pending, from the tracker (the officers'; read again when a dialog opens). */
function usePending(meetingId: string): string[] {
  const tracker = useQuery({ ...getReviewRoomTrackerOptions({ path: { meetingId } }), retry: false })
  const names = new Map<string, string>()
  for (const item of tracker.data?.items ?? []) {
    for (const row of item.rows) if (row.state === 'PENDING') names.set(row.userId, row.name)
  }
  return [...names.values()]
}

/** After a refused change of the room's state (someone else moved it): read the room and the meeting again. */
async function reloadOnConflict(queryClient: ReturnType<typeof useQueryClient>, problem: unknown): Promise<void> {
  if (isProblem(problem) && (problem.status === 409 || problem.status === 412)) {
    await Promise.all([refreshRooms(queryClient), refreshMeetings(queryClient)])
  }
}

/**
 * "Open the room?" (board R2): when it closes (as it stands, changeable, on the room's clock: from an hour to the type's
 * longest), what happens, and Open the room. Refused with NO_PAPERS, NO_INVITEES or the range, in words.
 */
export function OpenRoomDialog({
  meeting: m,
  summary: s,
  onClose,
}: {
  meeting: MeetingResponse
  summary: RoomSummaryResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const invitees = useQuery(listRoomInviteesOptions({ path: { meetingId: m.id } }))
  const people = (invitees.data?.invitees ?? []).filter((i) => !i.removedAt).length
  // The draft's matters, as Before it opens counts them (the room's summary is read before matters are added).
  const draft = useQuery(getAgendaDraftOptions({ path: { meetingId: m.id } }))
  const matters = draft.data ? draft.data.sections.reduce((n, x) => n + x.items.length, 0) : s.items.length
  const end = splitLocal(m.localEndsAt)
  const form = useAppForm({ defaultValues: { date: end.date, time: end.time } })
  return (
    <FormDialog
      size="list"
      form={form}
      title={intl.formatMessage(rm.openTitle)}
      submitLabel={intl.formatMessage(rm.openRoom)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        try {
          const done = await openReviewRoom({
            path: { meetingId: m.id },
            headers: ifMatch(m),
            body: { closesAt: joinLocal(value.date, value.time) },
            throwOnError: true,
          })
          await Promise.all([refreshRooms(queryClient), refreshMeetings(queryClient)])
          toast.show(
            intl.formatMessage(rmv.openDone, { name: done.data.label ?? done.data.title ?? '', count: people }),
            'success',
          )
          onClose()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'closesAt')) return { fields: { date: intl.formatMessage(rm.refusedRange) } }
          await reloadOnConflict(queryClient, problem)
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <ClosesRow
        date={
          <form.AppField name="date" validators={{ onDynamic: required }}>
            {(field) => <field.DateField label={intl.formatMessage(rm.closesOn)} required min={isoDay(new Date())} />}
          </form.AppField>
        }
        time={
          <form.AppField name="time" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(rm.at)} required />}
          </form.AppField>
        }
        hint={intl.formatMessage(rmv.zoneRange, { city: cityOf(s.timeZone), days: s.policy.maxDays })}
      />
      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm">
        <li>{intl.formatMessage(rmv.openOut1Draft, { count: matters })}</li>
        <li>{intl.formatMessage(rmv.openOut2, { count: people })}</li>
        <li>{intl.formatMessage(rm.openOut3)}</li>
        <li>{intl.formatMessage(rm.openOut4)}</li>
      </ul>
    </FormDialog>
  )
}

/**
 * "Extend {label}?" (board R4): when it closes now, the new time (later, and at most the type's longest after it
 * opened), and Extend. The invitees are told.
 */
export function ExtendDialog({
  meeting: m,
  summary: s,
  onClose,
}: {
  meeting: MeetingResponse
  summary: RoomSummaryResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const name = s.label ?? m.title ?? ''
  const zone = s.timeZone
  const end = splitLocal(m.localEndsAt)
  const latest = Date.parse(s.opensAt ?? m.startsAt) + s.policy.maxDays * 86_400_000
  const by = intl.formatDate(latest, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: zone,
  })
  const form = useAppForm({ defaultValues: { date: end.date, time: end.time } })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(rmv.extendTitle, { name })}
      submitLabel={intl.formatMessage(rm.extend)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        try {
          const done = await extendReviewRoom({
            path: { meetingId: m.id },
            headers: ifMatch(m),
            body: { closesAt: joinLocal(value.date, value.time) },
            throwOnError: true,
          })
          await Promise.all([refreshRooms(queryClient), refreshMeetings(queryClient)])
          toast.show(
            intl.formatMessage(rmv.extendDone, { name, when: longWhen(intl, done.data.endsAt, zone) }),
            'success',
          )
          onClose()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'closesAt')) return { fields: { date: intl.formatMessage(rm.refusedRange) } }
          await reloadOnConflict(queryClient, problem)
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <p className="text-sm text-text-2">
        {intl.formatMessage(rmv.extendNow, {
          when: intl.formatMessage(rmv.cityTime, { when: longWhen(intl, s.closesAt, zone), city: cityOf(zone) }),
        })}
      </p>
      <ClosesRow
        date={
          <form.AppField name="date" validators={{ onDynamic: required }}>
            {(field) => <field.DateField label={intl.formatMessage(rm.closesOn)} required min={isoDay(new Date())} />}
          </form.AppField>
        }
        time={
          <form.AppField name="time" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(rm.at)} required />}
          </form.AppField>
        }
        hint={intl.formatMessage(rmv.extendHint, { city: cityOf(zone), days: s.policy.maxDays, by })}
      />
    </FormDialog>
  )
}

/** "Close the room now?" (board R4): sign-offs become final; how many invitees still have a matter pending. */
export function CloseRoomDialog({
  meeting: m,
  summary: s,
  onClose,
}: {
  meeting: MeetingResponse
  summary: RoomSummaryResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const pending = usePending(m.id)
  const name = s.label ?? m.title ?? ''
  const form = useAppForm({ defaultValues: {} })
  return (
    <FormDialog
      size="form"
      destructive
      form={form}
      title={intl.formatMessage(rm.closeTitle)}
      description={intl.formatMessage(rmv.closeLead, { count: pending.length })}
      submitLabel={intl.formatMessage(rm.closeSubmit)}
      cancelLabel={intl.formatMessage(rm.keepOpen)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        try {
          await closeReviewRoom({ path: { meetingId: m.id }, headers: ifMatch(m), throwOnError: true })
          await Promise.all([refreshRooms(queryClient), refreshMeetings(queryClient)])
          toast.show(intl.formatMessage(rmv.closedDone, { name }), 'success')
          onClose()
          return undefined
        } catch (problem) {
          await reloadOnConflict(queryClient, problem)
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      {null}
    </FormDialog>
  )
}

/**
 * "Withdraw {label}?" (board R4) or "Discard the draft?" (R2): E05's withdrawal, with its reason required (the
 * officers' only). The invitees are told of a withdrawn room; nobody of a discarded draft.
 */
export function WithdrawRoomDialog({
  meeting: m,
  name,
  onClose,
}: {
  meeting: MeetingResponse
  name: string
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const draft = m.status === 'DRAFT'
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      size="form"
      destructive
      form={form}
      title={draft ? intl.formatMessage(rm.discardTitle) : intl.formatMessage(rmv.withdrawTitle, { name })}
      description={intl.formatMessage(draft ? rm.discardLead : rm.withdrawLead)}
      submitLabel={intl.formatMessage(draft ? rm.discardDraft : rm.withdraw)}
      cancelLabel={intl.formatMessage(rm.keep)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        try {
          await withdrawCirculation({
            path: { meetingId: m.id },
            headers: ifMatch(m),
            body: { reason: value.reason.trim() },
            throwOnError: true,
          })
          await Promise.all([refreshRooms(queryClient), refreshMeetings(queryClient)])
          toast.show(
            draft ? intl.formatMessage(rm.discarded) : intl.formatMessage(rmv.withdrawnDone, { name }),
            'success',
          )
          onClose()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'reason')) {
            return {
              fields: { reason: formatFormError(intl, { ...formMessages.atMost, values: { max: MAX_REASON } }) ?? '' },
            }
          }
          await reloadOnConflict(queryClient, problem)
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(rm.reason)}
            hint={intl.formatMessage(rm.reasonHint)}
            required
            rows={3}
            dir="auto"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * "Remind those pending?" (board R4): who has a matter pending, then one reminder each, by email and in memo; at most
 * once an hour (REMINDED_RECENTLY in words). [onDone] gets how many and when.
 */
export function RemindDialog({
  meeting: m,
  onDone,
  onClose,
}: {
  meeting: MeetingResponse
  onDone: (reminded: { count: number; at: string }) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const pending = usePending(m.id)
  const form = useAppForm({ defaultValues: {} })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(rm.remindTitle)}
      description={
        pending.length
          ? intl.formatMessage(rmv.remindLead, { count: pending.length, names: intl.formatList(pending) })
          : intl.formatMessage(rm.remindNobody)
      }
      submitLabel={intl.formatMessage(rm.remindSubmit)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        try {
          const done = await remindRoomReviewers({ path: { meetingId: m.id }, throwOnError: true })
          // The Reminders panel says who was reminded and when: the room's summary, read again.
          await refreshRooms(queryClient)
          toast.show(intl.formatMessage(rmv.remindDone, { count: done.data.reminded }), 'success')
          onDone({ count: done.data.reminded, at: done.data.at })
          return undefined
        } catch (problem) {
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      {null}
    </FormDialog>
  )
}
