import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import type { FieldProblem } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { useVersionProblems } from '@/components/admin/version-problems'
import { Field, FieldError } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { bm, bmv, stepTypeLabels } from './builder-messages'
import { ConditionEditor } from './ConditionEditor'
import { END, type DefinitionBody, type StepJson, type StepType } from './definition'
import { stepName, type Labels } from './describe'
import { newStep, PALETTE, type Command, type Slot } from './edit'
import { isUnknownForum, problemsByStep } from './problems'
import { StepDetails } from './StepDetails'

const pm = defineMessages({
  removeDescription: {
    id: 'builder.remove.description',
    defaultMessage:
      'What led to this step will lead where it led, when that is one place. You can undo this until you save.',
  },
})

/** A select of where a connection leads: any other step, or End; an unknown target is kept as an option. */
function TargetSelect({
  body,
  self,
  value,
  label,
  onChange,
}: {
  body: DefinitionBody
  self?: string
  value: string | undefined
  label: string
  onChange: (target: string) => void
}) {
  const intl = useIntl()
  const known = value === undefined || value === END || body.steps.some((s) => s.id === value)
  return (
    <Field label={label}>
      {(p) => (
        // The definition's steps, as many as it has: a Combobox (redesign E02 T6b, design §5).
        <ComboboxSelect
          {...p}
          value={value ?? null}
          onValueChange={(target) => {
            if (target !== null) onChange(target)
          }}
          options={[
            ...(known ? [] : [{ value, label: intl.formatMessage(bmv.unknown, { id: value }) }]),
            ...body.steps.filter((s) => s.id !== self).map((s) => ({ value: s.id, label: stepName(s) })),
            { value: END, label: intl.formatMessage(bm.end) },
          ]}
          placeholder={intl.formatMessage(bm.nowhere)}
          searchLabel={intl.formatMessage(bm.searchSteps)}
          emptyText={intl.formatMessage(bm.noSteps)}
        />
      )}
    </Field>
  )
}

/** Adds a step of a chosen type after [after] (a step, or the start). */
export function AddStep({
  body,
  after,
  label,
  onCommand,
}: {
  body: DefinitionBody
  after: string
  label: string
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const [type, setType] = useState<StepType>('approve')
  return (
    <fieldset className="flex flex-wrap items-end gap-2">
      <legend className="sr-only">{label}</legend>
      <Field label={label}>
        {(p) => (
          <SimpleSelect<StepType>
            {...p}
            className="w-56"
            value={type}
            onValueChange={setType}
            options={PALETTE.map((t) => ({ value: t, label: intl.formatMessage(stepTypeLabels[t]) }))}
          />
        )}
      </Field>
      <Button
        variant="outline"
        onClick={() => {
          onCommand({ kind: 'add', after, step: newStep(body, type, intl.formatMessage(stepTypeLabels[type])) })
        }}
      >
        <Plus aria-hidden="true" />
        {intl.formatMessage(bm.add)}
      </Button>
    </fieldset>
  )
}

/**
 * What can be changed on a step in T2 (design E06 §3): its name, where it leads (a branch's conditions and otherwise),
 * a step after it, and removing it. The same panel opens from the Steps view and from the diagram.
 */
export function StepPanel({
  body,
  step,
  problems,
  labels,
  onLabel,
  onCommand,
  askRemove = false,
}: {
  body: DefinitionBody
  step: StepJson
  problems: FieldProblem[]
  labels: Labels
  onLabel: (id: string, label: string) => void
  onCommand: (command: Command) => void
  /** Opens with the removal question (Delete pressed on the step in the diagram). */
  askRemove?: boolean
}) {
  const intl = useIntl()
  const [confirming, setConfirming] = useState(askRemove)
  const index = body.steps.findIndex((s) => s.id === step.id)
  const own = problemsByStep(problems).get(index) ?? []
  // The step's fields by JSON pointer, as the builder's checks and the server name them.
  const at = `/steps/${String(index)}`
  const nameError = useVersionProblems()[`${at}/name`]
  // The committee picker shows its own problem in place (flow L2).
  const listed = own.filter((problem) => !isUnknownForum(problem))
  const connect = (from: Slot) => (to: string) => {
    onCommand({ kind: 'connect', from, to })
  }
  return (
    <div className="flex flex-col gap-3">
      <Field label={intl.formatMessage(bm.stepName)} error={nameError}>
        {(p) => (
          <Input
            {...p}
            dir="auto"
            value={step.name ?? ''}
            onChange={(e) => {
              onCommand({ kind: 'set', id: step.id, patch: { name: e.target.value } })
            }}
          />
        )}
      </Field>
      <StepDetails step={step} at={at} labels={labels} problems={own} onLabel={onLabel} onCommand={onCommand} />
      {step.type === 'branch' ? (
        <BranchEditor body={body} step={step} onCommand={onCommand} />
      ) : (
        <TargetSelect
          body={body}
          self={step.id}
          value={step.next}
          label={intl.formatMessage(bm.leadsTo)}
          onChange={connect({ kind: 'next', step: step.id })}
        />
      )}
      {listed.length > 0 ? (
        <section
          aria-label={intl.formatMessage(bmv.stepProblems, { name: stepName(step) })}
          className="flex flex-col gap-1"
        >
          {listed.map((problem) => (
            <FieldError key={`${problem.field}:${problem.code}`}>{problem.message}</FieldError>
          ))}
        </section>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-3">
        <AddStep body={body} after={step.id} label={intl.formatMessage(bm.addAfter)} onCommand={onCommand} />
        <Button
          variant="outline"
          onClick={() => {
            setConfirming(true)
          }}
        >
          <Trash2 aria-hidden="true" />
          {intl.formatMessage(bm.remove)}
        </Button>
      </div>
      <AlertDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={intl.formatMessage(bmv.removeTitle, { name: stepName(step) })}
        description={intl.formatMessage(pm.removeDescription)}
        confirmLabel={intl.formatMessage(bm.removeConfirm)}
        cancelLabel={intl.formatMessage(bm.cancel)}
        destructive
        onConfirm={() => {
          onCommand({ kind: 'remove', id: step.id })
        }}
      />
    </div>
  )
}

/** A branch's conditions in order, each with where it leads, then `otherwise` (raw CEL here; T4 adds the simple form). */
function BranchEditor({
  body,
  step,
  onCommand,
}: {
  body: DefinitionBody
  step: StepJson
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const branches = step.branches ?? []
  return (
    <div className="flex flex-col gap-3">
      {branches.map((b, i) => (
        <fieldset key={String(i)} className="flex flex-col gap-2 rounded-md border p-2">
          <legend className="px-1 text-sm font-medium">{intl.formatMessage(bmv.conditionN, { n: i + 1 })}</legend>
          <ConditionEditor
            text={b.when}
            onChange={(when, declare) => {
              onCommand({ kind: 'setCondition', id: step.id, index: i, when, declare })
            }}
          />
          <TargetSelect
            body={body}
            self={step.id}
            value={b.next}
            label={intl.formatMessage(bmv.leadsToN, { n: i + 1 })}
            onChange={(to) => {
              onCommand({ kind: 'connect', from: { kind: 'branch', step: step.id, index: i }, to })
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(bmv.removeCondition, { n: i + 1 })}
            disabled={branches.length === 1}
            onClick={() => {
              onCommand({ kind: 'removeBranch', id: step.id, index: i })
            }}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </fieldset>
      ))}
      <div>
        <Button
          variant="outline"
          onClick={() => {
            onCommand({ kind: 'addBranch', id: step.id, branch: { when: '', next: END } })
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(bm.addCondition)}
        </Button>
      </div>
      <TargetSelect
        body={body}
        self={step.id}
        value={step.otherwise}
        label={intl.formatMessage(bm.otherwise)}
        onChange={(to) => {
          onCommand({ kind: 'connect', from: { kind: 'otherwise', step: step.id }, to })
        }}
      />
    </div>
  )
}
