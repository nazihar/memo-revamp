import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { addMeetingGuest, createMeeting, createOpenMeeting, scheduleMeeting } from '@/api/generated/sdk.gen'
import { getForumOptions, getForumPolicyOptions, listForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumResponse, MeetingResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, NoAccessState, pageStateFor } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { today } from '@/features/forums/shared'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { placeBody, timesBody } from './form'
import { ClassificationField, KindField, PlaceFields, TimesFields, TitleField } from './MeetingFields'
import { mm, mmv } from './messages'
import { scheduleNoticeState, type ScheduleNotice } from './page/schedule-notice'
import { CommitteeRules } from './schedule/CommitteeRules'
import { FirstItems } from './schedule/FirstItems'
import {
  asMeetingForm,
  itemsBody,
  scheduleProblems,
  scheduleValues,
  titleOf,
  type FromMemo,
  type ScheduleForm,
  type ScheduleValues,
} from './schedule/form'
import { Group } from './schedule/Group'
import { sm, smt } from './schedule/messages'
import { MembersLine, PeopleToInvite } from './schedule/PeopleFields'
import { useFromMemo } from './schedule/from-memo'
import { openRefusal } from './open/words'
import { ifMatch, meetingRefusal, refreshMeetings } from './shared'

/** Where the page was opened from, so Back and Cancel return there: the committee's Meetings tab, or Meetings. */
export type ScheduleFrom = 'committee' | 'meetings'

/**
 * "Schedule a meeting" (memo-meeting board 2, ADR-0085): one page, with or without a committee. The committee is one
 * field. Without one, which is how the page opens at `/meetings/new`, anyone organises a meeting for the people they
 * invite, with the first agenda items; "Send invitation" sends the date, the place and the agenda together. With one
 * (`/committees/$forumId/meetings/new` opens with it chosen), its secretaries schedule its meeting as before (flow N2):
 * its members come by themselves, and its rules are listed. "Save as draft" tells nobody. Either way the new meeting's
 * page opens; when scheduling or a guest failed after a committee's draft was saved, it says so at its top, not in a
 * toast (redesign E09 decision 8).
 */
export function ScheduleMeetingPage({
  forumId,
  from = 'meetings',
  memoId,
}: {
  forumId?: string
  from?: ScheduleFrom
  /** The memo taken to this new meeting: the title, the people and the agenda are filled in from it (ADR-0086). */
  memoId?: string | undefined
}) {
  const intl = useIntl()
  const forum = useQuery({
    ...getForumOptions({ path: { forumId: forumId ?? '' } }),
    enabled: forumId !== undefined,
    retry: false,
  })
  if (forumId !== undefined) {
    if (forum.isPending) return <LoadingState />
    if (forum.isError) return pageStateFor(forum.error, { onRetry: () => void forum.refetch() })
    if (!forum.data.canManageMembers || forum.data.status !== 'ACTIVE') return <NoAccessState />
  }
  return (
    <section aria-labelledby="schedule-meeting-title" className="flex flex-col">
      {from === 'committee' && forum.data ? (
        <BackLink to={`/committees/${forum.data.id}`} search={{ tab: 'meetings' }} className="self-start">
          {intl.formatMessage(mmv.backTo, { name: forum.data.name })}
        </BackLink>
      ) : (
        <BackLink to="/me/meetings" className="self-start">
          {intl.formatMessage(sm.backToMeetings)}
        </BackLink>
      )}
      <PageHeader title={<span id="schedule-meeting-title">{intl.formatMessage(sm.title)}</span>} />
      {memoId === undefined ? (
        <ScheduleFormPage opened={forum.data} from={from} />
      ) : (
        <WithMemo memoId={memoId}>{(memo) => <ScheduleFormPage opened={undefined} from={from} memo={memo} />}</WithMemo>
      )}
    </section>
  )
}

/** Reads what the form is filled in with from the memo; without it (gone, or not the reader's), the empty form. */
function WithMemo({ memoId, children }: { memoId: string; children: (memo: FromMemo | undefined) => ReactNode }) {
  const memo = useFromMemo(memoId)
  return memo.pending ? <LoadingState /> : children(memo.data)
}

/** The committees the viewer schedules meetings for: the active ones they are secretary of, [opened] among them. */
function useOwnCommittees(opened: ForumResponse | undefined): ForumResponse[] {
  const intl = useIntl()
  const forums = useQuery(listForumsOptions())
  const own = (forums.data ?? []).filter((f) => f.canManageMembers && f.status === 'ACTIVE' && f.id !== opened?.id)
  return [...own, ...(opened ? [opened] : [])].sort((a, b) => a.name.localeCompare(b.name, intl.locale))
}

function ScheduleFormPage({
  opened,
  from,
  memo,
}: {
  opened: ForumResponse | undefined
  from: ScheduleFrom
  memo?: FromMemo | undefined
}) {
  const intl = useIntl()
  const committees = useOwnCommittees(opened)
  const form = useAppForm({ defaultValues: scheduleValues(opened?.id ?? '', memo) })
  const chosen = useSelector(form.store, (s) => s.values.forumId)
  const forum = committees.find((f) => f.id === chosen)
  const save = useSave()
  return (
    <FormPage
      form={form}
      className="flex max-w-3xl flex-col gap-4"
      submitLabel={intl.formatMessage(forum ? mm.scheduleSubmit : sm.send)}
      // The blue of Scheduled (owner feedback 2026-12-19).
      tone="submit"
      secondary={{ label: intl.formatMessage(mm.saveDraft), onSubmit: (values) => save(values, false) }}
      // Cancel goes back; the new meeting's page opens once it is saved. Leaving with changes asks first.
      discard={false}
      actions={
        <Button
          variant="outline"
          render={
            from === 'committee' && opened ? (
              <Link to="/committees/$forumId" params={{ forumId: opened.id }} search={{ tab: 'meetings' }} />
            ) : (
              <Link to="/me/meetings" />
            )
          }
        >
          {intl.formatMessage(mm.dismiss)}
        </Button>
      }
      onSubmit={(values) => save(values, true)}
    >
      <Fields form={form} committees={committees} forum={forum} memo={memo} />
    </FormPage>
  )
}

function Fields({
  form,
  committees,
  forum,
  memo,
}: {
  form: ScheduleForm
  committees: ForumResponse[]
  forum: ForumResponse | undefined
  memo: FromMemo | undefined
}) {
  const intl = useIntl()
  const fields = asMeetingForm(form)
  const policy = useQuery({
    ...getForumPolicyOptions({ path: { forumId: forum?.id ?? '' }, query: { on: today() } }),
    enabled: forum !== undefined,
  })
  return (
    <>
      <Group title={intl.formatMessage(sm.meeting)}>
        <CommitteeField form={form} committees={committees} />
        {forum ? <KindField form={fields} /> : null}
        <TitleField
          key={forum ? 'committee' : 'open'}
          form={fields}
          open={!forum}
          // Who may read the memo by then is not known here, so it is said for as long as the title is the subject.
          hintFor={(title) => (memo && title === titleOf(memo) ? intl.formatMessage(sm.memoTitle) : undefined)}
        />
      </Group>
      <Group title={intl.formatMessage(sm.people)}>
        {forum ? <MembersLine count={forum.memberCount} /> : null}
        <PeopleToInvite form={form} guests={forum !== undefined} />
        <ClassificationField
          form={fields}
          floorId={forum ? (forum.classificationId ?? policy.data?.defaultClassificationId) : null}
          withDefault
          open={!forum}
        />
      </Group>
      <Group title={intl.formatMessage(sm.whenAndWhere)}>
        <TimesFields form={fields} />
        <PlaceFields form={fields} />
      </Group>
      {forum ? (
        policy.data ? (
          <CommitteeRules policy={policy.data} />
        ) : null
      ) : (
        <Group title={intl.formatMessage(sm.agenda)}>
          <FirstItems form={form} />
        </Group>
      )}
    </>
  )
}

/** "No committee", or one of the viewer's own; another choice puts the level back to the usual one of what is chosen. */
function CommitteeField({ form, committees }: { form: ScheduleForm; committees: ForumResponse[] }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <form.AppField
      name="forumId"
      listeners={{
        onChange: () => {
          form.setFieldValue('classificationId', '')
        },
      }}
    >
      {(field) => (
        <field.CustomField
          label={intl.formatMessage(smt.committee, terms)}
          hint={intl.formatMessage(field.state.value ? smt.committeeHint : smt.noCommitteeHint, terms)}
        >
          {(p) => (
            <ComboboxSelect
              {...p}
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next ?? '')
                field.handleBlur()
              }}
              options={[
                { value: '', label: intl.formatMessage(smt.noCommittee, terms) },
                ...committees.map((f) => ({ value: f.id, label: f.name })),
              ]}
              searchLabel={intl.formatMessage(smt.search, terms)}
              emptyText={intl.formatMessage(smt.none, terms)}
            />
          )}
        </field.CustomField>
      )}
    </form.AppField>
  )
}

/** Creates the meeting, with or without a committee, and opens its page; [now] schedules it (sends the invitation) too. */
function useSave(): (values: ScheduleValues, now: boolean) => Promise<Refusal | undefined> {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [idempotencyKey] = useState(newIdempotencyKey)
  const headers = { 'Idempotency-Key': idempotencyKey }

  const refused = (problem: unknown, values: ScheduleValues, words = meetingRefusal): Refusal => {
    const fields = scheduleProblems(intl, terms, problem, values)
    return Object.keys(fields).length ? { fields } : words(intl, terms, problem)
  }
  const open = async (meeting: MeetingResponse, done: string | undefined, notice: ScheduleNotice = {}) => {
    await refreshMeetings(queryClient)
    if (done) toast.show(done, 'success')
    void navigate({
      to: '/meetings/$meetingId',
      params: { meetingId: meeting.id },
      ...(notice.notScheduled !== undefined || notice.guestsFailed ? { state: scheduleNoticeState(notice) } : {}),
    })
  }
  const shared = (values: ScheduleValues) => ({
    ...timesBody(values),
    ...placeBody(values),
    ...(values.classificationId ? { classificationId: values.classificationId } : {}),
  })

  const withoutCommittee = async (values: ScheduleValues, now: boolean): Promise<Refusal | undefined> => {
    if (now && !values.guests.length) return { fields: { guests: intl.formatMessage(sm.nobodyInvited) } }
    try {
      const { data } = await createOpenMeeting({
        headers,
        body: {
          title: values.title.trim(),
          ...shared(values),
          people: values.guests.map((p) => p.id),
          items: itemsBody(values),
          send: now,
        },
        throwOnError: true,
      })
      await open(data, intl.formatMessage(now ? sm.sent : mm.savedDraft))
    } catch (problem) {
      return refused(problem, values, openRefusal)
    }
  }

  const ofCommittee = async (values: ScheduleValues, now: boolean): Promise<Refusal | undefined> => {
    let meeting: MeetingResponse
    try {
      const created = await createMeeting({
        path: { forumId: values.forumId },
        headers,
        body: {
          kind: values.kind,
          ...(values.title.trim() ? { title: values.title.trim() } : {}),
          ...shared(values),
        },
        throwOnError: true,
      })
      meeting = created.data
    } catch (problem) {
      return refused(problem, values)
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
    if (now) {
      try {
        await scheduleMeeting({ path: { meetingId: meeting.id }, headers: ifMatch(meeting), throwOnError: true })
      } catch (problem) {
        notice.notScheduled = meetingRefusal(intl, terms, problem)
      }
    }
    const done = now ? (notice.notScheduled === undefined ? mm.scheduled : undefined) : mm.savedDraft
    await open(meeting, done && intl.formatMessage(done), notice)
  }

  return (values, now) => (values.forumId ? ofCommittee(values, now) : withoutCommittee(values, now))
}
