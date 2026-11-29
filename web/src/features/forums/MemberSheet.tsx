import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { addForumMember, editForumMember } from '@/api/generated/sdk.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DatePicker } from '@/components/ui/date-picker'
import type { FieldControlProps } from '@/components/ui/field'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useToast } from '@/components/ui/toast-context'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { fm, fmv } from './messages'
import {
  ADMIN_ROLES,
  ROLES,
  forumRefusal,
  memberName,
  refreshForums,
  secretaryOnly,
  termEnd,
  today,
  votesByDefault,
  type Role,
} from './shared'

/**
 * The directory picker inside a form field (`field.CustomField`, redesign E02 T6c): the field's label names it through
 * `id`, and its hint and error describe it.
 */
export function FieldPicker({
  control,
  kind,
  value,
  onChange,
}: {
  control: FieldControlProps
  kind: 'user' | 'position'
  value?: Picked
  onChange: (picked: Picked | undefined) => void
}) {
  return (
    <PeoplePicker
      id={control.id}
      describedBy={control['aria-describedby']}
      invalid={Boolean(control['aria-invalid'])}
      kind={kind}
      value={value}
      onChange={onChange}
    />
  )
}

interface MemberValues {
  kind: 'PERSON' | 'POSITION'
  /** Named as the server names them, so its field errors land under them. */
  userId?: Picked
  positionId?: Picked
  role: Role
  voting: boolean
  attributes: string[]
  alternateUserId?: Picked
  startsOn: string
  termEndsOn: string
  authority: string
}

/**
 * "Add member" (flow K3), a side sheet (full screen on a phone): a person or a position, the role, whether they vote
 * (from the role), the type's attributes, an alternate, the term and the authority. With [member] it edits that row
 * instead: vote, attributes, alternate, planned term end and authority (If-Match on the row's version). A secretary is
 * not offered Chair or Secretary, and is told why.
 */
export function MemberSheet({
  forum,
  policy,
  member,
  onClose,
}: {
  forum: ForumResponse
  policy?: ForumPolicyResponse
  member?: MemberResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const limited = secretaryOnly(forum)
  const roles = ROLES.filter((r) => !limited || !ADMIN_ROLES.includes(r))
  const months = policy?.termPolicy.termMonths ?? undefined
  const typeAttributes = (policy?.memberAttributes ?? []).flatMap((a) =>
    a.key ? [{ key: a.key, label: a.label ?? a.key }] : [],
  )
  const form = useAppForm<MemberValues>({
    defaultValues: {
      kind: 'PERSON',
      role: member?.role ?? 'MEMBER',
      voting: member?.voting ?? true,
      attributes: member?.attributes ?? [],
      alternateUserId: member?.alternate ? { id: member.alternate.id, label: member.alternate.name } : undefined,
      startsOn: today(),
      termEndsOn: member ? (member.termEndsOn ?? '') : months ? termEnd(today(), months) : '',
      authority: member?.authority ?? '',
    },
  })
  const kind = useSelector(form.store, (s) => s.values.kind)
  // The planned end follows the start from the type's term until the person sets it.
  const endTyped = useRef(Boolean(member))
  const [idempotencyKey] = useState(newIdempotencyKey)

  const submit = async (v: MemberValues) => {
    const common = {
      voting: v.voting,
      attributes: v.attributes,
      ...(v.alternateUserId ? { alternateUserId: v.alternateUserId.id } : {}),
      ...(v.termEndsOn ? { termEndsOn: v.termEndsOn } : {}),
      ...(v.authority.trim() ? { authority: v.authority.trim() } : {}),
    }
    try {
      if (member) {
        await editForumMember({
          path: { forumId: forum.id, memberId: member.id },
          headers: { 'If-Match': `"${String(member.version)}"` },
          body: common,
          throwOnError: true,
        })
      } else {
        await addForumMember({
          path: { forumId: forum.id },
          headers: { 'Idempotency-Key': idempotencyKey },
          body: {
            ...(v.kind === 'PERSON' ? { userId: v.userId?.id } : { positionId: v.positionId?.id }),
            role: v.role,
            startsOn: v.startsOn,
            ...common,
          },
          throwOnError: true,
        })
      }
      await refreshForums(queryClient)
      toast.show(intl.formatMessage(fm.saved), 'success')
      onClose()
      return undefined
    } catch (problem) {
      if (isProblem(problem) && problem.status === 412) await refreshForums(queryClient)
      return forumRefusal(intl, terms, problem)
    }
  }

  return (
    <FormDialog
      form={form}
      side
      title={
        member
          ? intl.formatMessage(fmv.editTitle, { name: memberName(intl, member) })
          : intl.formatMessage(fmv.addTitle, { name: forum.name })
      }
      submitLabel={intl.formatMessage(member ? fm.save : fm.addMember)}
      onSubmit={submit}
      onClose={onClose}
    >
      {member ? null : (
        <>
          <form.AppField name="kind">
            {(field) => (
              <div className="flex flex-col gap-2">
                <p id="member-kind-label" className="mb-1 text-sm font-medium">
                  {intl.formatMessage(fm.who)}
                </p>
                <RadioGroup
                  aria-labelledby="member-kind-label"
                  value={field.state.value}
                  onValueChange={(value) => {
                    field.handleChange(value === 'POSITION' ? 'POSITION' : 'PERSON')
                  }}
                  className="gap-3"
                >
                  {(['PERSON', 'POSITION'] as const).map((k) => (
                    <Label key={k} className="font-normal">
                      <RadioGroupItem value={k} />
                      {intl.formatMessage(k === 'PERSON' ? fm.whoPerson : fm.whoPosition)}
                    </Label>
                  ))}
                </RadioGroup>
              </div>
            )}
          </form.AppField>
          {kind === 'PERSON' ? (
            <form.AppField
              name="userId"
              validators={{
                onDynamic: ({ value, fieldApi }) =>
                  fieldApi.form.getFieldValue('kind') === 'PERSON' && !value
                    ? intl.formatMessage(fm.pickPerson)
                    : undefined,
              }}
            >
              {(field) => (
                <field.CustomField label={intl.formatMessage(fm.person)}>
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
          ) : (
            <form.AppField
              name="positionId"
              validators={{
                onDynamic: ({ value, fieldApi }) =>
                  fieldApi.form.getFieldValue('kind') === 'POSITION' && !value
                    ? intl.formatMessage(fm.pickPosition)
                    : undefined,
              }}
            >
              {(field) => (
                <field.CustomField label={intl.formatMessage(fm.position)} hint={intl.formatMessage(fm.positionHint)}>
                  {(p) => (
                    <FieldPicker
                      control={p}
                      kind="position"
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
          )}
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
                label={intl.formatMessage(fm.role)}
                hint={limited ? intl.formatMessage(fm.secretaryHint) : undefined}
                className="w-64"
                options={roles.map((r) => ({ value: r, label: intl.formatMessage(fm[r]) }))}
              />
            )}
          </form.AppField>
        </>
      )}
      <form.AppField name="voting">
        {(field) => (
          <field.CheckboxField label={intl.formatMessage(fm.votes)} hint={intl.formatMessage(fm.votesHint)} />
        )}
      </form.AppField>
      {typeAttributes.length ? (
        <form.AppField name="attributes">
          {(field) => (
            <field.CheckboxGroupField
              legend={intl.formatMessage(fm.attributes)}
              hint={intl.formatMessage(fm.attributesHint)}
              options={typeAttributes.map((a) => ({ value: a.key, label: a.label }))}
            />
          )}
        </form.AppField>
      ) : null}
      <form.AppField name="alternateUserId">
        {(field) => (
          <field.CustomField
            label={intl.formatMessage(fm.alternate)}
            hint={intl.formatMessage(fm.alternateHint)}
            optionalLabel={intl.formatMessage(fm.optional)}
          >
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
      <div className="flex flex-wrap gap-4">
        {member ? null : (
          <form.AppField
            name="startsOn"
            validators={{ onDynamic: required }}
            listeners={{
              onChange: ({ value }) => {
                if (!endTyped.current && months && value)
                  form.setFieldValue('termEndsOn', termEnd(value, months), { dontUpdateMeta: true })
              },
            }}
          >
            {(field) => <field.DateField label={intl.formatMessage(fm.from)} required />}
          </form.AppField>
        )}
        <form.AppField name="termEndsOn">
          {(field) => (
            <field.CustomField
              label={intl.formatMessage(fm.termEnds)}
              hint={
                months && !member
                  ? intl.formatMessage(fmv.termFromType, { months })
                  : intl.formatMessage(fm.termEndsOpenHint)
              }
            >
              {(p) => (
                <DatePicker
                  {...p}
                  value={field.state.value}
                  onChange={(next) => {
                    endTyped.current = true
                    field.handleChange(next)
                    field.handleBlur()
                  }}
                />
              )}
            </field.CustomField>
          )}
        </form.AppField>
      </div>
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
