import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { listReferTargetsOptions } from '@/api/generated/@tanstack/react-query.gen'
import {
  acceptForumSubmission,
  declineForumSubmission,
  deferForumSubmission,
  editForumSubmission,
  referForumSubmission,
  returnForumSubmission,
} from '@/api/generated/sdk.gen'
import type { SubmissionPolicy } from '@/api/generated/types.gen'
import { all, atMost, notBefore, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { usePlaceOnAgenda } from '@/features/meetings/agenda/PlaceOnAgenda'
import type { Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { FieldPicker } from './MemberSheet'
import { fmt, fmv } from './messages'
import type { Submission } from './papers'
import { pm } from './papers-messages'
import { today } from './shared'
import { sm, smt, smv } from './submission-messages'
import { refreshPapers, triageFieldProblems, triageRefusal, type TriageAction } from './submissions'

type Purpose = Submission['purpose']
const PURPOSES: Purpose[] = ['DECISION', 'DISCUSSION', 'INFORMATION']

/** The triage dialogs' fields, named as the server names them so its field errors land under them. */
interface TriageValues {
  reason: string
  targetDate: string
  forumId: string
  purpose: Purpose
  resolutionSought: string
  presenterId?: Picked
}

/** The paper's version as the server's ETag spells it; every triage call sends it (`If-Match`). */
function ifMatch(s: Submission) {
  return { 'If-Match': `"${String(s.version)}"` }
}

/**
 * The triage dialogs of flow M1, one per action. Each says in plain words what happens to the memo; return, decline,
 * refer and defer need a reason, checked here and by the server (`REASON_REQUIRED`). Every call sends `If-Match`, so a
 * paper someone else triaged meanwhile is refused (412, or `WRONG_STATE`) and the lists reload. The cover sheet is a
 * side sheet (a long form), the others centred dialogs (redesign E09 design §3.2). Refer lists the refer targets
 * (E09-a): every active committee but this one that the secretary is cleared for, whether or not they sit on it.
 */
export function TriageDialog({
  action,
  submission,
  policy,
  onClose,
}: {
  action: TriageAction
  submission: Submission
  /** The committee type's paper policy, for the deadline sentence under the target date. */
  policy?: SubmissionPolicy
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const targets = useQuery({
    ...listReferTargetsOptions({ path: { forumId: submission.forumId } }),
    enabled: action === 'refer',
  })
  // Redesign E02 T6c: the kit's forms.
  const form = useAppForm<TriageValues>({
    defaultValues: {
      reason: '',
      targetDate: action === 'accept' || action === 'cover' ? (submission.targetDate ?? '') : '',
      forumId: '',
      purpose: submission.purpose,
      resolutionSought: submission.resolutionSought ?? '',
      presenterId: submission.presenter ? { id: submission.presenter.id, label: submission.presenter.name } : undefined,
    },
  })
  // Flow O6 (E03 T7): Accept can also place the paper on the agenda of a coming meeting.
  const onAgenda = usePlaceOnAgenda(submission.forumId, action === 'accept')

  const needsReason = action === 'defer' || action === 'return' || action === 'decline' || action === 'refer'
  const path = { forumId: submission.forumId, id: submission.id }

  const run = async (call: () => Promise<unknown>, done: MessageDescriptor): Promise<Refusal | undefined> => {
    try {
      await call()
      await refreshPapers(queryClient)
      toast.show(intl.formatMessage(done), 'success')
      onClose()
      return undefined
    } catch (problem) {
      const fields = triageFieldProblems(intl, terms, problem)
      if (Object.keys(fields).length) return { fields }
      await refreshPapers(queryClient)
      return triageRefusal(intl, terms, problem)
    }
  }

  const acceptAndPlace = async (): Promise<string | undefined> => {
    const refused = await onAgenda.place(submission.id)
    await refreshPapers(queryClient)
    if (refused) return refused
    toast.show(onAgenda.done, 'success')
    onClose()
    return undefined
  }

  const submit = (v: TriageValues): Promise<Refusal | undefined> => {
    const text = v.reason.trim()
    const date = v.targetDate || null
    const { forumId, purpose } = v
    switch (action) {
      case 'accept':
        if (onAgenda.chosen) return acceptAndPlace()
        return run(
          () =>
            acceptForumSubmission({
              path,
              headers: ifMatch(submission),
              body: { targetDate: date },
              throwOnError: true,
            }),
          sm.doneAccepted,
        )
      case 'defer':
        return run(
          () =>
            deferForumSubmission({
              path,
              headers: ifMatch(submission),
              body: { reason: text, targetDate: date },
              throwOnError: true,
            }),
          sm.doneDeferred,
        )
      case 'return':
        return run(
          () =>
            returnForumSubmission({ path, headers: ifMatch(submission), body: { reason: text }, throwOnError: true }),
          sm.doneReturned,
        )
      case 'decline':
        return run(
          () =>
            declineForumSubmission({ path, headers: ifMatch(submission), body: { reason: text }, throwOnError: true }),
          sm.doneDeclined,
        )
      case 'refer':
        return run(
          () =>
            referForumSubmission({
              path,
              headers: ifMatch(submission),
              body: { forumId, reason: text },
              throwOnError: true,
            }),
          sm.doneReferred,
        )
      case 'cover':
        return run(
          () =>
            editForumSubmission({
              path,
              headers: ifMatch(submission),
              body: {
                purpose,
                resolutionSought: v.resolutionSought.trim() || null,
                presenterId: v.presenterId?.id ?? null,
                targetDate: date,
              },
              throwOnError: true,
            }),
          sm.doneSaved,
        )
    }
  }

  // A paper the memo does not wait for: sent by one of its people for discussion, or for information by its route.
  const aside = submission.sentBy
    ? action !== 'cover' && sm.sentLead
    : !submission.waits && action !== 'cover' && action !== 'accept' && action !== 'defer' && sm.infoOnlyLead
  const leads: Record<TriageAction, string> = {
    accept: intl.formatMessage(smt.acceptLead, terms),
    defer: intl.formatMessage(smt.deferLead, terms),
    return: intl.formatMessage(smt.returnLead, terms),
    decline: intl.formatMessage(smt.declineLead, terms),
    refer: intl.formatMessage(smt.referLead, terms),
    cover: intl.formatMessage(sm.coverLead),
  }
  const titles: Record<TriageAction, string> = {
    accept: intl.formatMessage(sm.acceptTitle),
    defer: intl.formatMessage(sm.deferTitle),
    return: intl.formatMessage(sm.returnTitle),
    decline: intl.formatMessage(sm.declineTitle),
    refer: intl.formatMessage(smt.referTitle, terms),
    cover: intl.formatMessage(sm.coverTitle),
  }
  const submits: Record<TriageAction, string> = {
    accept: intl.formatMessage(sm.acceptSubmit),
    defer: intl.formatMessage(sm.deferSubmit),
    return: intl.formatMessage(sm.returnSubmit),
    decline: intl.formatMessage(sm.declineSubmit),
    refer: intl.formatMessage(sm.referSubmit),
    cover: intl.formatMessage(sm.save),
  }
  const memo = submission.memo
    ? `${submission.memo.reference ?? ''} ${submission.memo.subject}`.trim()
    : intl.formatMessage(pm.restricted)
  // The server leaves out this committee and the dissolved ones; the filter keeps a stale cache honest.
  const others = (targets.data ?? []).filter((f) => f.id !== submission.forumId)

  return (
    <FormDialog
      form={form}
      side={action === 'cover'}
      title={titles[action]}
      description={
        <span className="flex flex-col gap-1">
          <span dir="auto" className="font-medium text-foreground">
            {memo}
          </span>
          <span>{aside ? intl.formatMessage(aside) : leads[action]}</span>
        </span>
      }
      submitLabel={action === 'accept' && onAgenda.chosen ? onAgenda.submitLabel : submits[action]}
      destructive={action === 'decline'}
      // The colour of the state it leads to (2026-12-13, owner feedback 2026-12-19): Accept green, Return and Defer
      // the amber of Returned and Deferred, Decline red.
      {...(action === 'accept' ? { tone: 'approve' as const } : {})}
      {...(action === 'return' || action === 'defer' ? { tone: 'return' as const } : {})}
      onSubmit={submit}
      onClose={onClose}
    >
      {action === 'cover' ? (
        <>
          {/* Three choices that stay in view: radios (redesign E02 T3, design §5). */}
          <form.AppField name="purpose">
            {(field) => (
              <field.RadioField
                label={intl.formatMessage(sm.purpose)}
                listClassName="gap-3"
                options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(pm[x]) }))}
              />
            )}
          </form.AppField>
          <form.AppField name="resolutionSought" validators={{ onDynamic: atMost(2000) }}>
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(sm.resolutionSought)}
                hint={intl.formatMessage(smt.resolutionHint, terms)}
                optional
                rows={3}
              />
            )}
          </form.AppField>
          <form.AppField name="presenterId">
            {(field) => (
              <field.CustomField label={intl.formatMessage(sm.presenter)} optional>
                {(p) => (
                  <FieldPicker
                    control={p}
                    kind="user"
                    value={field.state.value}
                    onChange={(next) => {
                      field.handleChange(next)
                      field.handleBlur()
                    }}
                  />
                )}
              </field.CustomField>
            )}
          </form.AppField>
        </>
      ) : null}
      {action === 'refer' ? (
        <form.AppField name="forumId" validators={{ onDynamic: required }}>
          {(field) => (
            <field.ComboboxField
              label={intl.formatMessage(smt.referTo, terms)}
              required
              options={others.map((f) => ({
                value: f.id,
                label: intl.formatMessage(fmv.nameWithCode, { name: f.name, code: f.code }),
              }))}
              placeholder={intl.formatMessage(sm.choose)}
              searchLabel={intl.formatMessage(fmt.search, terms)}
              emptyText={intl.formatMessage(fmt.searchEmpty, terms)}
            />
          )}
        </form.AppField>
      ) : null}
      {onAgenda.field}
      {(action === 'accept' && !onAgenda.chosen) || action === 'defer' || action === 'cover' ? (
        <form.AppField name="targetDate" validators={{ onDynamic: notBefore(today) }}>
          {(field) => (
            <field.DateField
              label={intl.formatMessage(sm.targetDate)}
              optional
              hint={
                policy && action !== 'defer'
                  ? intl.formatMessage(smv.deadline, {
                      days: policy.deadlineWorkingDays ?? 5,
                      mode: policy.lateMode ?? 'CHAIR_APPROVAL',
                    })
                  : undefined
              }
              min={today()}
            />
          )}
        </form.AppField>
      ) : null}
      {needsReason ? (
        <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(2000)) }}>
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(sm.reason)}
              hint={intl.formatMessage(action === 'return' ? sm.returnHint : sm.reasonHint)}
              required
              rows={3}
            />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}
