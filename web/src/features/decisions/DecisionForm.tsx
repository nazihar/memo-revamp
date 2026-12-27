import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-form'
import { ChevronDown, Lock, Plus, X } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listForumMeetingsOptions, listReferTargetsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { recordItemDecision } from '@/api/generated/sdk.gen'
import type {
  DecisionRequest,
  DecisionResponse,
  LiveQuorumResponse,
  ToBeRatifiedResponse,
} from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { hasEntries, useCloseQuestion } from '@/components/ui/close-question'
import { Dialog } from '@/components/ui/dialog'
import { FieldError } from '@/components/ui/field'
import {
  all,
  atMost,
  formatFormError,
  FormRefusal,
  required,
  useAppForm,
  useFieldContext,
  useFormSubmit,
  type AppForm,
  type FormError,
  type Refusal,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioField } from '@/components/ui/radio-field'
import { useToast } from '@/components/ui/toast-context'
import { localTime } from '@/features/meetings/attendance/words'
import { NotQuorateNotice, QuorumOverrideDialog } from '@/features/meetings/attendance/QuorumOverrideDialog'
import { instantOf, joinLocal } from '@/features/meetings/time'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { cn } from '@/lib/utils'
import { dm, dmt, dmv } from './messages'
import {
  decisionRefusal,
  fieldProblems,
  itemShort,
  MAX_CONDITION,
  MAX_DISSENT_REASON,
  MAX_REASON,
  MAX_TEXT,
  refreshDecisions,
  shortfall,
  voters,
  type OutcomeChoice,
  type OutcomeKind,
  type PanelItem,
  type Person,
} from './shared'

/** The kit's "(optional)" for the two sections that open with a button (they are not fields, so no `optional` prop). */
const kit = defineMessages({ optional: { id: 'form.optional', defaultMessage: '(optional)' } })

export const MAX_CONDITIONS = 20

/** A person's part in the decision: they agreed (named nowhere), dissented or abstained. */
type PersonKind = 'AGREED' | 'DISSENT' | 'ABSTAIN'
const AGREED: PersonKind = 'AGREED'
const DEFER_MODES = ['next', 'date', 'meeting'] as const
type DeferMode = (typeof DEFER_MODES)[number]

interface Votes {
  for: string
  against: string
  abstain: string
}

interface Values {
  outcome: OutcomeKind | ''
  text: string
  conditions: string[]
  validUntil: string
  deferMode: DeferMode
  deferDate: string
  deferMeetingId: string
  referToForumId: string
  referReason: string
  votes: Votes
  /** The people named (or once named), by id; a person who is not here agreed. */
  people: Record<string, { kind: PersonKind; reason: string }>
  ratifiesDecisionId: string
  time: string
  reason: string
  recheck: boolean
}

const count = (text: string): number | null => {
  const t = text.trim()
  if (!t) return null
  const n = Number(t)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** A count typed that is not a whole number of 0 or more. */
const notCount = (text: string): boolean => text.trim() !== '' && count(text) == null

/** The form filled from [decision] (a correction), or empty with the item's resolution sought (a first record). */
function valuesOf(
  item: PanelItem,
  decision: DecisionResponse | undefined,
  timeZone: string,
  startedAt?: string,
): Values {
  const people: Values['people'] = {}
  for (const d of decision?.dissent ?? []) people[d.person.id] = { kind: 'DISSENT', reason: d.reason ?? '' }
  for (const a of decision?.abstentions ?? []) people[a.id] = { kind: 'ABSTAIN', reason: '' }
  const vote = decision?.vote
  const deferTo = decision?.deferTo
  return {
    outcome: decision?.outcome ?? '',
    text: decision ? (decision.text ?? '') : (item.resolutionSought ?? ''),
    conditions: decision?.conditions.length ? [...decision.conditions] : [''],
    validUntil: decision?.validUntil ?? '',
    deferMode: deferTo?.date ? 'date' : deferTo?.meetingId ? 'meeting' : 'next',
    deferDate: deferTo?.date ?? '',
    deferMeetingId: deferTo?.meetingId ?? '',
    referToForumId: decision?.referToForumId ?? '',
    referReason: decision?.referReason ?? '',
    votes: {
      for: vote?.votesFor != null ? String(vote.votesFor) : '',
      against: vote?.votesAgainst != null ? String(vote.votesAgainst) : '',
      abstain: vote?.votesAbstain != null ? String(vote.votesAbstain) : '',
    },
    people,
    ratifiesDecisionId: decision?.ratifiesDecisionId ?? '',
    time: decision ? localTime(decision.decidedAt, timeZone) : startedAt ? localTime(startedAt, timeZone) : '',
    reason: '',
    recheck: false,
  }
}

/**
 * The decision form of one item (flow AA1, AA2, AA4): the committee type's outcomes as large choices, the resolution as
 * it will be minuted, conditions and validity, where a deferred or referred item goes, an optional vote ("5 voting members
 * present and able to vote"), dissent and abstentions chosen from the people present who may vote (a person who declared
 * an interest is not offered), who took no part, what this decision ratifies, the time the item was taken once the
 * meeting is held, and for a correction its reason. Not quorate ([quorum]): the button gives way to "Record without a
 * quorum" (E05's dialog), which checks the form first. After the memo has moved on the outcome stays as it is
 * ([decision] RELEASED).
 *
 * The kit's form (owner feedback 2026-12-19): checked on submit, then on every change; "Required." and the kit's other
 * words under each field (the conditions, the vote and the people are groups with their error under them); focus on
 * the first error; a refusal under its field or in the "Not done" alert above the buttons.
 *
 * A first record sits in the item's panel; a correction ([sheet]) is a side sheet on desktop and a tall bottom sheet on
 * phones (redesign E09 decision 5), with every field as above, its buttons in the sheet's footer and [lead] (the item's
 * quorum) above the fields. Referred lists the committee's refer targets (E09-a): every active committee the
 * secretary is cleared for, not only the ones they sit on.
 */
export function DecisionForm({
  meeting,
  item,
  decision,
  outcomes,
  quorum,
  quorumOverride,
  toBeRatified,
  startedAt,
  minutesInReview,
  onDone,
  onCancel,
  sheet = false,
  lead,
}: {
  meeting: CommitteeMeeting
  item: PanelItem
  decision?: DecisionResponse
  outcomes: OutcomeChoice[]
  quorum: LiveQuorumResponse | undefined
  quorumOverride: 'NEVER' | 'WITH_REASON' | undefined
  toBeRatified: ToBeRatifiedResponse[]
  /** When the item was started ("Now: item n"), for the time once the meeting is held. */
  startedAt?: string
  minutesInReview: boolean
  onDone: (decision: DecisionResponse) => void
  onCancel?: () => void
  /** The form in a side sheet titled "Correct the decision on {item}" (a correction; [onCancel] closes it). */
  sheet?: boolean
  /** Shown above the fields in the sheet: the item's quorum and what changed since. */
  lead?: ReactNode
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const formId = useId()
  const correcting = decision != null
  const held = meeting.status !== 'IN_PROGRESS'
  const form = useAppForm<Values>({ defaultValues: valuesOf(item, decision, meeting.timeZone, startedAt) })
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const values = useSelector(form.store, (s) => s.values)
  const entered = useSelector(form.store, (s) => s.isDirty && !s.isDefaultValue)
  // A decision written by an electronic vote (E05 T4) keeps its mode and counts: the server refuses a correction that changes them.
  const electronic = decision?.vote?.mode === 'ELECTRONIC'
  const [voteOpen, setVoteOpen] = useState(decision?.vote?.mode === 'VOTE' || electronic)
  const [peopleOpen, setPeopleOpen] = useState(Object.keys(values.people).length > 0)
  const [notQuorate, setNotQuorate] = useState<{ present: number; needed: number }>()
  const [overriding, setOverriding] = useState(false)
  const [returnToDraft, setReturnToDraft] = useState(minutesInReview)
  const sent = useRef<{ key: string; request: string } | null>(null)
  // The override dialog's own refusals: the form's submit hands them back to it.
  const overrideRefused = useRef<unknown>(undefined)

  const chosen = outcomes.find((o) => o.kind === values.outcome)
  const released = decision?.state === 'RELEASED'
  const { eligible, recused, steppedOut } = voters(quorum)
  const seats = quorum?.seats != null
  const approval = values.outcome === 'APPROVED' || values.outcome === 'APPROVED_WITH_CONDITIONS'
  const ratifiable = (values.outcome === 'APPROVED' || values.outcome === 'NOTED') && toBeRatified.length > 0
  const others = toBeRatified.filter((r) => r.decisionId !== decision?.id)
  // A first record (or one whose time changes) takes the quorum now; a correction keeps the earlier snapshot.
  const timeChanged = correcting && values.time !== localTime(decision.decidedAt, meeting.timeZone)
  const gated = (!correcting || timeChanged || values.recheck) && quorum != null && !quorum.quorate
  const shortBy = notQuorate ?? (gated ? { present: quorum.present, needed: quorum.needed } : undefined)
  // The text is required unless the outcome chosen is not a resolution ("What was decided").
  const textRequired = chosen?.resolution ?? true

  const later = useQuery({
    ...listForumMeetingsOptions({ path: { forumId: meeting.forumId }, query: { status: ['DRAFT', 'SCHEDULED'] } }),
    enabled: values.outcome === 'DEFERRED',
  })
  const laterMeetings = (later.data?.items ?? []).filter((m) => m.startsAt > meeting.startsAt && m.id !== meeting.id)
  // The server lists only active committees other than this one, that the caller is cleared for (E09-a).
  const forums = useQuery({
    ...listReferTargetsOptions({ path: { forumId: meeting.forumId } }),
    enabled: values.outcome === 'REFERRED',
    retry: false,
  })
  const otherForums = (forums.data ?? []).filter((f) => f.id !== meeting.forumId)

  // A correction keeps the people named before even when they are no longer in the item's quorum (the server decides).
  const kept: Person[] = [...(decision?.dissent ?? []).map((d) => d.person), ...(decision?.abstentions ?? [])].filter(
    (p, i, list) => !eligible.some((e) => e.id === p.id) && list.findIndex((q) => q.id === p.id) === i,
  )
  const offered = [...eligible, ...kept]

  /** The vote's problem: a count that is not a whole number, or more votes than people who may vote. */
  const voteProblem = (votes: Votes): FormError | undefined => {
    const typed = [votes.for, votes.against, votes.abstain]
    if (typed.some(notCount)) return dm.wholeNumber
    const total = typed.reduce((a, v) => a + (count(v) ?? 0), 0)
    if (seats && total > eligible.length) return intl.formatMessage(dmv.tooManyVotes, { count: eligible.length })
    return undefined
  }

  const request = (v: Values, dissentList: Person[], abstainList: Person[], override?: string): DecisionRequest => {
    const outcome: OutcomeKind = released ? decision.outcome : v.outcome || 'NOTED'
    const voting = electronic || (voteOpen && [v.votes.for, v.votes.against, v.votes.abstain].some((x) => x.trim()))
    const time =
      held && v.time && (!correcting || timeChanged) ? joinLocal(meeting.localStartsAt.slice(0, 10), v.time) : undefined
    const decidedAt = time ? instantOf(time, meeting.timeZone) : undefined
    return {
      outcome,
      text: v.text.trim() || null,
      conditions: outcome === 'APPROVED_WITH_CONDITIONS' ? v.conditions.map((c) => c.trim()).filter(Boolean) : [],
      validUntil:
        (outcome === 'APPROVED' || outcome === 'APPROVED_WITH_CONDITIONS') && v.validUntil ? v.validUntil : null,
      deferTo:
        outcome === 'DEFERRED'
          ? v.deferMode === 'date'
            ? { date: v.deferDate }
            : v.deferMode === 'meeting'
              ? { meetingId: v.deferMeetingId }
              : { next: true }
          : null,
      referToForumId: outcome === 'REFERRED' ? v.referToForumId : null,
      referReason: outcome === 'REFERRED' ? v.referReason.trim() : null,
      voteMode: electronic ? 'ELECTRONIC' : voting ? 'VOTE' : 'CONSENSUS',
      votesFor: voting ? (count(v.votes.for) ?? 0) : null,
      votesAgainst: voting ? (count(v.votes.against) ?? 0) : null,
      votesAbstain: voting ? (count(v.votes.abstain) ?? 0) : null,
      dissent: dissentList.map((p) => {
        const reason = v.people[p.id]?.reason.trim()
        return reason ? { userId: p.id, reason } : { userId: p.id }
      }),
      abstentions: abstainList.map((p) => p.id),
      ratifiesDecisionId: ratifiable && v.ratifiesDecisionId ? v.ratifiesDecisionId : null,
      ...(decidedAt ? { decidedAt } : {}),
      ...(correcting ? { reason: v.reason.trim() } : {}),
      ...(v.recheck ? { recheckQuorum: true } : {}),
      ...(returnToDraft ? { returnMinutesToDraft: true } : {}),
      ...(override ? { override: { reason: override } } : {}),
    }
  }

  /** The server's 422s at the form's fields (a person's at the person); a problem the form has no field for, in the alert. */
  const fieldRefusal = (problem: unknown, v: Values, dissentList: Person[], abstainList: Person[]): Refusal => {
    const fields: Record<string, string> = {}
    for (const [path, message] of Object.entries(fieldProblems(intl, problem, eligible.length))) {
      const dissent = /^dissent\/(\d+)\/(userId|reason)$/.exec(path)
      const abstain = /^abstentions\/(\d+)$/.exec(path)
      const person = dissent ? dissentList[Number(dissent[1])] : abstain ? abstainList[Number(abstain[1])] : undefined
      let name: string
      if (person) {
        name = dissent?.[2] === 'reason' ? `people.${person.id}.reason` : `people.${person.id}`
        setPeopleOpen(true)
      } else if (path === 'dissent' || path === 'abstentions') {
        name = 'people'
        setPeopleOpen(true)
      } else if (path.startsWith('votes')) {
        name = 'votes'
        setVoteOpen(true)
      } else if (path.startsWith('conditions')) {
        name = 'conditions'
      } else if (path.startsWith('deferTo')) {
        name = v.deferMode === 'date' ? 'deferDate' : v.deferMode === 'meeting' ? 'deferMeetingId' : 'deferMode'
      } else if (path === 'decidedAt') {
        name = 'time'
      } else {
        name = path.split('/')[0] ?? path
      }
      fields[name] ??= message
    }
    return { fields }
  }

  /** Records the decision (with [override], the reason for recording it without a quorum). */
  const record =
    (override?: string) =>
    async (v: Values): Promise<Refusal | undefined> => {
      const dissentList = offered.filter((p) => v.people[p.id]?.kind === 'DISSENT')
      const abstainList = offered.filter((p) => v.people[p.id]?.kind === 'ABSTAIN')
      const body = request(v, dissentList, abstainList, override)
      const text = JSON.stringify(body)
      if (sent.current?.request !== text) sent.current = { key: newIdempotencyKey(), request: text }
      try {
        const result = await recordItemDecision({
          path: { meetingId: meeting.id, itemId: item.id },
          body,
          headers: {
            'Idempotency-Key': sent.current.key,
            ...(decision ? { 'If-Match': `"${String(decision.version)}"` } : {}),
          },
          throwOnError: true,
        })
        sent.current = null
        setNotQuorate(undefined)
        await refreshDecisions(queryClient, meeting.id)
        // Focus moves to the decision first, and only then does the toast say it is recorded: someone who acts on the
        // toast at once (opening the meeting's menu, for example) no longer loses that menu to the focus moving under it.
        onDone(result.data)
        toast.show(intl.formatMessage(correcting ? dm.corrected : dm.recorded), 'success')
        return undefined
      } catch (problem) {
        if (override && overrideProblem(problem)) {
          overrideRefused.current = problem
          return undefined
        }
        if (!isProblem(problem)) return intl.formatMessage(dm.failed)
        if (problem.status === 422) return fieldRefusal(problem, v, dissentList, abstainList)
        if (problem.reason === 'MINUTES_IN_REVIEW') {
          setReturnToDraft(true)
          return intl.formatMessage(dm.minutesInReview)
        }
        if (problem.reason === 'NOT_QUORATE') {
          // The notice under the fields says it, and the button becomes "Record without a quorum".
          setNotQuorate(shortfall(problem))
          return undefined
        }
        if (problem.status === 412 || problem.status === 409) await refreshDecisions(queryClient, meeting.id)
        return decisionRefusal(intl, problem)
      }
    }

  const overrideProblem = (problem: unknown) =>
    isProblem(problem) &&
    (['OVERRIDE_NOT_ALLOWED', 'NOT_QUORATE', 'RECUSED'].includes(problem.reason ?? '') ||
      (problem.status === 422 && (problem.errors ?? []).some((e) => e.field.startsWith('override'))))

  const name = itemShort(intl, item)

  // A decision a vote wrote (board B6): its outcome, counts, people and time are the vote's; the form says so.
  const lockedOutcome = released || electronic
  const fields = (
    <>
      {electronic ? (
        <p className="rounded-md bg-muted/50 p-3 text-sm">{intl.formatMessage(dm.fromVoteCorrect)}</p>
      ) : null}
      <form.AppField name="outcome" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(dm.decision)}
            labelClassName="text-base font-semibold"
            required
            look="boxed"
            disabled={lockedOutcome}
            options={outcomes.map((o) => ({ value: o.kind, label: o.label }))}
            listClassName="grid gap-2 sm:grid-cols-2"
            itemClassName={cn(
              'items-center py-2.5 text-sm has-[[data-checked]]:bg-primary/5 has-[[data-checked]]:font-semibold',
              lockedOutcome && 'cursor-not-allowed opacity-70',
            )}
            radioClassName="mt-0"
            describedBy={released ? `${formId}-released` : undefined}
            after={
              released ? (
                <p id={`${formId}-released`} className="rounded-md bg-muted/50 p-3 text-sm">
                  {intl.formatMessage(dm.RELEASED)} {intl.formatMessage(dm.releasedOutcome)}
                </p>
              ) : null
            }
          />
        )}
      </form.AppField>

      <form.AppField
        name="text"
        validators={{
          onChangeListenTo: ['outcome'],
          onDynamic: ({ value, fieldApi }) => {
            const outcome = outcomes.find((o) => o.kind === fieldApi.form.getFieldValue('outcome'))
            return all(outcome?.resolution === false ? () => undefined : required, atMost(MAX_TEXT))({ value })
          },
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(chosen?.resolution === false ? dm.decisionText : dm.resolutionText)}
            required={textRequired}
            optional={!textRequired}
            dir="auto"
            rows={4}
            controlClassName="field-sizing-content min-h-24 touch:text-base"
          />
        )}
      </form.AppField>

      {values.outcome === 'APPROVED_WITH_CONDITIONS' ? (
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

      {values.outcome === 'DEFERRED' ? (
        <div className="flex flex-col gap-3">
          <form.AppField name="deferMode">
            {(field) => (
              <field.RadioField
                label={intl.formatMessage(dm.deferTo)}
                options={DEFER_MODES.map((mode) => ({
                  value: mode,
                  label: intl.formatMessage(
                    mode === 'next' ? dm.deferNext : mode === 'date' ? dm.deferDate : dm.deferMeeting,
                  ),
                }))}
              />
            )}
          </form.AppField>
          {values.deferMode === 'date' ? (
            <form.AppField name="deferDate" validators={{ onDynamic: required }}>
              {(field) => (
                <field.DateField label={intl.formatMessage(dm.deferDateLabel)} required className="max-w-xs" />
              )}
            </form.AppField>
          ) : null}
          {values.deferMode === 'meeting' ? (
            <form.AppField name="deferMeetingId" validators={{ onDynamic: required }}>
              {(field) => (
                <field.ComboboxField
                  label={intl.formatMessage(dm.deferMeetingLabel)}
                  required
                  hint={!later.isPending && !laterMeetings.length ? intl.formatMessage(dm.noLaterMeetings) : undefined}
                  placeholder={intl.formatMessage(dm.chooseCommittee)}
                  options={laterMeetings.map((m) => ({
                    value: m.id,
                    label: [m.label, intl.formatDate(m.startsAt, { dateStyle: 'long', timeZone: m.timeZone })]
                      .filter(Boolean)
                      .join(' · '),
                  }))}
                  searchLabel={intl.formatMessage(dm.searchMeetings)}
                  emptyText={intl.formatMessage(dm.noMeetingsFound)}
                />
              )}
            </form.AppField>
          ) : null}
        </div>
      ) : null}

      {values.outcome === 'REFERRED' ? (
        <div className="flex flex-col gap-3">
          <form.AppField name="referToForumId" validators={{ onDynamic: required }}>
            {(field) => (
              <field.ComboboxField
                label={intl.formatMessage(dmt.referTo, terms)}
                required
                hint={
                  !forums.isPending && !otherForums.length ? intl.formatMessage(dmt.noCommittees, terms) : undefined
                }
                placeholder={intl.formatMessage(dm.chooseCommittee)}
                options={otherForums.map((f) => ({ value: f.id, label: f.name }))}
                searchLabel={intl.formatMessage(dmt.searchCommittees, terms)}
                emptyText={intl.formatMessage(dmt.noCommitteesFound, terms)}
              />
            )}
          </form.AppField>
          <form.AppField name="referReason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(dm.referReason)}
                required
                dir="auto"
                rows={2}
                controlClassName="field-sizing-content min-h-16 touch:text-base"
              />
            )}
          </form.AppField>
        </div>
      ) : null}

      {ratifiable && others.length ? (
        <form.AppField name="ratifiesDecisionId">
          {(field) => (
            <field.ComboboxField
              label={intl.formatMessage(dm.ratifies)}
              hint={intl.formatMessage(dm.ratifiesHint)}
              options={[
                { value: '', label: intl.formatMessage(dm.ratifiesNone) },
                ...others.map((r) => ({
                  value: r.decisionId,
                  label: intl.formatMessage(dmv.ratifiesItem, {
                    meeting: r.meetingLabel ?? '',
                    item: r.itemNumber ?? '',
                    outcome: r.outcomeLabel,
                  }),
                })),
              ]}
              searchLabel={intl.formatMessage(dm.searchDecisions)}
              emptyText={intl.formatMessage(dm.noDecisionsFound)}
            />
          )}
        </form.AppField>
      ) : null}

      {held && !electronic ? (
        <form.AppField name="time">
          {(field) => (
            <field.TimeField
              label={intl.formatMessage(dm.whenTaken)}
              hint={intl.formatMessage(dm.whenTakenHint)}
              optional
              className="max-w-xs"
            />
          )}
        </form.AppField>
      ) : null}

      {electronic && decision.vote ? (
        <>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{intl.formatMessage(dm.recordVote)}</span>
            <span className="flex min-h-9 items-center gap-2 rounded-lg border bg-muted/50 px-2.5 text-sm text-text-2">
              <Lock aria-hidden="true" className="size-3.5 shrink-0" />
              {intl.formatMessage(dmv.vote, {
                for: decision.vote.votesFor ?? 0,
                against: decision.vote.votesAgainst ?? 0,
                abstain: decision.vote.votesAbstain ?? 0,
              })}
            </span>
          </div>
          {(decision.dissent ?? []).map((x) => (
            <form.AppField
              key={x.person.id}
              name={`people.${x.person.id}.reason`}
              validators={{ onDynamic: atMost(MAX_DISSENT_REASON) }}
            >
              {(field) => (
                <field.TextField
                  label={`${intl.formatMessage(dm.dissentReason)} — ${x.person.name}`}
                  optional
                  dir="auto"
                  controlClassName="touch:text-base"
                />
              )}
            </form.AppField>
          ))}
        </>
      ) : (
        <>
          <Disclosure
            label={`${intl.formatMessage(dm.recordVote)} ${intl.formatMessage(kit.optional)}`}
            open={voteOpen}
            onToggle={() => {
              setVoteOpen(!voteOpen)
            }}
          >
            <form.AppField name="votes" validators={{ onDynamic: ({ value }) => voteProblem(value) }}>
              {() => <VotesField eligible={eligible.length} seats={seats} approval={approval} />}
            </form.AppField>
          </Disclosure>

          <Disclosure
            label={`${intl.formatMessage(dm.people)} ${intl.formatMessage(kit.optional)}`}
            open={peopleOpen}
            onToggle={() => {
              setPeopleOpen(!peopleOpen)
            }}
          >
            <form.AppField name="people">{() => <People form={form} people={offered} />}</form.AppField>
          </Disclosure>
        </>
      )}

      <TookNoPart decision={decision} recused={recused} steppedOut={steppedOut} />

      {correcting ? (
        <>
          <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(dm.correctReason)}
                required
                dir="auto"
                rows={2}
                controlClassName="field-sizing-content min-h-16 touch:text-base"
              />
            )}
          </form.AppField>
          {decision.drifted ? (
            <form.AppField name="recheck">
              {(field) => <field.CheckboxField label={intl.formatMessage(dm.recheck)} />}
            </form.AppField>
          ) : null}
        </>
      ) : null}

      {returnToDraft && correcting ? (
        <p className="rounded-md border border-status-warn-fg/40 bg-status-warn-bg p-3 text-sm">
          {intl.formatMessage(dm.minutesInReview)}
        </p>
      ) : null}

      {shortBy ? <NotQuorateNotice quorum={shortBy} /> : null}
      <FormRefusal sentences={notDone} />
    </>
  )
  const buttons = (
    <>
      {onCancel ? (
        <Button type="button" variant="outline" onClick={onCancel}>
          {intl.formatMessage(dm.cancel)}
        </Button>
      ) : null}
      {shortBy ? (
        quorumOverride !== 'NEVER' ? (
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              // The form is checked first; the dialog asks only for the reason.
              void submit(() => {
                setOverriding(true)
                return Promise.resolve(undefined)
              })
            }}
          >
            {intl.formatMessage(dm.recordWithoutQuorum)}
          </Button>
        ) : null
      ) : (
        <Button type="submit" disabled={busy}>
          {intl.formatMessage(correcting ? dm.correctSubmit : dm.record)}
        </Button>
      )}
    </>
  )
  const onSubmit = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    void submit(record())
  }
  const { close, question } = useCloseQuestion(
    () => !busy && hasEntries(form),
    () => onCancel?.(),
  )
  const overrideDialog =
    overriding && shortBy ? (
      <QuorumOverrideDialog
        quorum={shortBy}
        allowed={quorumOverride !== 'NEVER'}
        onRecord={async (reason) => {
          overrideRefused.current = undefined
          await submit(record(reason))
          // The dialog words its own refusals (an API problem, as it was thrown).
          if (overrideRefused.current !== undefined) throw overrideRefused.current as Error
        }}
        onClose={() => {
          setOverriding(false)
        }}
      />
    ) : null

  if (sheet) {
    return (
      <>
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
          side="end"
          title={intl.formatMessage(dmv.correctTitle, { item: name })}
          form={{ ref, onSubmit }}
          footer={buttons}
        >
          <div className="flex flex-col gap-5 text-sm">
            {lead}
            {fields}
          </div>
          {question}
        </Dialog>
        {overrideDialog}
      </>
    )
  }

  return (
    <>
      <form
        ref={ref}
        noValidate
        aria-labelledby={`${formId}-title`}
        className="flex flex-col gap-5"
        onSubmit={onSubmit}
      >
        <h3 id={`${formId}-title`} className="sr-only">
          {correcting ? intl.formatMessage(dmv.correctTitle, { item: name }) : intl.formatMessage(dm.decision)}
        </h3>
        {fields}
        <div className="flex flex-wrap justify-end gap-2">{buttons}</div>
        <UnsavedChangesGuard when={entered && !busy} />
      </form>
      {overrideDialog}
    </>
  )
}

/** A section that opens and closes with a 44 px button ("▸ Record a vote (optional)"); closed, its fields are gone. */
function Disclosure({
  label,
  open,
  onToggle,
  children,
}: {
  label: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2 rounded-md border">
      <Button
        type="button"
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        className="h-auto justify-start whitespace-normal px-3 text-start font-medium"
        onClick={onToggle}
      >
        <ChevronDown
          aria-hidden="true"
          className={cn('size-5 transition-transform', !open && '-rotate-90 rtl:rotate-90')}
        />
        {label}
      </Button>
      <div id={id} hidden={!open} className="px-3 pb-3">
        {open ? children : null}
      </div>
    </div>
  )
}

/** The error of the field the part is in, translated, with the id its controls name in `aria-describedby`. */
function useGroupError(): { error: string | undefined; errorId: string | undefined } {
  const intl = useIntl()
  const field = useFieldContext<unknown>()
  const errors = useSelector(field.store, (s): unknown[] => s.meta.errors)
  const id = useId()
  const error = formatFormError(intl, errors[0])
  return { error, errorId: error ? `${id}-error` : undefined }
}

/**
 * The conditions, one line each, with "Add a condition" and a remove button per line: one field of the form (a list),
 * its error under the list and the lines it is about marked invalid.
 */
export function Conditions() {
  const intl = useIntl()
  const field = useFieldContext<string[]>()
  const conditions = field.state.value
  const { error, errorId } = useGroupError()
  const listRef = useRef<HTMLOListElement>(null)
  const blank = !conditions.some((c) => c.trim())
  const tooLong = (c: string) => c.trim().length > MAX_CONDITION
  // "Required." marks every line, "At most …" the long ones, a refusal from the server all of them.
  const invalid = (c: string) => error !== undefined && (blank || tooLong(c) || !conditions.some(tooLong))
  const change = (next: string[]) => {
    field.handleChange(next)
  }
  const add = () => {
    change([...conditions, ''])
    requestAnimationFrame(() => {
      const inputs = listRef.current?.querySelectorAll('input')
      inputs?.[inputs.length - 1]?.focus()
    })
  }
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{intl.formatMessage(dm.conditions)}</legend>
      <ol ref={listRef} className="flex flex-col gap-2">
        {conditions.map((c, i) => (
          <li key={i} className="flex items-center gap-2">
            <span aria-hidden="true" className="w-6 text-end tabular-nums">
              {i + 1}
            </span>
            <Input
              dir="auto"
              aria-label={intl.formatMessage(dmv.conditionLabel, { number: i + 1 })}
              aria-describedby={errorId}
              aria-invalid={invalid(c) ? true : undefined}
              aria-required={i === 0 ? true : undefined}
              className="flex-1 touch:text-base"
              value={c}
              onChange={(e) => {
                change(conditions.map((x, j) => (j === i ? e.target.value : x)))
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={intl.formatMessage(dmv.conditionRemove, { number: i + 1 })}
              onClick={() => {
                change(conditions.length > 1 ? conditions.filter((_, j) => j !== i) : [''])
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
      <FieldError id={errorId}>{error}</FieldError>
      {conditions.length < MAX_CONDITIONS ? (
        <div>
          <Button type="button" variant="outline" onClick={add}>
            <Plus aria-hidden="true" />
            {intl.formatMessage(dm.addCondition)}
          </Button>
        </div>
      ) : null}
    </fieldset>
  )
}

/**
 * The vote: For, Against and Abstaining, one field of the form, its error under the three ("Not a whole number.", or
 * more votes than people present who may vote) and the counts it is about marked invalid.
 */
function VotesField({ eligible, seats, approval }: { eligible: number; seats: boolean; approval: boolean }) {
  const intl = useIntl()
  const field = useFieldContext<Votes>()
  const votes = field.state.value
  const { error, errorId } = useGroupError()
  const id = useId()
  const typed = [votes.for, votes.against, votes.abstain]
  const anyBad = typed.some(notCount)
  const total = typed.reduce((a, v) => a + (count(v) ?? 0), 0)
  const forNotMore =
    approval && typed.some((v) => v.trim()) && total > 0 && (count(votes.for) ?? 0) <= (count(votes.against) ?? 0)
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <legend className="sr-only">{intl.formatMessage(dm.recordVote)}</legend>
      <div className="flex flex-wrap gap-3">
        {(
          [
            ['for', dm.votesFor],
            ['against', dm.votesAgainst],
            ['abstain', dm.votesAbstain],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="flex w-28 flex-col gap-1.5">
            <Label htmlFor={`${id}-${key}`}>{intl.formatMessage(label)}</Label>
            <Input
              id={`${id}-${key}`}
              inputMode="numeric"
              className="tabular-nums touch:text-base"
              aria-describedby={errorId}
              aria-invalid={error !== undefined && (!anyBad || notCount(votes[key])) ? true : undefined}
              value={votes[key]}
              onChange={(e) => {
                field.handleChange({ ...votes, [key]: e.target.value })
              }}
            />
          </div>
        ))}
      </div>
      {seats ? <p className="touch:text-base">{intl.formatMessage(dmv.votersLine, { count: eligible })}</p> : null}
      <FieldError id={errorId}>{error}</FieldError>
      {!error && forNotMore ? (
        <p className="text-sm text-status-warn-fg">{intl.formatMessage(dmv.forNotMore, {})}</p>
      ) : null}
    </fieldset>
  )
}

/**
 * The people present who may vote, each "Agreed", "Dissented" or "Abstained", with the reason a dissenter asked to be
 * recorded; people a correction named before and who are no longer offered are kept. Nobody who declared an interest is
 * offered (flow AA1). A problem with the whole list shows under its hint, a person's under their choices.
 */
function People({ form, people }: { form: AppForm<Values>; people: Person[] }) {
  const intl = useIntl()
  const { error, errorId } = useGroupError()
  const hintId = useId()
  return (
    <div
      role="group"
      aria-label={intl.formatMessage(dm.people)}
      aria-describedby={[hintId, errorId].filter(Boolean).join(' ')}
      data-slot="field"
      data-invalid={error ? '' : undefined}
      className="flex flex-col gap-3"
    >
      <p id={hintId} className="text-sm text-muted-foreground">
        {intl.formatMessage(dm.peopleHint)}
      </p>
      <FieldError id={errorId}>{error}</FieldError>
      {people.length === 0 ? <p className="touch:text-base">{intl.formatMessage(dm.noVoters)}</p> : null}
      <ul className="flex flex-col divide-y">
        {people.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 py-2">
            <form.Field name={`people.${p.id}`}>
              {(field) => (
                <RadioField<PersonKind>
                  label={p.name}
                  inline
                  name={field.name}
                  value={(field.state.value as Values['people'][string] | undefined)?.kind ?? AGREED}
                  onValueChange={(kind) => {
                    const was = field.state.value as Values['people'][string] | undefined
                    field.handleChange({ kind, reason: was?.reason ?? '' })
                  }}
                  error={formatFormError(intl, field.state.meta.errors[0])}
                  options={[
                    { value: AGREED, label: intl.formatMessage(dm.agreed) },
                    { value: 'DISSENT', label: intl.formatMessage(dm.dissented) },
                    { value: 'ABSTAIN', label: intl.formatMessage(dm.abstained) },
                  ]}
                />
              )}
            </form.Field>
            <form.Subscribe selector={(s) => s.values.people[p.id]?.kind}>
              {(kind) =>
                kind === 'DISSENT' ? (
                  <form.AppField name={`people.${p.id}.reason`} validators={{ onDynamic: atMost(MAX_DISSENT_REASON) }}>
                    {(field) => (
                      <field.TextField
                        label={intl.formatMessage(dm.dissentReason)}
                        optional
                        dir="auto"
                        controlClassName="touch:text-base"
                      />
                    )}
                  </form.AppField>
                ) : null
              }
            </form.Subscribe>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "Took no part: Demo Director (declared an interest)": the decision's own, or from the item's quorum before it exists. */
function TookNoPart({
  decision,
  recused,
  steppedOut,
}: {
  decision?: DecisionResponse
  recused: Person[]
  steppedOut: Person[]
}) {
  const intl = useIntl()
  const names = decision?.tookNoPart
    ? decision.tookNoPart.map((p) => p.name)
    : [
        ...recused.map((p) =>
          intl.formatMessage(dmv.tookNoPartWhy, { name: p.name, why: intl.formatMessage(dm.whyDeclared) }),
        ),
        ...steppedOut.map((p) =>
          intl.formatMessage(dmv.tookNoPartWhy, { name: p.name, why: intl.formatMessage(dm.whySteppedOut) }),
        ),
      ]
  if (!names.length) return null
  return <p className="touch:text-base">{intl.formatMessage(dmv.tookNoPart, { names: intl.formatList(names) })}</p>
}
