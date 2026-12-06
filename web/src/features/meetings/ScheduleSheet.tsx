import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { addMeetingGuest, createMeeting, scheduleMeeting } from '@/api/generated/sdk.gen'
import type { ForumPolicyResponse, ForumResponse, MeetingResponse } from '@/api/generated/types.gen'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { meetingValues, onMeetingFields, placeBody, timesBody, type MeetingFormValues } from './form'
import { ClassificationField, GuestsField, KindField, PlaceFields, TimesFields, TitleField } from './MeetingFields'
import { mm, mmv } from './messages'
import { notScheduledState } from './not-scheduled'
import { ifMatch, meetingFieldProblems, meetingRefusal, refreshMeetings } from './shared'

/**
 * "Schedule a meeting" (flow N2), a side sheet (full screen on a phone): kind, title, date and times in a zone chosen by
 * city, how and where, the join link, the classification and guests. "Save as draft" creates a draft only the officers
 * see; "Schedule" creates it and schedules it at once. Guests are added once the meeting exists. One TanStack form
 * (redesign E02 T6c): a missing date or time and the server's field problems show under their fields. When scheduling
 * is refused after the draft was saved, the sheet closes on the draft's page, which says why at its top (redesign E09
 * T4, decision 8): never a toast.
 */
export function ScheduleSheet({
  forum,
  policy,
  onClose,
}: {
  forum: ForumResponse
  policy?: ForumPolicyResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const form = useAppForm({ defaultValues: meetingValues() })
  const [idempotencyKey] = useState(newIdempotencyKey)

  const save = async (values: MeetingFormValues, andSchedule: boolean): Promise<Refusal | undefined> => {
    let meeting: MeetingResponse
    try {
      const created = await createMeeting({
        path: { forumId: forum.id },
        headers: { 'Idempotency-Key': idempotencyKey },
        body: {
          kind: values.kind,
          ...(values.title.trim() ? { title: values.title.trim() } : {}),
          ...timesBody(values),
          ...placeBody(values),
          ...(values.classificationId ? { classificationId: values.classificationId } : {}),
        },
        throwOnError: true,
      })
      meeting = created.data
    } catch (problem) {
      const fields = meetingFieldProblems(intl, terms, problem)
      return Object.keys(fields).length
        ? { fields: onMeetingFields(fields, values.otherDay) }
        : meetingRefusal(intl, terms, problem)
    }
    let failed = 0
    for (const guest of values.guests) {
      try {
        meeting = (
          await addMeetingGuest({ path: { meetingId: meeting.id }, body: { userId: guest.id }, throwOnError: true })
        ).data
      } catch {
        failed += 1
      }
    }
    let refused: string | undefined
    if (andSchedule) {
      try {
        await scheduleMeeting({ path: { meetingId: meeting.id }, headers: ifMatch(meeting), throwOnError: true })
      } catch (problem) {
        refused = meetingRefusal(intl, terms, problem)
      }
    }
    await refreshMeetings(queryClient)
    if (failed) toast.show(intl.formatMessage(mmv.guestsFailed, { count: failed }), 'error')
    onClose()
    if (refused !== undefined) {
      await navigate({
        to: '/meetings/$meetingId',
        params: { meetingId: meeting.id },
        state: notScheduledState(refused),
      })
      return undefined
    }
    toast.show(intl.formatMessage(andSchedule ? mm.scheduled : mm.savedDraft), 'success')
    return undefined
  }

  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(mmv.newTitle, { name: forum.name })}
      description={intl.formatMessage(mm.scheduleExplain)}
      submitLabel={intl.formatMessage(mm.scheduleSubmit)}
      cancelLabel={intl.formatMessage(mm.dismiss)}
      secondary={{ label: intl.formatMessage(mm.saveDraft), onSubmit: (values) => save(values, false) }}
      onSubmit={(values) => save(values, true)}
      onClose={onClose}
    >
      <KindField form={form} />
      <TitleField form={form} />
      <TimesFields form={form} />
      <PlaceFields form={form} />
      <ClassificationField
        form={form}
        floorId={forum.classificationId ?? policy?.defaultClassificationId}
        withDefault
      />
      <GuestsField form={form} />
    </FormDialog>
  )
}
