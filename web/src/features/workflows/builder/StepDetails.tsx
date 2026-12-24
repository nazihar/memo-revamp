import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { defineMessages, useIntl, type MessageDescriptor } from 'react-intl'
import { getBuilderCatalogueOptions, listEscalationTargetsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { FieldProblem } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useVersionProblems } from '@/components/admin/version-problems'
import { Field } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { RadioField } from '@/components/ui/radio-field'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { SimpleSelect } from '@/components/ui/select'
import { NOTICES, noticeLabel } from './notices'
import { AssigneeEditor } from './AssigneeEditor'
import { checkMessages } from './checks'
import { HUMAN_STEPS, type AssigneeJson, type StepJson } from './definition'
import { isUnknownForum } from './problems'
import { actionLabels } from './builder-messages'
import type { Labels } from './describe'
import type { Command } from './edit'
import { SlaEditor } from './SlaEditor'

const dm = defineMessages({
  actions: { id: 'builder.actions', defaultMessage: 'What the holder can do' },
  actionsHint: {
    id: 'builder.actions.hint',
    defaultMessage: 'Tick “needs a remark” for actions the holder must explain.',
  },
  needsRemark: { id: 'builder.actions.remark', defaultMessage: 'needs a remark' },
  forward: { id: 'builder.forward', defaultMessage: 'Forwarding is allowed to' },
  forwardAnyone: { id: 'builder.forward.anyone', defaultMessage: 'Anyone' },
  forwardUnit: { id: 'builder.forward.unit', defaultMessage: 'The holder’s unit and below' },
  forwardLegalEntity: { id: 'builder.forward.legalEntity', defaultMessage: 'The holder’s legal entity' },
  forwardNoLimit: { id: 'builder.forward.none', defaultMessage: 'No limit set' },
  mode: { id: 'builder.parallel.mode', defaultMessage: 'Decided when' },
  modeAll: { id: 'builder.parallel.mode.all', defaultMessage: 'Everyone has approved' },
  modeAny: { id: 'builder.parallel.mode.any', defaultMessage: 'Anyone has approved' },
  modeN: { id: 'builder.parallel.mode.n', defaultMessage: 'A number of them have approved' },
  addAssignee: { id: 'builder.parallel.add', defaultMessage: 'Add someone' },
  fragment: { id: 'builder.subworkflow.field', defaultMessage: 'Sub-workflow to run' },
  doaHint: {
    id: 'builder.doa.hint',
    defaultMessage: 'Goes to the approval groups of the delegation of authority in force when the memo starts.',
  },
  routeHint: {
    id: 'builder.route.hint',
    defaultMessage: 'Goes to the approvers the initiator chooses, one after the other.',
  },
  choose: { id: 'builder.choose', defaultMessage: 'Choose…' },
  searchFragments: { id: 'builder.subworkflow.search', defaultMessage: 'Search workflows' },
  noFragments: { id: 'builder.subworkflow.none', defaultMessage: 'No workflows found.' },
  addRecipient: { id: 'builder.notify.add', defaultMessage: 'Add someone to tell' },
  message: { id: 'builder.notify.message', defaultMessage: 'Notice' },
  messageHint: {
    id: 'builder.notify.messageHint',
    defaultMessage: 'The notice names the memo and links to it. It never says what was decided.',
  },
})

/** The committee picker (flow L2) names the committee in the organisation's words (ADR-0032). */
const dmt = defineMessages<{
  forum: TermValues
  forumHint: TermValues
  searchForums: TermValues
  noForums: TermValues
  unknownForum: TermValues
  wait: TermValues
  waitOn: TermValues
  waitOff: TermValues
}>({
  forum: { id: 'builder.forum.pick', defaultMessage: '{Forum}' },
  searchForums: { id: 'builder.forum.pick.search', defaultMessage: 'Search {forums}' },
  noForums: { id: 'builder.forum.pick.none', defaultMessage: 'No {forums} found.' },
  forumHint: {
    id: 'builder.forum.pick.hint',
    defaultMessage: 'Only active {forums} are listed.',
  },
  wait: { id: 'builder.forum.wait', defaultMessage: 'Wait for the {forum}’s decision' },
  waitOn: {
    id: 'builder.forum.wait.on',
    defaultMessage: 'On: the memo waits here until the {forum} decides; nobody else acts on it meanwhile.',
  },
  waitOff: {
    id: 'builder.forum.wait.off',
    defaultMessage: 'Off: the memo is sent to the {forum} for information and its route continues.',
  },
  unknownForum: {
    id: 'builder.forum.unknown',
    defaultMessage: '{forumGender, select, other {This {forum} does not exist or is dissolved.}}',
  },
})

const dmv = defineMessages<{
  assigneeN: { n: number }
  removeAssignee: { n: number }
  remarkFor: { action: string }
  recipientN: { n: number }
  forumOption: { name: string; code: string }
  forumUnknownKey: { key: string }
  removeRecipient: { n: number }
}>({
  recipientN: { id: 'builder.notify.recipientN', defaultMessage: 'Tell {n}' },
  forumOption: { id: 'builder.forum.option', defaultMessage: '{name} ({code})' },
  forumUnknownKey: { id: 'builder.forum.unknownKey', defaultMessage: '{key} (not found)' },
  removeRecipient: { id: 'builder.notify.remove', defaultMessage: 'Remove person or group {n} to tell' },
  assigneeN: { id: 'builder.parallel.assigneeN', defaultMessage: 'Person or group {n}' },
  removeAssignee: { id: 'builder.parallel.remove', defaultMessage: 'Remove person or group {n}' },
  remarkFor: { id: 'builder.actions.remarkFor', defaultMessage: '{action} needs a remark' },
})

type Action = keyof typeof actionLabels

const HAND_ONS: Action[] = ['RETURN', 'REJECT', 'SEND_BACK', 'FORWARD', 'DELEGATE', 'ASK', 'REFER']

/** The actions a step of this type offers when it names none (`StepDef.defaultActions`). */
function defaults(step: StepJson): Action[] {
  return step.type === 'review' ? ['RECOMMEND', 'RETURN'] : ['APPROVE', 'RETURN', 'REJECT']
}

/** What the holder can do (design E03 §4.4): the positive action is fixed by the type; review steps cannot reject. */
function ActionsEditor({ step, onCommand }: { step: StepJson; onCommand: (command: Command) => void }) {
  const intl = useIntl()
  const positive: Action = step.type === 'review' ? 'RECOMMEND' : 'APPROVE'
  const offered = (step.actions ?? defaults(step)) as Action[]
  const remarks = (step.remarks ?? []) as Action[]
  const choices = [positive, ...HAND_ONS.filter((a) => !(step.type === 'review' && a === 'REJECT'))]
  const setActions = (actions: Action[]) => {
    const kept = remarks.filter((r) => actions.includes(r))
    onCommand({
      kind: 'set',
      id: step.id,
      patch: {
        actions: choices.filter((a) => actions.includes(a)),
        remarks: kept.length > 0 ? kept : undefined,
        ...(actions.includes('FORWARD') ? {} : { forward: undefined }),
      },
    })
  }
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{intl.formatMessage(dm.actions)}</legend>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(dm.actionsHint)}</p>
      <ul className="flex flex-col gap-1">
        {choices.map((action) => {
          const on = offered.includes(action)
          const name = intl.formatMessage(actionLabels[action])
          return (
            <li key={action} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <label className="flex min-h-6 items-center gap-2">
                <Checkbox
                  checked={on}
                  disabled={action === positive}
                  onCheckedChange={(checked) => {
                    setActions(checked ? [...offered, action] : offered.filter((a) => a !== action))
                  }}
                />
                {name}
              </label>
              {on ? (
                <label className="flex min-h-6 items-center gap-2 text-muted-foreground">
                  <Checkbox
                    aria-label={intl.formatMessage(dmv.remarkFor, { action: name })}
                    checked={remarks.includes(action)}
                    onCheckedChange={(checked) => {
                      const next = checked ? [...remarks, action] : remarks.filter((r) => r !== action)
                      onCommand({
                        kind: 'set',
                        id: step.id,
                        patch: { actions: offered, remarks: next.length > 0 ? next : undefined },
                      })
                    }}
                  />
                  <span aria-hidden="true">{intl.formatMessage(dm.needsRemark)}</span>
                </label>
              ) : null}
            </li>
          )
        })}
      </ul>
      {offered.includes('FORWARD') ? (
        // Four choices that stay in view: a RadioGroup (redesign E02 T6b, design §5).
        <RadioField<'unit' | 'legalEntity' | 'anyone' | ''>
          className="mt-1"
          label={intl.formatMessage(dm.forward)}
          value={step.forward?.within ?? ''}
          onValueChange={(within) => {
            onCommand({ kind: 'set', id: step.id, patch: { forward: within ? { within } : undefined } })
          }}
          options={[
            { value: '', label: intl.formatMessage(dm.forwardNoLimit) },
            { value: 'unit', label: intl.formatMessage(dm.forwardUnit) },
            { value: 'legalEntity', label: intl.formatMessage(dm.forwardLegalEntity) },
            { value: 'anyone', label: intl.formatMessage(dm.forwardAnyone) },
          ]}
        />
      ) : null}
    </fieldset>
  )
}

function ParallelEditor({
  step,
  at,
  labels,
  onLabel,
  onCommand,
}: {
  step: StepJson
  at: string
  labels: Labels
  onLabel: (id: string, label: string) => void
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const nError = useVersionProblems()[`${at}/n`]
  const assignees = step.assignees ?? []
  const setAssignees = (next: AssigneeJson[]) => {
    onCommand({ kind: 'set', id: step.id, patch: { assignees: next } })
  }
  const modes: [NonNullable<StepJson['mode']>, MessageDescriptor][] = [
    ['all', dm.modeAll],
    ['any', dm.modeAny],
    ['n-of-m', dm.modeN],
  ]
  return (
    <div className="flex flex-col gap-2">
      <RadioField<NonNullable<StepJson['mode']>>
        label={intl.formatMessage(dm.mode)}
        value={step.mode ?? 'all'}
        onValueChange={(mode) => {
          onCommand({
            kind: 'set',
            id: step.id,
            patch: {
              mode,
              n: mode === 'n-of-m' ? (step.n ?? Math.min(2, Math.max(assignees.length, 1))) : undefined,
            },
          })
        }}
        options={modes.map(([mode, label]) => ({ value: mode, label: intl.formatMessage(label) }))}
      />
      {step.mode === 'n-of-m' ? (
        <Field label={intl.formatMessage(checkMessages.n)} required error={nError}>
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="numeric"
              className="w-24"
              value={step.n === undefined ? '' : String(step.n)}
              onChange={(e) => {
                // Kept as typed (owner feedback 2026-12-19); an empty box is no number, and the check says so.
                const text = e.target.value.trim()
                const n = text === '' ? undefined : Number(text)
                onCommand({
                  kind: 'set',
                  id: step.id,
                  patch: { n: n !== undefined && Number.isNaN(n) ? undefined : n },
                })
              }}
            />
          )}
        </Field>
      ) : null}

      {assignees.map((a, i) => (
        <div key={String(i)} className="flex items-start gap-2">
          <div className="flex-1">
            <AssigneeEditor
              legend={intl.formatMessage(dmv.assigneeN, { n: i + 1 })}
              value={a}
              labels={labels}
              onLabel={onLabel}
              onChange={(next) => {
                setAssignees(assignees.map((x, j) => (j === i ? next : x)))
              }}
            />
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(dmv.removeAssignee, { n: i + 1 })}
            onClick={() => {
              setAssignees(assignees.filter((_, j) => j !== i))
            }}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div>
        <Button
          variant="outline"
          disabled={assignees.length >= 20}
          onClick={() => {
            setAssignees([...assignees, { kind: 'person' }])
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(dm.addAssignee)}
        </Button>
      </div>
    </div>
  )
}

/** Whom a notify step tells, and which notice they get, by its name (design E03 §4.2). */
function NotifyEditor({
  step,
  labels,
  onLabel,
  onCommand,
}: {
  step: StepJson
  labels: Labels
  onLabel: (id: string, label: string) => void
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const recipients = step.recipients ?? []
  const message = step.message ?? ''
  const setRecipients = (next: AssigneeJson[]) => {
    onCommand({ kind: 'set', id: step.id, patch: { recipients: next } })
  }
  return (
    <div className="flex flex-col gap-2">
      {recipients.map((a, i) => (
        <div key={String(i)} className="flex items-start gap-2">
          <div className="flex-1">
            <AssigneeEditor
              legend={intl.formatMessage(dmv.recipientN, { n: i + 1 })}
              value={a}
              labels={labels}
              onLabel={onLabel}
              allowInitiator
              onChange={(next) => {
                setRecipients(recipients.map((x, j) => (j === i ? next : x)))
              }}
            />
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(dmv.removeRecipient, { n: i + 1 })}
            disabled={recipients.length === 1}
            onClick={() => {
              setRecipients(recipients.filter((_, j) => j !== i))
            }}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div>
        <Button
          variant="outline"
          onClick={() => {
            setRecipients([...recipients, { kind: 'initiator' }])
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(dm.addRecipient)}
        </Button>
      </div>
      <Field label={intl.formatMessage(dm.message)} hint={intl.formatMessage(dm.messageHint)}>
        {(p) => (
          <SimpleSelect
            {...p}
            value={message === '' ? null : message}
            placeholder={intl.formatMessage(dm.choose)}
            onValueChange={(next) => {
              onCommand({ kind: 'set', id: step.id, patch: { message: next } })
            }}
            options={[
              // One the workflow came with stays chosen until another is picked.
              ...(message === '' || NOTICES.some((n) => n === message) ? [] : [message]),
              ...NOTICES,
            ].map((key) => ({ value: key, label: noticeLabel(intl, key) }))}
          />
        )}
      </Field>
    </div>
  )
}

/**
 * The type-specific part of a step's panel (design E06 §3, T3): who it goes to and what the holder can do; a parallel
 * step's mode and people; its deadline; whom a notice tells; the sub-workflow or forum it runs. Conditions are in the
 * branch editor.
 */
export function StepDetails({
  step,
  at,
  labels,
  problems = [],
  onLabel,
  onCommand,
}: {
  step: StepJson
  /** The step's JSON pointer (`/steps/3`): its fields show the builder's checks by pointer. */
  at: string
  labels: Labels
  /** The step's own problems, for the fields that show them in place. */
  problems?: FieldProblem[]
  onLabel: (id: string, label: string) => void
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const catalogue = useQuery(getBuilderCatalogueOptions())
  return (
    <div className="flex flex-col gap-3">
      {step.type === 'review' || step.type === 'approve' ? (
        <AssigneeEditor
          value={step.assignee}
          labels={labels}
          onLabel={onLabel}
          onChange={(assignee) => {
            onCommand({ kind: 'set', id: step.id, patch: { assignee } })
          }}
        />
      ) : null}
      {step.type === 'parallel' ? (
        <ParallelEditor step={step} at={at} labels={labels} onLabel={onLabel} onCommand={onCommand} />
      ) : null}
      {step.type === 'doa' ? <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.doaHint)}</p> : null}
      {step.type === 'route' ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.routeHint)}</p>
      ) : null}
      {HUMAN_STEPS.has(step.type) && step.type !== 'sign' ? <ActionsEditor step={step} onCommand={onCommand} /> : null}
      {HUMAN_STEPS.has(step.type) && step.type !== 'sign' ? (
        <SlaEditor step={step} at={at} labels={labels} onLabel={onLabel} onCommand={onCommand} />
      ) : null}
      {step.type === 'notify' ? (
        <NotifyEditor step={step} labels={labels} onLabel={onLabel} onCommand={onCommand} />
      ) : null}
      {step.type === 'subworkflow' ? (
        <Field label={intl.formatMessage(dm.fragment)}>
          {(p) => (
            // The organisation's workflow fragments, a growing list: a Combobox.
            <ComboboxSelect
              {...p}
              value={step.definition === undefined || step.definition === '' ? null : step.definition}
              onValueChange={(definition) => {
                if (definition !== null) onCommand({ kind: 'set', id: step.id, patch: { definition } })
              }}
              options={(catalogue.data?.fragments ?? []).map((f) => ({ value: f.key, label: f.name }))}
              placeholder={intl.formatMessage(dm.choose)}
              searchLabel={intl.formatMessage(dm.searchFragments)}
              emptyText={intl.formatMessage(dm.noFragments)}
            />
          )}
        </Field>
      ) : null}
      {step.type === 'escalate-to-forum' ? (
        <>
          <ForumPicker step={step} problems={problems} onCommand={onCommand} />
          <WaitSwitch step={step} onCommand={onCommand} />
        </>
      ) : null}
    </div>
  )
}

/**
 * The committee an "Escalate to committee" step waits for (flow L2): a list of the active committees (name and code)
 * from `GET /admin/workflow/escalation-targets`. A key that names no active committee, as an imported definition may,
 * stays selected and is flagged "This committee does not exist or is dissolved".
 */
function ForumPicker({
  step,
  problems,
  onCommand,
}: {
  step: StepJson
  problems: FieldProblem[]
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const targets = useQuery(listEscalationTargetsOptions())
  const list = (targets.data ?? []).flatMap((t) =>
    t.key ? [{ key: t.key, name: t.name ?? t.key, code: t.code ?? '' }] : [],
  )
  const value = step.forum ?? ''
  const listed = value === '' || list.some((t) => t.key === value)
  const unknown = problems.some(isUnknownForum) || (targets.isSuccess && !listed)
  return (
    <Field
      label={intl.formatMessage(dmt.forum, terms)}
      hint={intl.formatMessage(dmt.forumHint, terms)}
      error={unknown ? intl.formatMessage(dmt.unknownForum, terms) : undefined}
    >
      {(p) => (
        // The organisation's committees: a Combobox (redesign E02 T6b, design §5).
        <ComboboxSelect
          {...p}
          value={value === '' ? null : value}
          onValueChange={(forum) => {
            if (forum !== null) onCommand({ kind: 'set', id: step.id, patch: { forum } })
          }}
          options={[
            ...(listed ? [] : [{ value, label: intl.formatMessage(dmv.forumUnknownKey, { key: value }) }]),
            ...list.map((t) => ({
              value: t.key,
              label: intl.formatMessage(dmv.forumOption, { name: t.name, code: t.code }),
            })),
          ]}
          placeholder={intl.formatMessage(dm.choose)}
          searchLabel={intl.formatMessage(dmt.searchForums, terms)}
          emptyText={intl.formatMessage(dmt.noForums, terms)}
        />
      )}
    </Field>
  )
}

/**
 * "Wait for the committee's decision" (flow M4, ADR-0058): on, the memo waits at this step for the decision; off, it is
 * sent for information and the route continues. New steps start on; a step saved before E02 has no `wait` and is off.
 */
function WaitSwitch({ step, onCommand }: { step: StepJson; onCommand: (command: Command) => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const id = useId()
  const on = step.wait === true
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-3 text-sm font-medium">
        <Switch
          checked={on}
          aria-describedby={id}
          onCheckedChange={(wait) => {
            onCommand({ kind: 'set', id: step.id, patch: { wait } })
          }}
        />
        {intl.formatMessage(dmt.wait, terms)}
      </label>
      <p id={id} className="text-xs text-muted-foreground">
        {intl.formatMessage(on ? dmt.waitOn : dmt.waitOff, terms)}
      </p>
    </div>
  )
}
