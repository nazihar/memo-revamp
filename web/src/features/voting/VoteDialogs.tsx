import { useQueryClient } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-form'
import { Users } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingQuorumQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { cancelVote, closeVote, editVote, prepareVote, recordBallotOnBehalf } from '@/api/generated/sdk.gen'
import type { LiveQuorumResponse, VoteRequest, VoteResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { all, atMost, formMessages, formatFormError, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { Conditions } from '@/features/decisions/DecisionForm'
import { dm } from '@/features/decisions/messages'
import { MAX_CONDITION, voters, type OutcomeChoice } from '@/features/decisions/shared'
import { fieldCode, ifMatch, refreshVotes, stale, useKeyedWrite, voteRefusal, type Choice, type Names } from './data'
import { vm, vmv } from './messages'
import { personName, reasonWords } from './words'

const MAX_TEXT = 4_000
const MAX_REASON = 500

/** The outcomes a carried motion may decide (design §1.1; the server's `CARRIED`): an approval, with conditions, or noted. */
const CARRIES: OutcomeChoice['kind'][] = ['APPROVED', 'APPROVED_WITH_CONDITIONS', 'NOTED']

interface MotionValues {
  motionText: string
  carriedOutcome: OutcomeChoice['kind'] | ''
  conditions: string[]
  validUntil: string
  notCarried: 'REJECT' | 'NO_DECISION'
  secret: boolean
}

/**
 * B2's (and B5's) "Prepare a vote" and "Edit the motion": the motion as it will be minuted (prefilled from the item's
 * "resolution sought"), the conditions of an approval with conditions, how long it is valid, what it decides if carried
 * (the committee type's outcomes that a carried motion may decide) and if not (Declined, where the type records
 * rejections, or no decision), and the secret ballot; then who may vote now ([quorum], a meeting's item). The server
 * decides the rest: a secret ballot where the type does not allow it answers at its field.
 */
export function MotionDialog({
  meetingId,
  itemId,
  item,
  resolutionSought,
  outcomes,
  vote,
  quorum,
  circulation = false,
  onDone,
  onClose,
}: {
  meetingId: string
  itemId: string
  /** "item 5", for the title. */
  item: string
  resolutionSought: string | null
  outcomes: OutcomeChoice[]
  /** The prepared vote being edited, if any. */
  vote?: VoteResponse
  quorum?: LiveQuorumResponse | undefined
  circulation?: boolean
  onDone: (vote: VoteResponse) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  const carries = outcomes.filter((o) => CARRIES.includes(o.kind))
  const rejects = outcomes.some((o) => o.kind === 'REJECTED')
  const form = useAppForm<MotionValues>({
    defaultValues: {
      motionText: vote?.motionText ?? resolutionSought ?? '',
      carriedOutcome: vote?.carriedOutcome ?? (carries.length === 1 ? (carries[0]?.kind ?? '') : ''),
      conditions: vote?.conditions.length ? vote.conditions : [''],
      validUntil: vote?.validUntil ?? '',
      notCarried: vote?.notCarried ?? (circulation || !rejects ? 'NO_DECISION' : 'REJECT'),
      secret: vote?.secret ?? false,
    },
  })
  const values = useSelector(form.store, (s) => s.values)
  const chosen = outcomes.find((o) => o.kind === values.carriedOutcome)
  const withConditions = values.carriedOutcome === 'APPROVED_WITH_CONDITIONS'
  const approval = values.carriedOutcome === 'APPROVED' || withConditions
  const { eligible, recused, steppedOut } = voters(quorum)
  const notVoting = (quorum?.seats ?? []).filter((s) => s.notVoting && !s.recused).map((s) => s.holder.name)

  const send = async (v: MotionValues): Promise<Refusal | undefined> => {
    const body: VoteRequest = {
      motionText: v.motionText.trim() || null,
      carriedOutcome: v.carriedOutcome || 'NOTED',
      conditions: withConditions ? v.conditions.map((c) => c.trim()).filter(Boolean) : [],
      validUntil: approval && v.validUntil ? v.validUntil : null,
      notCarried: v.notCarried,
      secret: v.secret,
    }
    try {
      const result = await write([vote?.id ?? itemId, vote?.version, body], (key) =>
        vote
          ? editVote({
              path: { voteId: vote.id },
              headers: { 'Idempotency-Key': key, ...ifMatch(vote) },
              body,
              throwOnError: true,
            })
          : prepareVote({
              path: { meetingId, itemId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
      )
      await refreshVotes(queryClient, meetingId, result.data.id)
      toast.show(intl.formatMessage(vote ? vm.motionSaved : vm.prepared), 'success')
      onDone(result.data)
      return undefined
    } catch (problem) {
      const fields: Record<string, string> = {}
      const code = (field: string) => fieldCode(problem, field)
      if (code('motionText')) {
        fields.motionText =
          code('motionText') === 'LENGTH'
            ? (formatFormError(intl, { ...formMessages.atMost, values: { max: MAX_TEXT } }) ?? '')
            : intl.formatMessage(formMessages.required)
      }
      if (code('carriedOutcome')) fields.carriedOutcome = intl.formatMessage(formMessages.required)
      if (code('conditions')) fields.conditions = intl.formatMessage(formMessages.required)
      if (code('validUntil')) fields.validUntil = intl.formatMessage(vm.validUntilRange)
      if (code('notCarried')) fields.notCarried = intl.formatMessage(vm.notCarriedNotOffered)
      if (code('secret')) fields.secret = intl.formatMessage(vm.secretNotAllowed)
      if (Object.keys(fields).length) return { fields }
      if (stale(problem)) await refreshVotes(queryClient, meetingId, vote?.id)
      return voteRefusal(intl, problem)
    }
  }

  return (
    <FormDialog
      size="list"
      form={form}
      // A circulation's motion is saved, not opened: its votes open when it goes out (board B5).
      title={intl.formatMessage(vote || circulation ? vmv.editTitle : vmv.prepareTitle, { item })}
      {...(circulation ? {} : { description: intl.formatMessage(vm.prepareLead) })}
      submitLabel={intl.formatMessage(vote || circulation ? vm.saveMotion : vm.prepareSubmit)}
      onSubmit={send}
      onClose={onClose}
    >
      <form.AppField
        name="motionText"
        validators={{
          onChangeListenTo: ['carriedOutcome'],
          onDynamic: ({ value, fieldApi }) => {
            const outcome = outcomes.find((o) => o.kind === fieldApi.form.getFieldValue('carriedOutcome'))
            return all(outcome?.resolution === false ? () => undefined : required, atMost(MAX_TEXT))({ value })
          },
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(vm.motionLabel)}
            hint={intl.formatMessage(vm.motionHint)}
            required={chosen?.resolution ?? true}
            optional={chosen?.resolution === false}
            dir="auto"
            rows={3}
            controlClassName="field-sizing-content min-h-20"
          />
        )}
      </form.AppField>
      <form.AppField name="carriedOutcome" validators={{ onDynamic: required }}>
        {(field) => (
          <field.SelectField
            label={intl.formatMessage(vm.ifCarried)}
            hint={intl.formatMessage(vm.ifCarriedHint)}
            required
            options={carries.map((o) => ({ value: o.kind, label: o.label }))}
          />
        )}
      </form.AppField>
      {withConditions ? (
        <form.AppField
          name="conditions"
          validators={{
            onDynamic: ({ value }) =>
              value.some((c) => c.trim())
                ? value.map((c) => atMost(MAX_CONDITION)({ value: c })).find(Boolean)
                : required({ value: '' }),
          }}
        >
          {() => <Conditions />}
        </form.AppField>
      ) : null}
      {approval ? (
        <form.AppField name="validUntil">
          {(field) => <field.DateField label={intl.formatMessage(dm.validUntil)} optional className="max-w-xs" />}
        </form.AppField>
      ) : null}
      <form.AppField name="notCarried">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(vm.ifNotCarried)}
            options={[
              ...(rejects ? [{ value: 'REJECT' as const, label: intl.formatMessage(vm.notCarriedReject) }] : []),
              {
                value: 'NO_DECISION' as const,
                label: intl.formatMessage(circulation ? vm.notCarriedNothingCirculation : vm.notCarriedNothing),
              },
            ]}
          />
        )}
      </form.AppField>
      <form.AppField name="secret">
        {(field) => (
          <field.CheckboxField label={intl.formatMessage(vm.secretBallot)} hint={intl.formatMessage(vm.secretHint)} />
        )}
      </form.AppField>
      {quorum?.seats ? (
        <div className="flex gap-2.5 rounded-lg border bg-sidebar px-3 py-2.5 text-sm" role="note">
          <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-2" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold">
              {eligible.length
                ? intl.formatMessage(vmv.mayVoteNames, {
                    count: eligible.length,
                    names: intl.formatList(eligible.map((p) => p.name)),
                  })
                : intl.formatMessage(vmv.mayVoteCount, { count: 0 })}
            </p>
            {recused.length || notVoting.length || steppedOut.length ? (
              <p className="text-text-2">
                {intl.formatMessage(vmv.notVoting, {
                  names: intl.formatList([
                    ...recused.map((p) =>
                      intl.formatMessage(vmv.notVotingPerson, { name: p.name, why: reasonWords(intl, 'RECUSED') }),
                    ),
                    ...notVoting.map((name) =>
                      intl.formatMessage(vmv.notVotingPerson, { name, why: reasonWords(intl, 'NOT_VOTING') }),
                    ),
                    ...steppedOut.map((p) =>
                      intl.formatMessage(vmv.notVotingPerson, { name: p.name, why: reasonWords(intl, 'STEPPED_OUT') }),
                    ),
                  ]),
                })}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">{intl.formatMessage(vm.recountNote)}</p>
          </div>
        </div>
      ) : null}
    </FormDialog>
  )
}

/**
 * "Close the vote on item 5?": who has not voted, the item's quorum and, when it is lost and the committee allows it,
 * the reason for deciding without one; on a secret ballot, that the seals are opened and destroyed now.
 */
export function CloseDialog({
  vote,
  item,
  waiting,
  quorum,
  quorumOverride,
  onDone,
  onClose,
}: {
  vote: VoteResponse
  item: string
  /** The names of those who may vote and have not. */
  waiting: string[]
  quorum: LiveQuorumResponse | undefined
  quorumOverride: 'NEVER' | 'WITH_REASON' | undefined
  onDone: (vote: VoteResponse) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  // The server's answer counts over a quorum read a moment ago (or not read yet): NOT_QUORATE shows the reason field.
  const [needsReason, setNeedsReason] = useState(false)
  const lost = needsReason || (quorum != null && !quorum.quorate)
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(vmv.closeTitle, { item })}
      description={
        waiting.length
          ? intl.formatMessage(vmv.closeLead, { count: waiting.length, names: intl.formatList(waiting) })
          : intl.formatMessage(vm.closeAll)
      }
      submitLabel={intl.formatMessage(vm.closeVote)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        const reason = value.reason.trim()
        const body = lost && reason ? { overrideReason: reason } : {}
        try {
          const result = await write([vote.id, vote.version, body], (key) =>
            closeVote({
              path: { voteId: vote.id },
              headers: { 'Idempotency-Key': key, ...ifMatch(vote) },
              body,
              throwOnError: true,
            }),
          )
          await refreshVotes(queryClient, vote.meetingId, vote.id)
          toast.show(
            intl.formatMessage(result.data.state === 'AWAITING_CASTING_VOTE' ? vm.closedTied : vm.closed),
            'success',
          )
          onDone(result.data)
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'overrideReason'))
            return { fields: { reason: intl.formatMessage(vm.closeReasonRequired) } }
          if (isProblem(problem) && problem.reason === 'NOT_QUORATE') {
            setNeedsReason(true)
            await queryClient.invalidateQueries({
              queryKey: getMeetingQuorumQueryKey({ path: { meetingId: vote.meetingId } }),
            })
            if (quorumOverride === 'NEVER') return intl.formatMessage(vm.closeOverrideNever)
            return { fields: { reason: intl.formatMessage(vm.closeReasonRequired) } }
          }
          if (stale(problem)) await refreshVotes(queryClient, vote.meetingId, vote.id)
          return voteRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      {quorum ? (
        <p className="text-sm font-medium">
          {quorum.quorate
            ? intl.formatMessage(vmv.quorumLine, {
                item,
                present: quorum.present,
                needed: quorum.needed,
                quorate: 'yes',
              })
            : intl.formatMessage(vmv.quorumLine, {
                item,
                present: quorum.present,
                needed: quorum.needed,
                quorate: 'no',
              })}
        </p>
      ) : null}
      {lost ? (
        quorumOverride === 'NEVER' ? (
          <p className="text-sm text-text-2">{intl.formatMessage(vm.closeOverrideNever)}</p>
        ) : (
          <>
            <p className="text-sm text-text-2">{intl.formatMessage(vm.closeOverrideLead)}</p>
            <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
              {(field) => (
                <field.TextareaField
                  label={intl.formatMessage(vm.reason)}
                  hint={intl.formatMessage(vm.closeReasonHint)}
                  required
                  rows={3}
                  dir="auto"
                  controlClassName="field-sizing-content min-h-16"
                />
              )}
            </form.AppField>
          </>
        )
      ) : null}
      {vote.secret ? <p className="text-sm text-text-2">{intl.formatMessage(vm.closeSecret)}</p> : null}
    </FormDialog>
  )
}

type How = 'SHOW_OF_HANDS' | 'PAPER' | 'PHONE' | 'EMAIL'
const HOWS: How[] = ['SHOW_OF_HANDS', 'PAPER', 'PHONE', 'EMAIL']
const CHOICES: Choice[] = ['FOR', 'AGAINST', 'ABSTAIN']

/**
 * "Record a vote for someone" (open ballots, where the type allows it): the member (those who may vote now and have not,
 * never oneself), their vote, how they gave it and a note; then the recorder's own step-up, always.
 */
export function OnBehalfDialog({
  vote,
  item,
  names,
  me,
  onDone,
  onClose,
}: {
  vote: VoteResponse
  item: string
  names: Names
  me: string | undefined
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  const withStepUp = useWithStepUp()
  const waiting = (vote.progress?.voters ?? []).filter((v) => !v.voted && v.userId !== me)
  const form = useAppForm<{ userId: string; choice: Choice | ''; how: How | ''; note: string }>({
    defaultValues: { userId: waiting.length === 1 ? (waiting[0]?.userId ?? '') : '', choice: '', how: '', note: '' },
  })
  return (
    <FormDialog
      size="list"
      form={form}
      title={intl.formatMessage(vmv.onBehalfTitle, { item })}
      description={intl.formatMessage(vm.onBehalfLead)}
      submitLabel={intl.formatMessage(vm.onBehalfSubmit)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        if (!value.choice || !value.how) return undefined
        const note = value.note.trim()
        const body = { userId: value.userId, choice: value.choice, how: value.how, ...(note ? { note } : {}) }
        try {
          await write([vote.id, body], (key) =>
            withStepUp(() =>
              recordBallotOnBehalf({
                path: { voteId: vote.id },
                headers: { 'Idempotency-Key': key },
                body,
                throwOnError: true,
              }),
            ),
          )
          await refreshVotes(queryClient, vote.meetingId, vote.id)
          toast.show(intl.formatMessage(vmv.onBehalfDone, { name: names(value.userId) ?? '' }), 'success')
          onDone()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'note'))
            return {
              fields: { note: formatFormError(intl, { ...formMessages.atMost, values: { max: MAX_REASON } }) ?? '' },
            }
          if (fieldCode(problem, 'userId')) return { fields: { userId: intl.formatMessage(vm.refusedNotEligible) } }
          if (stale(problem)) await refreshVotes(queryClient, vote.meetingId, vote.id)
          return voteRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="userId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.SelectField
            label={intl.formatMessage(vm.onBehalfMember)}
            hint={intl.formatMessage(waiting.length ? vm.onBehalfMemberHint : vm.onBehalfNobody)}
            required
            options={waiting.map((v) => ({ value: v.userId, label: personName(intl, names, v.userId, v.forUserId) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="choice" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(vm.onBehalfChoice)}
            required
            inline
            options={CHOICES.map((c) => ({ value: c, label: intl.formatMessage(vm[c]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="how" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(vm.onBehalfHow)}
            required
            options={HOWS.map((h) => ({ value: h, label: intl.formatMessage(vm[`how${h}`]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="note" validators={{ onDynamic: atMost(MAX_REASON) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(vm.note)}
            hint={intl.formatMessage(vm.onBehalfNoteHint)}
            optional
            rows={2}
            dir="auto"
            controlClassName="field-sizing-content min-h-16"
          />
        )}
      </form.AppField>
      <p className="text-sm text-text-2">{intl.formatMessage(vm.onBehalfStepUp)}</p>
    </FormDialog>
  )
}

/** "Cancel the vote on item 5?": a reason, required; the votes cast count for nothing. */
export function CancelDialog({
  vote,
  item,
  onDone,
  onClose,
}: {
  vote: VoteResponse
  item: string
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      destructive
      form={form}
      title={intl.formatMessage(vmv.cancelTitle, { item })}
      description={intl.formatMessage(vm.cancelLead)}
      submitLabel={intl.formatMessage(vm.cancelVote)}
      cancelLabel={intl.formatMessage(vm.keepVote)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        const body = { reason: value.reason.trim() }
        try {
          await write([vote.id, vote.version, body], (key) =>
            cancelVote({
              path: { voteId: vote.id },
              headers: { 'Idempotency-Key': key, ...ifMatch(vote) },
              body,
              throwOnError: true,
            }),
          )
          await refreshVotes(queryClient, vote.meetingId, vote.id)
          toast.show(intl.formatMessage(vm.cancelled), 'success')
          onDone()
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'reason')) return { fields: { reason: intl.formatMessage(vm.giveReason) } }
          if (stale(problem)) await refreshVotes(queryClient, vote.meetingId, vote.id)
          return voteRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(vm.reason)}
            hint={intl.formatMessage(vm.cancelReasonHint)}
            required
            rows={2}
            dir="auto"
            controlClassName="field-sizing-content min-h-16"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
