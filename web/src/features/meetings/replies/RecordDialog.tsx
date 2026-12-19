import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useIntl } from 'react-intl'
import { recordMeetingRsvp } from '@/api/generated/sdk.gen'
import type { MeetingResponse, RecordRsvpRequest, ReplyResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { atMost, formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { rm, rmv } from './messages'
import { answerRefusal, ifMatchVersion, lengthWords, offeredFor, refreshReplies, type Answer, type How } from './words'

const MAX_HOW_NOTE = 200

const HOWS: { value: Exclude<How, 'IN_APP'>; label: keyof typeof rm }[] = [
  { value: 'EMAIL', label: 'howEmail' },
  { value: 'PHONE', label: 'howPhone' },
  { value: 'IN_PERSON', label: 'howInPerson' },
  { value: 'OTHER', label: 'howOther' },
]

const ANSWER_LABEL = { IN_PERSON: rm.replyInPerson, REMOTE: rm.replyRemote, APOLOGIES: rm.replyApologies } as const

/**
 * "Record an answer for M. Hossain" (flow W2): the answer the person gave by email, by phone, in person or otherwise,
 * with their alternate when they send apologies from a member's seat, how they told you (required) and a note; the
 * person is told. `PUT /meetings/{id}/rsvps/{userId}` with an `Idempotency-Key` and, once they have an answer, its
 * version as `If-Match`; a stale version reloads the panel and says so. Four fields at most: a centred dialog (redesign
 * E09 T6, design §3.2), at the kit's sizes.
 */
export function RecordDialog({
  meeting,
  reply,
  onClose,
}: {
  meeting: MeetingResponse
  reply: ReplyResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const offered = offeredFor(meeting.mode)
  const form = useAppForm<{
    answer: Answer | ''
    alternate: boolean
    how: Exclude<How, 'IN_APP'> | ''
    howNote: string
  }>({
    defaultValues: {
      answer: reply.answer && offered.includes(reply.answer) ? reply.answer : '',
      alternate: reply.alternateAttends,
      how: '',
      howNote: '',
    },
  })
  const answer = useSelector(form.store, (s) => s.values.answer)
  const sent = useRef<{ key: string; request: string } | null>(null)
  const member = reply.capacity === 'MEMBER'

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(rmv.recordTitle, { name: reply.name })}
      description={intl.formatMessage(rmv.recordTold, { name: reply.name })}
      submitLabel={intl.formatMessage(rm.recordSubmit)}
      cancelLabel={intl.formatMessage(rm.cancel)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        if (!value.answer || !value.how) return undefined
        const note = value.howNote.trim()
        const body: RecordRsvpRequest = {
          answer: value.answer,
          alternateAttends: member && value.answer === 'APOLOGIES' && value.alternate,
          how: value.how,
          howNote: note || null,
          note: reply.note ?? null,
        }
        const headers = ifMatchVersion(reply.version)
        const request = JSON.stringify({ body, headers })
        if (sent.current?.request !== request) sent.current = { key: newIdempotencyKey(), request }
        try {
          await recordMeetingRsvp({
            path: { meetingId: meeting.id, userId: reply.userId },
            headers: { 'Idempotency-Key': sent.current.key, ...headers },
            body,
            throwOnError: true,
          })
          await refreshReplies(queryClient, false)
          toast.show(intl.formatMessage(rm.recorded), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && problem.status === 422) {
            const code = problem.errors?.[0]?.code
            if (code === 'HOW_REQUIRED') return { fields: { how: intl.formatMessage(formMessages.required) } }
            if (code === 'LENGTH') return { fields: { howNote: lengthWords(intl, 'howNote') } }
          }
          if (isProblem(problem) && (problem.status === 409 || problem.status === 412 || problem.status === 428)) {
            await refreshReplies(queryClient, false)
          }
          return answerRefusal(intl, terms, problem, { name: reply.name })
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="answer" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            required
            inline
            listClassName="gap-x-4 gap-y-3"
            label={intl.formatMessage(rm.recordAnswer)}
            options={offered.map((value) => ({ value, label: intl.formatMessage(ANSWER_LABEL[value]) }))}
          />
        )}
      </form.AppField>
      {member && answer === 'APOLOGIES' ? (
        <form.AppField name="alternate">
          {(field) => <field.CheckboxField label={intl.formatMessage(rm.recordAlternate)} />}
        </form.AppField>
      ) : null}
      <form.AppField name="how" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            required
            inline
            listClassName="gap-x-4 gap-y-3"
            label={intl.formatMessage(rm.recordHow)}
            options={HOWS.map((h) => ({ value: h.value, label: intl.formatMessage(rm[h.label]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="howNote" validators={{ onDynamic: atMost(MAX_HOW_NOTE) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(rm.recordNote)}
            optional
            hint={intl.formatMessage(rm.recordNoteHint)}
            dir="auto"
            rows={2}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
