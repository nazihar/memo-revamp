import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { useVersionProblems } from '@/components/admin/version-problems'
import { Field, FieldError } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { RadioField } from '@/components/ui/radio-field'
import { AssigneeEditor } from './AssigneeEditor'
import { checkMessages, checkValues, joinDuration, splitDuration } from './checks'
import type { SlaJson, StepJson } from './definition'
import type { Labels } from './describe'
import type { Command } from './edit'

const sm = defineMessages({
  has: { id: 'builder.sla.has', defaultMessage: 'This step has a deadline' },
  workingTime: {
    id: 'builder.sla.field.workingTime',
    defaultMessage: 'Count working time only (the business calendar)',
  },
  remindBefore: {
    id: 'builder.sla.field.remindBefore',
    defaultMessage: 'Remind the holder before it is due',
  },
  remindersAfter: { id: 'builder.sla.field.after', defaultMessage: 'Reminders after it is due' },
  addReminder: { id: 'builder.sla.addReminder', defaultMessage: 'Add a reminder' },
  escalation: { id: 'builder.sla.field.escalation', defaultMessage: 'When it is late' },
  escalateNone: { id: 'builder.sla.escalate.none', defaultMessage: 'Nothing more' },
  escalateNotify: { id: 'builder.sla.escalate.notifyOption', defaultMessage: 'Tell the holder’s supervisor' },
  escalateReassign: { id: 'builder.sla.escalate.reassignOption', defaultMessage: 'Move the task to someone' },
  escalateNextLevel: {
    id: 'builder.sla.escalate.nextLevelOption',
    defaultMessage: 'Move the task one level up',
  },
  escalateTo: { id: 'builder.sla.field.escalateTo', defaultMessage: 'Move it to' },
  amount: { id: 'builder.duration.amount', defaultMessage: 'Amount' },
  unit: { id: 'builder.duration.unit', defaultMessage: 'Unit' },
  unitDays: { id: 'builder.duration.unit.days', defaultMessage: 'days' },
  unitHours: { id: 'builder.duration.unit.hours', defaultMessage: 'hours' },
  unitMinutes: { id: 'builder.duration.unit.minutes', defaultMessage: 'minutes' },
  iso: { id: 'builder.duration.iso', defaultMessage: 'Duration (ISO 8601, such as P1DT4H)' },
})

const smv = defineMessages<{ removeReminder: { n: number } }>({
  removeReminder: { id: 'builder.sla.removeReminder', defaultMessage: 'Remove reminder {n}' },
})

type Unit = 'D' | 'H' | 'M'

/**
 * A duration as an amount and a unit (days, hours, minutes), or the ISO text when it combines units. The amount is kept
 * as typed (owner feedback 2026-12-19: no number is quietly changed or dropped); the problem at [pointer] from the
 * builder's checks shows under it, with the box red.
 */
function DurationInput({
  label,
  value,
  pointer,
  onChange,
}: {
  label: string
  value: string
  /** The field's JSON pointer (`/steps/3/sla/due`), for its problem. */
  pointer: string
  onChange: (iso: string) => void
}) {
  const intl = useIntl()
  const id = useId()
  const error = useVersionProblems()[pointer]
  const parts = splitDuration(value)
  if (!parts) {
    return (
      <Field label={`${label} · ${intl.formatMessage(sm.iso)}`} error={error}>
        {(p) => (
          <Input
            {...p}
            dir="ltr"
            value={value}
            onChange={(e) => {
              onChange(e.target.value)
            }}
          />
        )}
      </Field>
    )
  }
  const errorId = error ? `${id}-error` : undefined
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-1.5">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={`${id}-amount`} className="sr-only">
          {intl.formatMessage(sm.amount)}
        </label>
        <Input
          id={`${id}-amount`}
          type="number"
          inputMode="numeric"
          className="w-24"
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          value={parts.amount}
          onChange={(e) => {
            onChange(joinDuration(e.target.value.trim(), parts.unit))
          }}
        />
        <label htmlFor={`${id}-unit`} className="sr-only">
          {intl.formatMessage(sm.unit)}
        </label>
        <SimpleSelect<Unit>
          id={`${id}-unit`}
          className="w-32"
          value={parts.unit}
          onValueChange={(unit) => {
            onChange(joinDuration(parts.amount, unit))
          }}
          options={[
            { value: 'D', label: intl.formatMessage(sm.unitDays) },
            { value: 'H', label: intl.formatMessage(sm.unitHours) },
            { value: 'M', label: intl.formatMessage(sm.unitMinutes) },
          ]}
        />
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  )
}

/**
 * A step's deadline (design E05 §2, E06 §3): due after a duration, in working time unless unticked; a reminder before,
 * up to three after; and what happens when it is late. The server checks the rules (a reminder before shorter than the
 * due time, a target when reassigning). Each duration's own problem (empty, under 1) is the builder's
 * check (`checks.ts`), shown under it.
 */
export function SlaEditor({
  step,
  at,
  labels,
  onLabel,
  onCommand,
}: {
  step: StepJson
  /** The step's JSON pointer (`/steps/3`), for its fields' problems. */
  at: string
  labels: Labels
  onLabel: (id: string, label: string) => void
  onCommand: (command: Command) => void
}) {
  const intl = useIntl()
  const sla = step.sla
  const set = (next: SlaJson | undefined) => {
    onCommand({ kind: 'set', id: step.id, patch: { sla: next } })
  }
  const after = sla?.remind?.after ?? []
  const remind = (before: string | undefined, afterList: string[]) => {
    if (!sla) return
    const r = { ...(before ? { before } : {}), ...(afterList.length > 0 ? { after: afterList } : {}) }
    set({ ...sla, remind: Object.keys(r).length > 0 ? r : undefined })
  }
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border p-2">
      <legend className="px-1 text-sm font-medium">{intl.formatMessage(sm.has)}</legend>
      <label className="flex min-h-6 items-center gap-2 text-sm">
        <Checkbox
          checked={sla !== undefined}
          onCheckedChange={(checked) => {
            set(checked ? { due: 'P1D' } : undefined)
          }}
        />
        {intl.formatMessage(sm.has)}
      </label>
      {sla ? (
        <>
          <DurationInput
            label={intl.formatMessage(checkMessages.due)}
            pointer={`${at}/sla/due`}
            value={sla.due}
            onChange={(due) => {
              set({ ...sla, due })
            }}
          />
          <label className="flex min-h-6 items-center gap-2 text-sm">
            <Checkbox
              checked={sla.workingTime !== false}
              onCheckedChange={(checked) => {
                set({ ...sla, workingTime: checked ? undefined : false })
              }}
            />
            {intl.formatMessage(sm.workingTime)}
          </label>
          <label className="flex min-h-6 items-center gap-2 text-sm">
            <Checkbox
              checked={sla.remind?.before !== undefined}
              onCheckedChange={(checked) => {
                remind(checked ? 'PT4H' : undefined, after)
              }}
            />
            {intl.formatMessage(sm.remindBefore)}
          </label>
          {sla.remind?.before ? (
            <DurationInput
              label={intl.formatMessage(checkMessages.before)}
              pointer={`${at}/sla/remind/before`}
              value={sla.remind.before}
              onChange={(before) => {
                remind(before, after)
              }}
            />
          ) : null}
          <p className="text-sm font-medium">{intl.formatMessage(sm.remindersAfter)}</p>
          {after.map((d, i) => (
            <div key={String(i)} className="flex items-end gap-2">
              <DurationInput
                label={intl.formatMessage(checkValues.reminderN, { n: i + 1 })}
                pointer={`${at}/sla/remind/after/${String(i)}`}
                value={d}
                onChange={(iso) => {
                  remind(
                    sla.remind?.before,
                    after.map((x, j) => (j === i ? iso : x)),
                  )
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={intl.formatMessage(smv.removeReminder, { n: i + 1 })}
                onClick={() => {
                  remind(
                    sla.remind?.before,
                    after.filter((_, j) => j !== i),
                  )
                }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div>
            <Button
              variant="outline"
              disabled={after.length >= 3}
              onClick={() => {
                remind(sla.remind?.before, [...after, 'P1D'])
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(sm.addReminder)}
            </Button>
          </div>
          {/* Four choices that stay in view: a RadioGroup (redesign E02 T6b, design §5). */}
          <RadioField<'' | 'notify' | 'reassign' | 'nextLevel'>
            label={intl.formatMessage(sm.escalation)}
            value={sla.escalate?.action ?? ''}
            onValueChange={(action) => {
              set({
                ...sla,
                escalate: action ? { after: sla.escalate?.after ?? 'P1D', action } : undefined,
              })
            }}
            options={[
              { value: '', label: intl.formatMessage(sm.escalateNone) },
              { value: 'notify', label: intl.formatMessage(sm.escalateNotify) },
              { value: 'reassign', label: intl.formatMessage(sm.escalateReassign) },
              { value: 'nextLevel', label: intl.formatMessage(sm.escalateNextLevel) },
            ]}
          />
          {sla.escalate ? (
            <DurationInput
              label={intl.formatMessage(checkMessages.escalateAfter)}
              pointer={`${at}/sla/escalate/after`}
              value={sla.escalate.after}
              onChange={(iso) => {
                if (sla.escalate) set({ ...sla, escalate: { ...sla.escalate, after: iso } })
              }}
            />
          ) : null}
          {sla.escalate?.action === 'reassign' ? (
            <AssigneeEditor
              legend={intl.formatMessage(sm.escalateTo)}
              value={sla.escalate.to}
              labels={labels}
              onLabel={onLabel}
              onChange={(to) => {
                if (sla.escalate) set({ ...sla, escalate: { ...sla.escalate, to } })
              }}
            />
          ) : null}
        </>
      ) : null}
    </fieldset>
  )
}
