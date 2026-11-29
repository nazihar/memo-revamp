import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { changeForumMemberRole, endForumMember, renewForumMember, withdrawForumMember } from '@/api/generated/sdk.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AlertDialog } from '@/components/ui/dialog'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { fm, fmv } from './messages'
import {
  ADMIN_ROLES,
  END_REASONS,
  ROLES,
  addDays,
  formatDay,
  forumRefusal,
  memberName,
  refreshForums,
  refusalMessage,
  secretaryOnly,
  termEnd,
  today,
  votesByDefault,
  type EndReason,
  type Role,
} from './shared'

interface Props {
  forum: ForumResponse
  member: MemberResponse
  onClose: () => void
}

/**
 * Runs a member change, reloads the committee, and turns a refusal into the form's: the server's field errors under
 * their fields (redesign E02 T6c), otherwise a sentence in the "Not done" alert.
 */
function useChange() {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  return async (call: () => Promise<unknown>, onDone: () => void): Promise<Refusal | undefined> => {
    try {
      await call()
      await refreshForums(queryClient)
      toast.show(intl.formatMessage(fm.saved), 'success')
      onDone()
      return undefined
    } catch (problem) {
      if (isProblem(problem) && problem.status === 412) await refreshForums(queryClient)
      return forumRefusal(intl, terms, problem)
    }
  }
}

/**
 * Renew (flow K4): "Term 3 starts on 1 Jul 2028, ending …". The next term starts the day after this one ends, as a new
 * row; this row is kept. Passing the type's most-consecutive-terms limit warns, never blocks.
 */
export function RenewDialog({ forum, member, policy, onClose }: Props & { policy?: ForumPolicyResponse }) {
  const intl = useIntl()
  const toast = useToast()
  const change = useChange()
  const start = member.termEndsOn ? addDays(member.termEndsOn, 1) : today()
  const months = policy?.termPolicy.termMonths ?? undefined
  const max = policy?.termPolicy.maxTerms ?? undefined
  const next = member.termNumber + 1
  const form = useAppForm({ defaultValues: { termEndsOn: months ? termEnd(start, months) : '', authority: '' } })

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(fmv.renewTitle, { name: memberName(intl, member) })}
      description={intl.formatMessage(fmv.renewLead, { n: next, date: formatDay(intl, start) })}
      submitLabel={intl.formatMessage(fm.renewSubmit)}
      onSubmit={({ termEndsOn, authority }) =>
        change(async () => {
          const renewed = await renewForumMember({
            path: { forumId: forum.id, memberId: member.id },
            body: {
              ...(termEndsOn ? { termEndsOn } : {}),
              ...(authority.trim() ? { authority: authority.trim() } : {}),
            },
            throwOnError: true,
          })
          if (renewed.data.beyondMaxTerms && max) toast.show(intl.formatMessage(fmv.renewedBeyond, { max }))
        }, onClose)
      }
      onClose={onClose}
    >
      {max && next > max ? (
        <p
          role="note"
          className="rounded-md border border-status-warn-fg/30 bg-status-warn-bg p-3 text-sm text-status-warn-fg"
        >
          {intl.formatMessage(fmv.renewBeyond, { n: next, max })}
        </p>
      ) : null}
      <form.AppField name="termEndsOn">
        {(field) => (
          <field.DateField
            label={intl.formatMessage(fm.renewEnds)}
            hint={months ? intl.formatMessage(fmv.termFromType, { months }) : intl.formatMessage(fm.termEndsOpenHint)}
          />
        )}
      </form.AppField>
      <form.AppField name="authority">
        {(field) => (
          <field.TextField
            label={intl.formatMessage(fm.authority)}
            hint={intl.formatMessage(fm.authorityHint)}
            optionalLabel={intl.formatMessage(fm.optional)}
            maxLength={500}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Change role (flow K4): the new role, its first day and whether it votes. The term continues on a new row. */
export function ChangeRoleDialog({ forum, member, onClose }: Props) {
  const intl = useIntl()
  const change = useChange()
  const limited = secretaryOnly(forum)
  const roles = ROLES.filter((r) => r !== member.role && (!limited || !ADMIN_ROLES.includes(r)))
  const earliest = addDays(member.startsOn, 1)
  const first: Role = roles[0] ?? 'MEMBER'
  const form = useAppForm({
    defaultValues: { role: first, from: today() < earliest ? earliest : today(), voting: votesByDefault(first) },
  })

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(fmv.changeRoleTitle, { name: memberName(intl, member) })}
      description={intl.formatMessage(fm.changeRoleLead)}
      submitLabel={intl.formatMessage(fm.changeRoleSubmit)}
      onSubmit={({ role, from, voting }) =>
        change(
          () =>
            changeForumMemberRole({
              path: { forumId: forum.id, memberId: member.id },
              body: { role, voting, ...(from ? { from } : {}) },
              throwOnError: true,
            }),
          onClose,
        )
      }
      onClose={onClose}
    >
      <form.AppField
        name="role"
        listeners={{
          onChange: ({ value }) => {
            form.setFieldValue('voting', votesByDefault(value))
          },
        }}
      >
        {(field) => (
          <field.SelectField<Role>
            label={intl.formatMessage(fm.newRole)}
            hint={limited ? intl.formatMessage(fm.secretaryHint) : undefined}
            className="w-64"
            options={roles.map((r) => ({ value: r, label: intl.formatMessage(fm[r]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="from">
        {(field) => <field.DateField label={intl.formatMessage(fm.newRoleFrom)} min={earliest} />}
      </form.AppField>
      <form.AppField name="voting">
        {(field) => (
          <field.CheckboxField label={intl.formatMessage(fm.votes)} hint={intl.formatMessage(fm.votesHint)} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** End (flow K4): the last day and why (Resigned, Term completed, Removed, Other with words). The row is kept. */
export function EndDialog({ forum, member, onClose }: Props) {
  const intl = useIntl()
  const change = useChange()
  const form = useAppForm<{ endedOn: string; reason: EndReason; note: string }>({
    defaultValues: {
      endedOn: today() < member.startsOn ? member.startsOn : today(),
      reason: 'RESIGNED',
      note: '',
    },
  })
  const reason = useSelector(form.store, (s) => s.values.reason)

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(fmv.endTitle, { name: memberName(intl, member) })}
      description={intl.formatMessage(fm.endLead)}
      submitLabel={intl.formatMessage(fm.endSubmit)}
      destructive
      onSubmit={(v) =>
        change(
          () =>
            endForumMember({
              path: { forumId: forum.id, memberId: member.id },
              headers: { 'If-Match': `"${String(member.version)}"` },
              body: {
                reason: v.reason,
                ...(v.endedOn ? { endedOn: v.endedOn } : {}),
                ...(v.note.trim() ? { note: v.note.trim() } : {}),
              },
              throwOnError: true,
            }),
          onClose,
        )
      }
      onClose={onClose}
    >
      <form.AppField name="endedOn">
        {(field) => <field.DateField label={intl.formatMessage(fm.lastDay)} min={member.startsOn} />}
      </form.AppField>
      <form.AppField name="reason">
        {(field) => (
          <div className="flex flex-col gap-1">
            <p id="end-reason-label" className="mb-1 text-sm font-medium">
              {intl.formatMessage(fm.reason)}
            </p>
            <RadioGroup
              aria-labelledby="end-reason-label"
              value={field.state.value}
              onValueChange={(value) => {
                field.handleChange(String(value) as EndReason)
              }}
              className="gap-3"
            >
              {END_REASONS.map((r) => (
                <Label key={r} className="font-normal">
                  <RadioGroupItem value={r} />
                  {intl.formatMessage(fm[r])}
                </Label>
              ))}
            </RadioGroup>
          </div>
        )}
      </form.AppField>
      <form.AppField
        name="note"
        validators={{
          // "Other" needs words (flow K4); with the other reasons the note may stay empty.
          onDynamic: ({ value, fieldApi }) =>
            fieldApi.form.getFieldValue('reason') === 'OTHER' && !value.trim()
              ? intl.formatMessage(fm.required)
              : undefined,
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(fm.note)}
            hint={intl.formatMessage(fm.noteHint)}
            required={reason === 'OTHER'}
            optionalLabel={intl.formatMessage(fm.optional)}
            rows={3}
            maxLength={500}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Withdraw (row menu of an upcoming row): asks first; the row stays in the history as withdrawn. */
export function WithdrawDialog({ forum, member, onClose }: Props) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withdraw = async () => {
    try {
      await withdrawForumMember({ path: { forumId: forum.id, memberId: member.id }, throwOnError: true })
      await refreshForums(queryClient)
      toast.show(intl.formatMessage(fm.saved), 'success')
    } catch (problem) {
      toast.show(refusalMessage(intl, terms, problem), 'error')
    }
  }
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(fmv.withdrawTitle, { name: memberName(intl, member) })}
      description={intl.formatMessage(fm.withdrawLead)}
      confirmLabel={intl.formatMessage(fm.withdraw)}
      cancelLabel={intl.formatMessage(fm.cancel)}
      destructive
      onConfirm={() => void withdraw()}
    />
  )
}
