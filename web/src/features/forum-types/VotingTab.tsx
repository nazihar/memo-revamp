import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { Check, Info, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { previewVoting } from '@/api/generated/sdk.gen'
import type { PassResult, PassRule, PassThreshold, QuorumThreshold } from '@/api/generated/types.gen'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldError } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SimpleSelect } from '@/components/ui/select'
import { consentSentence, quorumOfVotesSentence, ruleSentence, tieSentence } from '@/features/voting/rule-words'
import { cn } from '@/lib/utils'
import { NumberInput } from './NumberInput'
import type { Voting } from './settings'
import { fvm, fvv } from './voting-messages'

type PassKind = PassThreshold['kind']
type QuorumKind = NonNullable<QuorumThreshold['kind']>
type Base = PassRule['base']

const PASS_KINDS: PassKind[] = ['MAJORITY', 'TWO_THIRDS', 'UNANIMITY', 'FRACTION', 'COUNT']
const QUORUM_KINDS: QuorumKind[] = ['MAJORITY', 'FRACTION', 'COUNT']
const MEETING_BASES: Base[] = ['VOTES_CAST', 'ELIGIBLE_PRESENT', 'ELIGIBLE_IN_OFFICE']
const CIRCULAR_BASES: Base[] = ['VOTES_CAST', 'ELIGIBLE_IN_OFFICE']
/** Written consent's fixed rule (ADR-0076): every eligible member in office consents. */
const CONSENT: PassRule = {
  threshold: { kind: 'UNANIMITY' },
  base: 'ELIGIBLE_IN_OFFICE',
  tie: 'NOT_CARRIED',
  abstentionsInBase: false,
}

/**
 * The committee type's Voting tab (Phase 5 E05 T8, board B1, ADR-0076): the rule for votes in meetings (threshold, base,
 * abstentions, the tie, the second factor, votes recorded for someone else), circulations between meetings (the forms
 * allowed, the rule, the responses needed, the deadline and the reminder), written consent and the secret ballot. Each
 * rule is read back in words; "Try it" asks the server (`POST /forums/voting-preview`), so the result is the one a vote
 * will have. Read-only unless the version is a draft ([onChange] set).
 */
export function VotingTab({
  voting,
  onChange,
  errors,
}: {
  voting: Voting
  onChange?: ((voting: Voting) => void) | undefined
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const off = !onChange
  const set = (next: Partial<Voting>) => onChange?.({ ...voting, ...next })
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <ReadOnlyFieldset className="flex flex-col gap-5">
        <legend className="sr-only">{intl.formatMessage(fvm.tab)}</legend>
        <Section title={intl.formatMessage(fvm.meeting)} lead={intl.formatMessage(fvm.meetingLead)} first>
          <RuleRows
            at="voting/meeting"
            rule={voting.meeting}
            bases={MEETING_BASES}
            off={off}
            errors={errors}
            onChange={(meeting) => {
              set({ meeting })
            }}
          />
          <Row label={intl.formatMessage(fvm.tie)} hint={intl.formatMessage(fvm.tieHint)}>
            {(id) => (
              <Choices
                labelledBy={id}
                disabled={off}
                value={voting.meeting.tie}
                choices={[
                  { value: 'NOT_CARRIED', label: intl.formatMessage(fvm.tieNotCarried) },
                  { value: 'CHAIR_CASTING', label: intl.formatMessage(fvm.tieChair) },
                ]}
                onChange={(tie) => {
                  set({ meeting: { ...voting.meeting, tie } })
                }}
              />
            )}
          </Row>
          <Row label={intl.formatMessage(fvm.stepUp)}>
            {() => (
              <Tick
                checked={voting.stepUpToVote}
                disabled={off}
                label={intl.formatMessage(fvm.stepUpCheck)}
                hint={intl.formatMessage(fvm.stepUpHint)}
                onChange={(stepUpToVote) => {
                  set({ stepUpToVote })
                }}
              />
            )}
          </Row>
          <Row label={intl.formatMessage(fvm.onBehalf)}>
            {() => (
              <Tick
                checked={voting.onBehalf}
                disabled={off}
                label={intl.formatMessage(fvm.onBehalfCheck)}
                hint={intl.formatMessage(fvm.onBehalfHint)}
                onChange={(onBehalf) => {
                  set({ onBehalf })
                }}
              />
            )}
          </Row>
          <Echo text={`${ruleSentence(intl, voting.meeting)} ${tieSentence(intl, voting.meeting)}`} />
        </Section>

        <Section title={intl.formatMessage(fvm.between)} lead={intl.formatMessage(fvm.betweenLead)}>
          <Row label={intl.formatMessage(fvm.forms)}>
            {() => (
              <div className="flex flex-col gap-2">
                <Tick
                  checked={voting.circularResolutions}
                  disabled={off}
                  label={intl.formatMessage(fvm.circularResolutions)}
                  onChange={(circularResolutions) => {
                    set({ circularResolutions })
                  }}
                />
                <Tick
                  checked={voting.approvals}
                  disabled={off}
                  label={intl.formatMessage(fvm.approvals)}
                  onChange={(approvals) => {
                    set({ approvals })
                  }}
                />
              </div>
            )}
          </Row>
          <RuleRows
            at="voting/circular"
            rule={voting.circular}
            bases={CIRCULAR_BASES}
            off={off}
            errors={errors}
            circular
            onChange={(circular) => {
              set({ circular })
            }}
          />
          <ResponsesRow voting={voting} off={off} errors={errors} set={set} />
          <Row
            label={intl.formatMessage(fvm.deadline)}
            hint={intl.formatMessage(fvm.deadlineHint)}
            error={errors['voting/deadlineDays'] ?? errors['voting/maxDeadlineDays']}
          >
            {() => (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <NumberInput
                  className="w-20"
                  aria-label={intl.formatMessage(fvm.deadlineDays)}
                  aria-invalid={errors['voting/deadlineDays'] ? true : undefined}
                  disabled={off}
                  value={voting.deadlineDays}
                  onChange={(deadlineDays) => {
                    set({ deadlineDays })
                  }}
                />
                <span>{intl.formatMessage(fvm.deadlineUnless)}</span>
                <NumberInput
                  className="w-20"
                  aria-label={intl.formatMessage(fvm.deadlineMax)}
                  aria-invalid={errors['voting/maxDeadlineDays'] ? true : undefined}
                  disabled={off}
                  value={voting.maxDeadlineDays}
                  onChange={(maxDeadlineDays) => {
                    set({ maxDeadlineDays })
                  }}
                />
                <span>{intl.formatMessage(fvm.days)}</span>
              </div>
            )}
          </Row>
          <Row
            label={intl.formatMessage(fvm.reminder)}
            hint={intl.formatMessage(fvm.reminderHint)}
            error={errors['voting/reminderHours']}
          >
            {() => (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <NumberInput
                  className="w-20"
                  aria-label={intl.formatMessage(fvm.reminderHours)}
                  aria-invalid={errors['voting/reminderHours'] ? true : undefined}
                  disabled={off}
                  value={voting.reminderHours}
                  onChange={(reminderHours) => {
                    set({ reminderHours })
                  }}
                />
                <span>{intl.formatMessage(fvm.reminderBefore)}</span>
              </div>
            )}
          </Row>
          <Echo
            text={`${ruleSentence(intl, voting.circular)} ${quorumOfVotesSentence(intl, {
              minimum: voting.quorumOfVotes.minimum ?? 0,
              threshold: voting.quorumOfVotes.threshold,
            })}`}
          />
        </Section>

        <Section title={intl.formatMessage(fvm.consent)}>
          <Tick
            checked={voting.writtenConsent}
            disabled={off}
            label={intl.formatMessage(fvm.consentCheck)}
            onChange={(writtenConsent) => {
              set({ writtenConsent })
            }}
          />
          <Echo text={`${consentSentence(intl)} ${intl.formatMessage(fvm.consentFixed)}`} />
        </Section>

        <Section title={intl.formatMessage(fvm.secret)} lead={intl.formatMessage(fvm.secretLead)}>
          <SecretRow voting={voting} off={off} set={set} />
          <p className="text-meta text-muted-foreground">{intl.formatMessage(fvm.secretNote)}</p>
        </Section>
      </ReadOnlyFieldset>
      <TryIt voting={voting} />
    </div>
  )
}

function SecretRow({ voting, off, set }: { voting: Voting; off: boolean; set: (next: Partial<Voting>) => void }) {
  const intl = useIntl()
  const id = useId()
  return (
    <>
      <span id={id} className="sr-only">
        {intl.formatMessage(fvm.secret)}
      </span>
      <Choices
        labelledBy={id}
        disabled={off}
        value={voting.secretBallot}
        choices={[
          { value: 'NEVER', label: intl.formatMessage(fvm.secretNever) },
          { value: 'ALLOWED', label: intl.formatMessage(fvm.secretAllowed) },
        ]}
        onChange={(secretBallot) => {
          set({ secretBallot })
        }}
      />
    </>
  )
}

/** A section of the tab: its heading, a lead and its rows. */
export function Section({
  title,
  lead,
  first = false,
  children,
}: {
  title: string
  lead?: string
  first?: boolean
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-2', !first && 'border-t pt-4')}>
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {lead ? <p className="text-sm text-muted-foreground">{lead}</p> : null}
      {children}
    </section>
  )
}

/** A labelled row: the label on the left (above on phones), the controls, a hint and the server's problem. */
export function Row({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string | undefined
  error?: string | undefined
  children: (labelId: string) => ReactNode
}) {
  const id = useId()
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      className="grid gap-x-3 gap-y-2 border-t border-hover py-3 sm:grid-cols-[minmax(0,10.5rem)_1fr]"
    >
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      <div className="flex min-w-0 flex-col gap-1.5">
        {children(`${id}-label`)}
        {error ? <FieldError>{error}</FieldError> : null}
        {hint ? <p className="text-meta text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  )
}

/** The threshold, the base and (on the votes cast) abstentions of a pass rule. */
function RuleRows({
  at,
  rule,
  bases,
  off,
  errors,
  circular = false,
  onChange,
}: {
  at: string
  rule: PassRule
  bases: Base[]
  off: boolean
  errors: Record<string, string>
  circular?: boolean
  onChange: (rule: PassRule) => void
}) {
  const intl = useIntl()
  const t = rule.threshold
  const error = errors[`${at}/threshold`] ?? errors[`${at}/threshold/count`] ?? errors[`${at}/base`]
  return (
    <>
      <Row
        label={intl.formatMessage(fvm.carriedBy)}
        hint={intl.formatMessage(fvm.carriedByHint)}
        error={error ?? (circular ? errors[`${at}/tie`] : undefined)}
      >
        {() => (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <SimpleSelect<PassKind>
              className="w-48"
              aria-label={intl.formatMessage(fvm.threshold)}
              disabled={off}
              value={t.kind}
              onValueChange={(kind) => {
                onChange({ ...rule, threshold: thresholdOf(kind, t) })
              }}
              options={PASS_KINDS.map((k) => ({ value: k, label: intl.formatMessage(fvm[`threshold${k}`]) }))}
            />
            <Numbers
              threshold={t}
              off={off}
              invalid={error != null}
              onChange={(threshold) => {
                onChange({ ...rule, threshold })
              }}
            />
            <span>{intl.formatMessage(fvm.of)}</span>
            <SimpleSelect<Base>
              className="w-64"
              aria-label={intl.formatMessage(fvm.base)}
              disabled={off}
              value={rule.base}
              onValueChange={(base) => {
                onChange({ ...rule, base })
              }}
              options={bases.map((b) => ({ value: b, label: intl.formatMessage(fvm[`base${b}`]) }))}
            />
          </div>
        )}
      </Row>
      {rule.base === 'VOTES_CAST' ? (
        <Row label={intl.formatMessage(fvm.abstentions)}>
          {() => (
            <Tick
              checked={rule.abstentionsInBase}
              disabled={off}
              label={intl.formatMessage(fvm.abstentionsCount)}
              hint={intl.formatMessage(fvm.abstentionsHint)}
              onChange={(abstentionsInBase) => {
                onChange({ ...rule, abstentionsInBase })
              }}
            />
          )}
        </Row>
      ) : null}
    </>
  )
}

/** A fraction's two numbers or a count, after the threshold's choice. */
function Numbers({
  threshold: t,
  off,
  invalid,
  onChange,
}: {
  threshold: { kind?: string; numerator?: number | null; denominator?: number | null; count?: number | null }
  off: boolean
  invalid: boolean
  onChange: (threshold: PassThreshold & QuorumThreshold) => void
}) {
  const intl = useIntl()
  const kind = t.kind as PassKind
  if (kind === 'FRACTION') {
    return (
      <span className="flex items-center gap-1">
        <NumberInput
          className="w-16"
          aria-label={intl.formatMessage(fvm.numerator)}
          aria-invalid={invalid ? true : undefined}
          disabled={off}
          value={t.numerator ?? null}
          onChange={(numerator) => {
            onChange({ kind, numerator, denominator: t.denominator ?? null })
          }}
        />
        <span aria-hidden="true" className="before:content-['/']" />
        <NumberInput
          className="w-16"
          aria-label={intl.formatMessage(fvm.denominator)}
          aria-invalid={invalid ? true : undefined}
          disabled={off}
          value={t.denominator ?? null}
          onChange={(denominator) => {
            onChange({ kind, numerator: t.numerator ?? null, denominator })
          }}
        />
      </span>
    )
  }
  if (kind === 'COUNT') {
    return (
      <NumberInput
        className="w-20"
        aria-label={intl.formatMessage(fvm.count)}
        aria-invalid={invalid ? true : undefined}
        disabled={off}
        value={t.count ?? null}
        onChange={(count) => {
          onChange({ kind, count })
        }}
      />
    )
  }
  return null
}

/** A threshold of [kind], keeping the numbers already typed. */
function thresholdOf(kind: PassKind, was: PassThreshold): PassThreshold {
  if (kind === 'FRACTION') return { kind, numerator: was.numerator ?? 2, denominator: was.denominator ?? 3 }
  if (kind === 'COUNT') return { kind, count: was.count ?? 3 }
  return { kind }
}

/** "Responses needed": how many of the eligible in office must respond to a circulation, never fewer than a minimum. */
function ResponsesRow({
  voting,
  off,
  errors,
  set,
}: {
  voting: Voting
  off: boolean
  errors: Record<string, string>
  set: (next: Partial<Voting>) => void
}) {
  const intl = useIntl()
  const q = voting.quorumOfVotes
  const kind = q.threshold.kind ?? 'MAJORITY'
  const thresholdError = errors['voting/quorumOfVotes/threshold'] ?? errors['voting/quorumOfVotes/threshold/count']
  const minimumError = errors['voting/quorumOfVotes/minimum']
  return (
    <Row
      label={intl.formatMessage(fvm.responses)}
      hint={intl.formatMessage(fvm.responsesHint)}
      error={thresholdError ?? minimumError}
    >
      {() => (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <SimpleSelect<QuorumKind>
            className="w-48"
            aria-label={intl.formatMessage(fvm.responses)}
            disabled={off}
            value={kind}
            onValueChange={(next) => {
              set({
                quorumOfVotes: { ...q, threshold: thresholdOf(next, q.threshold as PassThreshold) as QuorumThreshold },
              })
            }}
            options={QUORUM_KINDS.map((k) => ({ value: k, label: intl.formatMessage(fvm[`threshold${k}`]) }))}
          />
          <Numbers
            threshold={q.threshold}
            off={off}
            invalid={thresholdError != null}
            onChange={(threshold) => {
              set({ quorumOfVotes: { ...q, threshold } })
            }}
          />
          <span>{intl.formatMessage(fvm.responsesOf)}</span>
          <NumberInput
            className="w-20"
            aria-label={intl.formatMessage(fvm.responsesMinimum)}
            aria-invalid={minimumError ? true : undefined}
            disabled={off}
            value={q.minimum}
            onChange={(minimum) => {
              set({ quorumOfVotes: { ...q, minimum } })
            }}
          />
        </div>
      )}
    </Row>
  )
}

/** The rule read back in words (board B1's "In words"). */
export function Echo({ text }: { text: string }) {
  const intl = useIntl()
  return (
    <div className="mt-1 flex flex-col gap-1.5 rounded-lg bg-muted/50 px-3 py-2.5">
      <span className="text-meta font-semibold text-text-2">{intl.formatMessage(fvm.inWords)}</span>
      <p className="text-sm" aria-live="polite">
        {text}
      </p>
    </div>
  )
}

interface Sample {
  rule: 'meeting' | 'circular' | 'consent'
  eligible: number | null
  for: number | null
  against: number | null
  abstain: number | null
}

/** "Try it": a sample vote under one of the rules, evaluated by the server; nothing is saved. */
function TryIt({ voting }: { voting: Voting }) {
  const intl = useIntl()
  const [sample, setSample] = useState<Sample>({ rule: 'meeting', eligible: 7, for: 4, against: 2, abstain: 1 })
  const [result, setResult] = useState<PassResult | 'problem'>()
  const rule = sample.rule === 'meeting' ? voting.meeting : sample.rule === 'circular' ? voting.circular : CONSENT
  const body = {
    eligible: sample.eligible ?? -1,
    rule,
    tally: { votesFor: sample.for ?? -1, votesAgainst: sample.against ?? -1, votesAbstain: sample.abstain ?? -1 },
    ...(sample.rule === 'circular'
      ? { quorumOfVotes: { minimum: voting.quorumOfVotes.minimum ?? -1, threshold: voting.quorumOfVotes.threshold } }
      : {}),
  }
  const key = JSON.stringify(body)
  useEffect(() => {
    // An answer to an older sample that comes back after a newer one's is dropped: the result is the sample's on screen.
    let current = true
    const timer = setTimeout(() => {
      previewVoting({ body, throwOnError: true })
        .then((r) => {
          if (current) setResult(r.data)
        })
        .catch(() => {
          if (current) setResult('problem')
        })
    }, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // The body string stands for the request, so an equal sample does not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const number = (field: 'eligible' | 'for' | 'against' | 'abstain', label: string) => (
    <Label className="flex flex-col items-start gap-1 text-sm font-medium">
      {label}
      <NumberInput
        className="w-full"
        value={sample[field]}
        onChange={(value) => {
          setSample({ ...sample, [field]: value })
        }}
      />
    </Label>
  )
  const ruleId = useId()
  return (
    <aside
      aria-labelledby={`${ruleId}-title`}
      className="flex flex-col gap-2.5 self-start rounded-[10px] bg-muted/50 p-4 lg:sticky lg:top-4"
    >
      <h3 id={`${ruleId}-title`} className="text-sm font-semibold">
        {intl.formatMessage(fvm.tryIt)}
      </h3>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(fvm.tryLead)}</p>
      <div className="flex flex-col gap-1">
        <span id={ruleId} className="text-sm font-medium">
          {intl.formatMessage(fvm.tryRule)}
        </span>
        <SimpleSelect<Sample['rule']>
          aria-labelledby={ruleId}
          value={sample.rule}
          onValueChange={(next) => {
            setSample({ ...sample, rule: next })
          }}
          options={[
            { value: 'meeting', label: intl.formatMessage(fvm.meeting) },
            { value: 'circular', label: intl.formatMessage(fvm.between) },
            { value: 'consent', label: intl.formatMessage(fvm.consent) },
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {number('eligible', intl.formatMessage(fvm.tryMayVote))}
        {number('for', intl.formatMessage(fvm.tryFor))}
        {number('against', intl.formatMessage(fvm.tryAgainst))}
        {number('abstain', intl.formatMessage(fvm.tryAbstain))}
      </div>
      <TryResult intl={intl} result={result} rule={rule} sample={sample} />
    </aside>
  )
}

function TryResult({
  intl,
  result,
  rule,
  sample,
}: {
  intl: IntlShape
  result: PassResult | 'problem' | undefined
  rule: PassRule
  sample: Sample
}) {
  const tone =
    result === undefined
      ? undefined
      : result === 'problem'
        ? 'warn'
        : result.outcome === 'CARRIED'
          ? 'ok'
          : result.outcome === 'NO_QUORUM'
            ? 'warn'
            : 'danger'
  const Icon = tone === 'ok' ? Check : tone === 'warn' ? TriangleAlert : Info
  const words =
    result === undefined
      ? ''
      : result === 'problem'
        ? intl.formatMessage(fvm.tryProblem)
        : result.outcome === 'NO_QUORUM'
          ? intl.formatMessage(fvv.tryNoQuorum, {
              responses: (sample.for ?? 0) + (sample.against ?? 0) + (sample.abstain ?? 0),
              needed: result.quorumOfVotes ?? 0,
            })
          : intl.formatMessage(fvv.tryResult, {
              outcome: result.outcome,
              for: sample.for ?? 0,
              needed: result.needed,
              base: result.base,
              basis: rule.base,
              tie: result.tie ? 'yes' : 'no',
            })
  return (
    <div
      role="status"
      className={cn(
        'flex min-h-10 gap-2 rounded-lg border px-3 py-2.5 text-meta',
        tone === 'ok' && 'border-status-ok-border bg-status-ok-bg text-status-ok-fg',
        tone === 'warn' && 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
        tone === 'danger' && 'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
        tone === undefined && 'border-transparent',
      )}
    >
      {tone ? <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : null}
      <span>{words}</span>
    </div>
  )
}

/** Radios in the kit's RadioGroup, named by [labelledBy]. */
function Choices<T extends string>({
  labelledBy,
  disabled,
  value,
  choices,
  onChange,
}: {
  labelledBy: string
  disabled: boolean
  value: T
  choices: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      disabled={disabled}
      value={value}
      onValueChange={(next) => {
        const chosen = choices.find((c) => c.value === next)
        if (chosen) onChange(chosen.value)
      }}
      className="gap-2.5"
    >
      {choices.map((c) => (
        <Label key={c.value} className="font-normal">
          <RadioGroupItem value={c.value} />
          {c.label}
        </Label>
      ))}
    </RadioGroup>
  )
}

/** A checkbox with its words and a hint under them. */
export function Tick({
  checked,
  disabled,
  label,
  hint,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  label: string
  hint?: string
  onChange: (value: boolean) => void
}) {
  return (
    <Label className="items-start font-normal">
      <Checkbox
        className="mt-0.5"
        disabled={disabled}
        checked={checked}
        onCheckedChange={(next) => {
          onChange(next)
        }}
      />
      <span className="flex flex-col gap-0.5">
        <span>{label}</span>
        {hint ? <span className="text-meta text-muted-foreground">{hint}</span> : null}
      </span>
    </Label>
  )
}
