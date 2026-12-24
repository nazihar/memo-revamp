import { defineMessages, type IntlShape } from 'react-intl'
import type { VersionProblems } from '@/components/admin/version-problems'
import { all, atMost, between, formatFormError, required, type FormError } from '@/components/ui/form'
import { bm } from './builder-messages'
import type { DefinitionBody, StepJson } from './definition'
import { stepName } from './describe'

/**
 * The builder's own checks (owner feedback 2026-12-19): nothing typed is changed or dropped. A number is kept as typed
 * and checked here on Save, then on every change once Save was pressed (VersionedEditor's `check`); each problem shows
 * under its field, by the field's JSON pointer (`/steps/3/n`), the pointer the server's problems use too.
 */
export const checkMessages = defineMessages({
  /** A duration's amount of 0 or less. */
  atLeastOne: { id: 'builder.duration.atLeastOne', defaultMessage: 'Must be 1 or more.' },
  n: { id: 'builder.parallel.field.n', defaultMessage: 'How many' },
  due: { id: 'builder.sla.field.due', defaultMessage: 'Due after' },
  before: { id: 'builder.sla.field.before', defaultMessage: 'How long before' },
  escalateAfter: { id: 'builder.sla.field.escalateAfter', defaultMessage: 'How long late' },
})

export const checkValues = defineMessages<{ reminderN: { n: number }; inStep: { step: string; field: string } }>({
  reminderN: { id: 'builder.sla.reminderN', defaultMessage: 'Reminder {n} after it is due' },
  inStep: { id: 'builder.check.inStep', defaultMessage: '{step}, {field}' },
})

/** At most this many people or groups in a parallel step (the Add button stops there), so `n` is at most this too. */
export const MAX_PARALLEL = 20
/** The longest step name the server keeps. */
export const STEP_NAME_MAX = 200

/** A duration as an amount and a unit: `P2D`, `PT4H`, `PT30M`, and as typed (`PD` while the amount is empty). */
export function splitDuration(iso: string): { amount: string; unit: 'D' | 'H' | 'M' } | undefined {
  const days = /^P(-?\d*)D$/.exec(iso)
  if (days) return { amount: days[1] ?? '', unit: 'D' }
  const time = /^PT(-?\d*)([HM])$/.exec(iso)
  return time ? { amount: time[1] ?? '', unit: time[2] as 'H' | 'M' } : undefined
}

/** An amount as typed and a unit as an ISO duration (the amount kept as it is, so nothing typed is lost). */
export function joinDuration(amount: string, unit: 'D' | 'H' | 'M'): string {
  return unit === 'D' ? `P${amount}D` : `PT${amount}${unit}`
}

/** A duration's problem: "Required." when empty, "Must be 1 or more." for an amount under 1. */
export function durationProblem(iso: string): FormError | undefined {
  const parts = splitDuration(iso)
  if (!parts) return required({ value: iso })
  if (parts.amount === '') return required({ value: '' })
  return Number(parts.amount) < 1 ? checkMessages.atLeastOne : undefined
}

function stepProblems(step: StepJson, at: string): [string, FormError | undefined][] {
  const found: [string, FormError | undefined][] = [[`${at}/name`, atMost(STEP_NAME_MAX)({ value: step.name ?? '' })]]
  if (step.type === 'parallel' && step.mode === 'n-of-m') {
    found.push([`${at}/n`, all(required, between(1, MAX_PARALLEL))({ value: step.n })])
  }
  const sla = step.sla
  if (sla) {
    found.push([`${at}/sla/due`, durationProblem(sla.due)])
    if (sla.remind?.before !== undefined) found.push([`${at}/sla/remind/before`, durationProblem(sla.remind.before)])
    sla.remind?.after?.forEach((d, j) => {
      found.push([`${at}/sla/remind/after/${String(j)}`, durationProblem(d)])
    })
    if (sla.escalate) found.push([`${at}/sla/escalate/after`, durationProblem(sla.escalate.after)])
  }
  return found
}

/** The problems of every step, by the field's pointer, in words. */
export function checkDefinition(intl: IntlShape, body: DefinitionBody | undefined): VersionProblems {
  if (!body) return {}
  const problems: Record<string, string> = {}
  body.steps.forEach((step, i) => {
    for (const [pointer, problem] of stepProblems(step, `/steps/${String(i)}`)) {
      const words = formatFormError(intl, problem)
      if (words) problems[pointer] = words
    }
  })
  return problems
}

/** "Approve the facility, How many": a checked field's name for "Fix these before saving:". */
export function checkedFieldLabel(
  intl: IntlShape,
  body: DefinitionBody | undefined,
  pointer: string,
): string | undefined {
  const match = /^\/steps\/(\d+)\/(.+)$/.exec(pointer)
  const step = match ? body?.steps[Number(match[1])] : undefined
  if (!match || !step) return undefined
  const rest = match[2] ?? ''
  const reminder = /^sla\/remind\/after\/(\d+)$/.exec(rest)
  const field = reminder
    ? intl.formatMessage(checkValues.reminderN, { n: Number(reminder[1]) + 1 })
    : rest === 'name'
      ? intl.formatMessage(bm.stepName)
      : rest === 'n'
        ? intl.formatMessage(checkMessages.n)
        : rest === 'sla/due'
          ? intl.formatMessage(checkMessages.due)
          : rest === 'sla/remind/before'
            ? intl.formatMessage(checkMessages.before)
            : rest === 'sla/escalate/after'
              ? intl.formatMessage(checkMessages.escalateAfter)
              : undefined
  return field ? intl.formatMessage(checkValues.inStep, { step: stepName(step), field }) : undefined
}
