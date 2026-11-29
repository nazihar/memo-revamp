import { useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { addForumMember, editForumMember } from '@/api/generated/sdk.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Field } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SimpleSelect } from '@/components/ui/select'
import { useToast } from '@/components/ui/toast-context'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { FormDialog } from '@/components/ui/form-dialog'
import { fm, fmv } from './messages'
import {
  ADMIN_ROLES,
  ROLES,
  fieldProblems,
  memberName,
  refreshForums,
  refusalMessage,
  secretaryOnly,
  termEnd,
  today,
  votesByDefault,
  type Role,
} from './shared'

/** A labelled people or position picker: the picker is a combobox, so it gets its label through `id`. */
export function PickerField({
  label,
  hint,
  error,
  optional,
  kind,
  value,
  onChange,
}: {
  label: string
  hint?: string
  error?: string
  optional?: boolean
  kind: 'user' | 'position'
  value?: Picked
  onChange: (picked: Picked | undefined) => void
}) {
  const intl = useIntl()
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {optional ? (
          <span className="font-normal text-muted-foreground"> {intl.formatMessage(fm.optional)}</span>
        ) : null}
      </label>
      <PeoplePicker
        id={id}
        kind={kind}
        value={value}
        onChange={onChange}
        invalid={Boolean(error)}
        describedBy={[hintId, errorId].filter(Boolean).join(' ') || undefined}
      />
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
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
  const [kind, setKind] = useState<'PERSON' | 'POSITION'>('PERSON')
  const [person, setPerson] = useState<Picked>()
  const [position, setPosition] = useState<Picked>()
  const [role, setRole] = useState<Role>(member?.role ?? 'MEMBER')
  const [voting, setVoting] = useState(member?.voting ?? true)
  const [attributes, setAttributes] = useState<string[]>(member?.attributes ?? [])
  const [alternate, setAlternate] = useState<Picked | undefined>(
    member?.alternate ? { id: member.alternate.id, label: member.alternate.name } : undefined,
  )
  const [startsOn, setStartsOn] = useState(today())
  const [termEndsOn, setTermEndsOn] = useState(
    member ? (member.termEndsOn ?? '') : months ? termEnd(today(), months) : '',
  )
  const [endTyped, setEndTyped] = useState(Boolean(member))
  const [authority, setAuthority] = useState(member?.authority ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [idempotencyKey] = useState(newIdempotencyKey)

  const changeStart = (day: string) => {
    setStartsOn(day)
    if (!endTyped && months && day) setTermEndsOn(termEnd(day, months))
  }

  const submit = async () => {
    const found: Record<string, string> = {}
    if (!member && kind === 'PERSON' && !person) found.userId = intl.formatMessage(fm.pickPerson)
    if (!member && kind === 'POSITION' && !position) found.positionId = intl.formatMessage(fm.pickPosition)
    if (!member && !startsOn) found.startsOn = intl.formatMessage(fm.required)
    setErrors(found)
    if (Object.keys(found).length) return undefined
    const common = {
      voting,
      attributes,
      ...(alternate ? { alternateUserId: alternate.id } : {}),
      ...(termEndsOn ? { termEndsOn } : {}),
      ...(authority.trim() ? { authority: authority.trim() } : {}),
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
            ...(kind === 'PERSON' ? { userId: person?.id } : { positionId: position?.id }),
            role,
            startsOn,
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
      const fields = fieldProblems(intl, terms, problem)
      setErrors(fields)
      return Object.keys(fields).length ? undefined : refusalMessage(intl, terms, problem)
    }
  }

  return (
    <FormDialog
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
          <div className="flex flex-col gap-2">
            <p id="member-kind-label" className="mb-1 text-sm font-medium">
              {intl.formatMessage(fm.who)}
            </p>
            <RadioGroup
              aria-labelledby="member-kind-label"
              value={kind}
              onValueChange={(value) => {
                setKind(value === 'POSITION' ? 'POSITION' : 'PERSON')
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
          {kind === 'PERSON' ? (
            <PickerField
              label={intl.formatMessage(fm.person)}
              kind="user"
              value={person}
              onChange={setPerson}
              error={errors.userId}
            />
          ) : (
            <PickerField
              label={intl.formatMessage(fm.position)}
              hint={intl.formatMessage(fm.positionHint)}
              kind="position"
              value={position}
              onChange={setPosition}
              error={errors.positionId}
            />
          )}
          <Field
            label={intl.formatMessage(fm.role)}
            hint={limited ? intl.formatMessage(fm.secretaryHint) : undefined}
            error={errors.role}
          >
            {(p) => (
              <SimpleSelect<Role>
                {...p}
                className="w-64"
                value={role}
                onValueChange={(next) => {
                  setRole(next)
                  setVoting(votesByDefault(next))
                }}
                options={roles.map((r) => ({ value: r, label: intl.formatMessage(fm[r]) }))}
              />
            )}
          </Field>
        </>
      )}
      <div className="flex flex-col gap-1.5">
        <Label>
          <Checkbox
            aria-describedby="member-votes-hint"
            checked={voting}
            onCheckedChange={(checked) => {
              setVoting(checked)
            }}
          />
          {intl.formatMessage(fm.votes)}
        </Label>
        <p id="member-votes-hint" className="text-xs text-muted-foreground">
          {intl.formatMessage(fm.votesHint)}
        </p>
      </div>
      {typeAttributes.length ? (
        <fieldset className="flex flex-col gap-1" aria-describedby="member-attributes-hint">
          <legend className="mb-1 text-sm font-medium">{intl.formatMessage(fm.attributes)}</legend>
          {typeAttributes.map((a) => (
            <Label key={a.key} className="py-1 font-normal">
              <Checkbox
                checked={attributes.includes(a.key)}
                onCheckedChange={(checked) => {
                  setAttributes(checked ? [...attributes, a.key] : attributes.filter((k) => k !== a.key))
                }}
              />
              {a.label}
            </Label>
          ))}
          <p id="member-attributes-hint" className="text-xs text-muted-foreground">
            {intl.formatMessage(fm.attributesHint)}
          </p>
          {errors.attributes ? <p className="text-xs font-medium text-destructive">{errors.attributes}</p> : null}
        </fieldset>
      ) : null}
      <PickerField
        label={intl.formatMessage(fm.alternate)}
        hint={intl.formatMessage(fm.alternateHint)}
        optional
        kind="user"
        value={alternate}
        onChange={setAlternate}
        error={errors.alternateUserId}
      />
      <div className="flex flex-wrap gap-4">
        {member ? null : (
          <Field label={intl.formatMessage(fm.from)} required error={errors.startsOn}>
            {(p) => <DatePicker {...p} value={startsOn} onChange={changeStart} />}
          </Field>
        )}
        <Field
          label={intl.formatMessage(fm.termEnds)}
          hint={
            months && !member
              ? intl.formatMessage(fmv.termFromType, { months })
              : intl.formatMessage(fm.termEndsOpenHint)
          }
          error={errors.termEndsOn}
        >
          {(p) => (
            <DatePicker
              {...p}
              value={termEndsOn}
              onChange={(next) => {
                setEndTyped(true)
                setTermEndsOn(next)
              }}
            />
          )}
        </Field>
      </div>
      <Field
        label={intl.formatMessage(fm.authority)}
        hint={intl.formatMessage(fm.authorityHint)}
        optionalLabel={intl.formatMessage(fm.optional)}
        error={errors.authority}
      >
        {(p) => (
          <Input
            {...p}
            maxLength={500}
            value={authority}
            onChange={(e) => {
              setAuthority(e.target.value)
            }}
          />
        )}
      </Field>
    </FormDialog>
  )
}
