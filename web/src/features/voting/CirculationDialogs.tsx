import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { circulateMeeting, createMeeting, remindVoters, withdrawCirculation } from '@/api/generated/sdk.gen'
import type { ForumResponse, MeetingRequest, MeetingResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { all, atMost, formatFormError, formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { refreshMeetings } from '@/features/meetings/shared'
import { isoDay, orgToday, orgTodayDate } from '@/lib/org-today'
import { joinLocal, splitLocal } from '@/features/meetings/time'
import { cm, cmv } from './circulation-messages'
import { circulationName } from './circulation-words'
import { fieldCode, refreshVotes, useKeyedWrite } from './data'
import { vm } from './messages'

type Form = NonNullable<MeetingRequest['form']>
const FORMS: Form[] = ['CIRCULAR_RESOLUTION', 'APPROVAL', 'WRITTEN_CONSENT']
const MAX_TITLE = 200
const MAX_REASON = 500
/** The deadline a new circulation starts with: a week from today at 17:00 (the type's usual one is not readable here). */
const DEFAULT_DAYS = 7
const DEFAULT_TIME = '17:00'

/** The refusals of circulating, reminding and withdrawing, in words. */
function circulationRefusal(intl: IntlShape, problem: unknown): string {
  if (!isProblem(problem)) return intl.formatMessage(vm.refusedFailed)
  switch (problem.reason) {
    case 'NO_MOTION':
      return intl.formatMessage(cm.refusedNoMotion)
    case 'NO_ITEMS':
      return intl.formatMessage(cm.refusedNoItems)
    case 'NOT_QUORATE_ELIGIBLE':
      return intl.formatMessage(cm.refusedNotQuorate)
    case 'CHAIR_AGREEMENT_REQUIRED':
      return intl.formatMessage(cm.refusedChair)
    case 'REMINDED_RECENTLY':
      return intl.formatMessage(cm.refusedReminded)
    default:
      break
  }
  if (problem.status === 409 || problem.status === 412) return intl.formatMessage(vm.refusedMoved)
  if (problem.status === 403) return intl.formatMessage(vm.refusedForbidden)
  if ((problem.errors ?? []).some((e) => e.field.endsWith('validUntil'))) return intl.formatMessage(cm.refusedValidity)
  return intl.formatMessage(vm.refusedFailed)
}

/**
 * "New circular resolution" (board B5): the form (circular resolution, approval or written consent; the server refuses
 * one the type does not allow), a title, the deadline on the organisation's clock and the classification. Creates a
 * draft circulation and opens its page.
 */
export function CreateCirculationDialog({ forum, onClose }: { forum: ForumResponse; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const write = useKeyedWrite()
  const levels = useQuery(listClassificationLevelsOptions())
  const floor = levels.data?.find((l) => l.id === forum.classificationId)
  const choices = (levels.data ?? []).filter((l) => !floor || l.rank >= floor.rank).sort((a, b) => a.rank - b.rank)
  const week = orgTodayDate()
  week.setDate(week.getDate() + DEFAULT_DAYS)
  const form = useAppForm<{ form: Form | ''; title: string; date: string; time: string; classificationId: string }>({
    defaultValues: {
      form: 'CIRCULAR_RESOLUTION',
      title: '',
      date: isoDay(week),
      time: DEFAULT_TIME,
      classificationId: '',
    },
  })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(cm.create)}
      description={intl.formatMessage(cm.createLead)}
      submitLabel={intl.formatMessage(cm.createSubmit)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        if (!value.form) return { fields: { form: intl.formatMessage(formMessages.required) } }
        const body: MeetingRequest = {
          kind: 'CIRCULATION',
          form: value.form,
          title: value.title.trim(),
          deadline: joinLocal(value.date, value.time),
          ...(value.classificationId ? { classificationId: value.classificationId } : {}),
        }
        try {
          const created = await write([forum.id, body], (key) =>
            createMeeting({
              path: { forumId: forum.id },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          await refreshMeetings(queryClient)
          toast.show(intl.formatMessage(cm.created), 'success')
          onClose()
          void navigate({ to: '/meetings/$meetingId', params: { meetingId: created.data.id } })
          return undefined
        } catch (problem) {
          const formCode = fieldCode(problem, 'form')
          if (formCode) return { fields: { form: intl.formatMessage(cm.formNotAllowed) } }
          if (fieldCode(problem, 'deadline')) return { fields: { date: intl.formatMessage(cm.deadlineRange) } }
          if (fieldCode(problem, 'title')) return { fields: { title: intl.formatMessage(formMessages.required) } }
          if (fieldCode(problem, 'classificationId')) {
            return { fields: { classificationId: intl.formatMessage(cm.classificationHint) } }
          }
          return circulationRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="form" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            required
            label={intl.formatMessage(cm.form)}
            hint={intl.formatMessage(cm.formHint)}
            options={FORMS.map((f) => ({ value: f, label: intl.formatMessage(cm[`form${f}`]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(MAX_TITLE)) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(cm.title)}
            hint={intl.formatMessage(cm.titleHint)}
            required
            dir="auto"
          />
        )}
      </form.AppField>
      <DeadlineRow
        date={
          <form.AppField name="date" validators={{ onDynamic: required }}>
            {(field) => <field.DateField label={intl.formatMessage(cm.deadline)} required min={orgToday()} />}
          </form.AppField>
        }
        time={
          <form.AppField name="time" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(cm.at)} required />}
          </form.AppField>
        }
      />
      <form.AppField name="classificationId">
        {(field) => (
          <field.SelectField
            label={intl.formatMessage(cm.classification)}
            hint={intl.formatMessage(cm.classificationHint)}
            options={[
              {
                value: '',
                label: floor
                  ? `${intl.formatMessage(cm.committeeLevel)} (${floor.name})`
                  : intl.formatMessage(cm.committeeLevel),
              },
              ...choices.map((l) => ({ value: l.id, label: l.name })),
            ]}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** The deadline's date and time, side by side, with the words under them. */
function DeadlineRow({ date, time }: { date: ReactNode; time: ReactNode }) {
  const intl = useIntl()
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
        {date}
        {time}
      </div>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(cm.deadlineHint)}</p>
    </div>
  )
}

/** "Circulate {name}?": the deadline (as it stands, changeable), what happens, and Circulate. */
export function CirculateDialog({ meeting: m, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const name = circulationName(m)
  const end = splitLocal(m.localEndsAt)
  const form = useAppForm({ defaultValues: { date: end.date, time: end.time } })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(cmv.circulateTitle, { name })}
      submitLabel={intl.formatMessage(cm.circulate)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        try {
          const done = await circulateMeeting({
            path: { meetingId: m.id },
            headers: { 'If-Match': `"${String(m.version)}"` },
            body: { deadline: joinLocal(value.date, value.time) },
            throwOnError: true,
          })
          await Promise.all([refreshMeetings(queryClient), refreshVotes(queryClient, m.id)])
          toast.show(intl.formatMessage(cmv.circulated, { name: circulationName(done.data) }), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'deadline')) return { fields: { date: intl.formatMessage(cm.deadlineRange) } }
          if (isProblem(problem) && (problem.status === 409 || problem.status === 412)) {
            await Promise.all([refreshMeetings(queryClient), refreshVotes(queryClient, m.id)])
          }
          return circulationRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <DeadlineRow
        date={
          <form.AppField name="date" validators={{ onDynamic: required }}>
            {(field) => <field.DateField label={intl.formatMessage(cm.deadline)} required min={orgToday()} />}
          </form.AppField>
        }
        time={
          <form.AppField name="time" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(cm.at)} required />}
          </form.AppField>
        }
      />
      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm">
        <li>{intl.formatMessage(cm.circulateOut)}</li>
        <li>{intl.formatMessage(cm.circulateAsk)}</li>
        <li>{intl.formatMessage(cm.circulateFixed)}</li>
      </ul>
    </FormDialog>
  )
}

/** "Remind those who have not voted?": who, then one reminder each. [onDone] gets how many and when. */
export function RemindDialog({
  meeting: m,
  waiting,
  onDone,
  onClose,
}: {
  meeting: MeetingResponse
  waiting: string[]
  onDone: (reminded: { count: number; at: string }) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const write = useKeyedWrite()
  const form = useAppForm({ defaultValues: {} })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(cm.remindTitle)}
      description={
        waiting.length
          ? intl.formatMessage(cmv.remindLead, { count: waiting.length, names: intl.formatList(waiting) })
          : intl.formatMessage(cm.remindNobody)
      }
      submitLabel={intl.formatMessage(cm.remindSubmit)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        try {
          const done = await write([m.id, 'remind'], (key) =>
            remindVoters({ path: { meetingId: m.id }, headers: { 'Idempotency-Key': key }, throwOnError: true }),
          )
          toast.show(intl.formatMessage(cmv.remindDone, { count: done.data.reminded }), 'success')
          onDone({ count: done.data.reminded, at: done.data.at })
          return undefined
        } catch (problem) {
          return circulationRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      {null}
    </FormDialog>
  )
}

/** "Withdraw {name}?" (out) or "Discard the draft?" (a draft), with the reason required. */
export function WithdrawDialog({ meeting: m, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const draft = m.status === 'DRAFT'
  const name = circulationName(m)
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      size="form"
      destructive
      form={form}
      title={draft ? intl.formatMessage(cm.discardTitle) : intl.formatMessage(cmv.withdrawTitle, { name })}
      description={intl.formatMessage(draft ? cm.discardLead : cm.withdrawLead)}
      submitLabel={intl.formatMessage(draft ? cm.discard : cm.withdraw)}
      cancelLabel={intl.formatMessage(cm.keep)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        try {
          await withdrawCirculation({
            path: { meetingId: m.id },
            headers: { 'If-Match': `"${String(m.version)}"` },
            body: { reason: value.reason.trim() },
            throwOnError: true,
          })
          await Promise.all([refreshMeetings(queryClient), refreshVotes(queryClient, m.id)])
          toast.show(draft ? intl.formatMessage(cm.discarded) : intl.formatMessage(cmv.withdrawn, { name }), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'reason')) {
            return {
              fields: { reason: formatFormError(intl, { ...formMessages.atMost, values: { max: MAX_REASON } }) ?? '' },
            }
          }
          return circulationRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(cm.reason)}
            hint={intl.formatMessage(cm.reasonHint)}
            required
            rows={3}
            dir="auto"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
