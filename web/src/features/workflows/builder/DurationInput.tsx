import { useId } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Field, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { joinDuration, splitDuration } from './checks'

const dm = defineMessages({
  amount: { id: 'builder.duration.amount', defaultMessage: 'Amount' },
  unit: { id: 'builder.duration.unit', defaultMessage: 'Unit' },
  unitDays: { id: 'builder.duration.unit.days', defaultMessage: 'days' },
  unitHours: { id: 'builder.duration.unit.hours', defaultMessage: 'hours' },
  unitMinutes: { id: 'builder.duration.unit.minutes', defaultMessage: 'minutes' },
  iso: { id: 'builder.duration.iso', defaultMessage: 'Duration (ISO 8601, such as P1DT4H)' },
})

type Unit = 'D' | 'H' | 'M'

/**
 * A duration as an amount and a unit (days, hours, minutes), or the ISO text when it combines units. The amount is kept
 * as typed (owner feedback 2026-12-19: no number is quietly changed or dropped); [error] shows under it, the box red.
 */
export function DurationInput({
  label,
  value,
  error,
  onChange,
}: {
  label: string
  value: string
  /** What is wrong with it, in words. */
  error?: string | undefined
  onChange: (iso: string) => void
}) {
  const intl = useIntl()
  const id = useId()
  const parts = splitDuration(value)
  if (!parts) {
    return (
      <Field label={`${label} · ${intl.formatMessage(dm.iso)}`} error={error}>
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
          {intl.formatMessage(dm.amount)}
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
          {intl.formatMessage(dm.unit)}
        </label>
        <SimpleSelect<Unit>
          id={`${id}-unit`}
          className="w-32"
          value={parts.unit}
          onValueChange={(unit) => {
            onChange(joinDuration(parts.amount, unit))
          }}
          options={[
            { value: 'D', label: intl.formatMessage(dm.unitDays) },
            { value: 'H', label: intl.formatMessage(dm.unitHours) },
            { value: 'M', label: intl.formatMessage(dm.unitMinutes) },
          ]}
        />
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  )
}
