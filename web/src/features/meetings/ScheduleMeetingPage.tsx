import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useId, useState, type ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { addMeetingGuest, createMeeting, scheduleMeeting } from '@/api/generated/sdk.gen'
import { getForumOptions, getForumPolicyOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse, MeetingResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, NoAccessState, pageStateFor } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { today } from '@/features/forums/shared'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import {
  meetingFieldProblems,
  meetingValues,
  onMeetingFields,
  placeBody,
  timesBody,
  type MeetingFormValues,
} from './form'
import { ClassificationField, GuestsField, KindField, PlaceFields, TimesFields, TitleField } from './MeetingFields'
import { mm, mmv } from './messages'
import { scheduleNoticeState, type ScheduleNotice } from './page/schedule-notice'
import { ifMatch, meetingRefusal, refreshMeetings } from './shared'

const messages = defineMessages({
  meeting: { id: 'meetings.schedulePage.meeting', defaultMessage: 'The meeting' },
  when: { id: 'meetings.schedulePage.when', defaultMessage: 'When' },
  where: { id: 'meetings.schedulePage.where', defaultMessage: 'Where' },
  access: { id: 'meetings.schedulePage.access', defaultMessage: 'Who can see it' },
  backToMeetings: { id: 'meetings.schedulePage.backToMeetings', defaultMessage: 'Back to Meetings' },
})

/** Where the page was opened from, so Back and Cancel return there: the committee's Meetings tab, or Meetings. */
export type ScheduleFrom = 'committee' | 'meetings'

/** A group of the form: a card with its heading. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg border bg-card p-5">
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

/**
 * `/committees/$forumId/meetings/new`, "Schedule a meeting" (flow N2; owner feedback 2026-12-19: a page, not a side
 * sheet, for a form this long): the meeting (kind and title), when (date, times, zone by city), where (how, the place,
 * the join link), and who can see it (the classification and guests), each a card. "Save as draft" creates a draft only
 * the officers see; "Schedule" creates it and schedules it at once. Guests are added once the meeting exists. Either
 * way the new meeting's page opens; when scheduling or a guest failed after the draft was saved, it says so at its top,
 * not a toast (redesign E09 decision 8). For a committee's secretaries and administrators while it is active.
 */
export function ScheduleMeetingPage({ forumId, from = 'committee' }: { forumId: string; from?: ScheduleFrom }) {
  const intl = useIntl()
  const forum = useQuery({ ...getForumOptions({ path: { forumId } }), retry: false })
  const policy = useQuery({
    ...getForumPolicyOptions({ path: { forumId }, query: { on: today() } }),
    enabled: forum.data?.canManageMembers === true,
  })
  const back =
    from === 'meetings' ? (
      <BackLink to="/me/meetings" className="self-start">
        {intl.formatMessage(messages.backToMeetings)}
      </BackLink>
    ) : (
      <BackLink to={`/committees/${forumId}`} search={{ tab: 'meetings' }} className="self-start">
        {intl.formatMessage(mmv.backTo, { name: forum.data?.name ?? '' })}
      </BackLink>
    )
  if (forum.isPending || (forum.data?.canManageMembers && policy.isPending)) return <LoadingState />
  if (forum.isError) return pageStateFor(forum.error, { onRetry: () => void forum.refetch() })
  if (!forum.data.canManageMembers || forum.data.status !== 'ACTIVE') return <NoAccessState />
  return (
    <section aria-labelledby="schedule-meeting-title" className="flex flex-col">
      {back}
      <PageHeader
        title={<span id="schedule-meeting-title">{intl.formatMessage(mmv.newTitle, { name: forum.data.name })}</span>}
        description={intl.formatMessage(mm.scheduleExplain)}
      />
      <ScheduleForm forum={forum.data} policy={policy.data} from={from} />
    </section>
  )
}

function ScheduleForm({
  forum,
  policy,
  from,
}: {
  forum: ForumResponse
  policy: ForumPolicyResponse | undefined
  from: ScheduleFrom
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
    const notice: ScheduleNotice = failed ? { guestsFailed: failed } : {}
    let scheduled = false
    if (andSchedule) {
      try {
        await scheduleMeeting({ path: { meetingId: meeting.id }, headers: ifMatch(meeting), throwOnError: true })
        scheduled = true
      } catch (problem) {
        notice.notScheduled = meetingRefusal(intl, terms, problem)
      }
    }
    await refreshMeetings(queryClient)
    if (scheduled || !andSchedule) toast.show(intl.formatMessage(scheduled ? mm.scheduled : mm.savedDraft), 'success')
    void navigate({
      to: '/meetings/$meetingId',
      params: { meetingId: meeting.id },
      ...(notice.notScheduled !== undefined || notice.guestsFailed ? { state: scheduleNoticeState(notice) } : {}),
    })
    return undefined
  }

  return (
    <FormPage
      form={form}
      className="flex max-w-3xl flex-col gap-4"
      submitLabel={intl.formatMessage(mm.scheduleSubmit)}
      // The blue of Scheduled (owner feedback 2026-12-19).
      tone="submit"
      secondary={{ label: intl.formatMessage(mm.saveDraft), onSubmit: (values) => save(values, false) }}
      // Cancel goes back; the new meeting's page opens once it is saved. Leaving with changes asks first.
      discard={false}
      actions={
        <Button
          variant="outline"
          render={
            from === 'meetings' ? (
              <Link to="/me/meetings" />
            ) : (
              <Link to="/committees/$forumId" params={{ forumId: forum.id }} search={{ tab: 'meetings' }} />
            )
          }
        >
          {intl.formatMessage(mm.dismiss)}
        </Button>
      }
      onSubmit={(values) => save(values, true)}
    >
      <Group title={intl.formatMessage(messages.meeting)}>
        <KindField form={form} />
        <TitleField form={form} />
      </Group>
      <Group title={intl.formatMessage(messages.when)}>
        <TimesFields form={form} />
      </Group>
      <Group title={intl.formatMessage(messages.where)}>
        <PlaceFields form={form} />
      </Group>
      <Group title={intl.formatMessage(messages.access)}>
        <ClassificationField
          form={form}
          floorId={forum.classificationId ?? policy?.defaultClassificationId}
          withDefault
        />
        <GuestsField form={form} />
      </Group>
    </FormPage>
  )
}
