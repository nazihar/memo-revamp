// The committee room's form parts on the kit's forms (redesign E02 T6c, ui/form): a radio set under a legend and a
// text area at the room's 16 px, each inside a `form.AppField`, so the field's error shows under it and a failed submit
// puts focus on it (`data-slot="field"` with `data-invalid`, as the kit's `Field`).
import { useSelector } from '@tanstack/react-form'
import { useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Field } from '@/components/ui/field'
import { formatFormError, useFieldContext } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/** The first error of the current field, translated. */
function useError(): string | undefined {
  const intl = useIntl()
  const field = useFieldContext<unknown>()
  const errors = useSelector(field.store, (s): unknown[] => s.meta.errors)
  return formatFormError(intl, errors[0])
}

/**
 * Radio buttons under a legend (flows T2, T3, V3, X): the kit's RadioGroup, one Tab stop, the arrows move between the
 * choices. The value is the chosen option's, `''` while none is chosen. The error is said once, under the choices.
 */
export function RadioField({
  legend,
  options,
  name,
  ariaLabel,
  className,
  listClassName,
  itemClassName,
  radioClassName,
}: {
  /** Shown above the choices and naming the group; leave it out and pass `ariaLabel` when the dialog says it. */
  legend?: ReactNode
  ariaLabel?: string
  options: readonly { value: string; label: ReactNode; disabled?: boolean }[]
  /** Marks the group (`data-radio-group`) for the page's own focus rules. */
  name?: string
  className?: string
  listClassName?: string
  itemClassName?: string
  /** On each radio (`mt-1` beside a two-line label). */
  radioClassName?: string
}) {
  const field = useFieldContext<string>()
  const error = useError()
  const legendId = useId()
  const errorId = useId()
  return (
    <div data-slot="field" data-invalid={error ? '' : undefined} className={cn('flex flex-col gap-1', className)}>
      {legend ? (
        <div id={legendId} className="mb-1 text-sm font-medium">
          {legend}
        </div>
      ) : null}
      <RadioGroup
        aria-labelledby={legend ? legendId : undefined}
        aria-label={legend ? undefined : ariaLabel}
        aria-describedby={error ? errorId : undefined}
        data-radio-group={name ?? field.name}
        name={field.name}
        value={field.state.value === '' ? null : field.state.value}
        onValueChange={(next) => {
          const chosen = options.find((o) => o.value === String(next))
          if (chosen) {
            field.handleChange(chosen.value)
            field.handleBlur()
          }
        }}
        className={cn('flex flex-wrap gap-x-4 gap-y-3', listClassName)}
      >
        {options.map((o) => (
          <Label key={o.value} className={cn('cursor-pointer text-base font-normal', itemClassName)}>
            {/* The invalid mark is on the choices, so focus can go to one of them (a group cannot take focus). */}
            <RadioGroupItem
              value={o.value}
              disabled={o.disabled}
              aria-invalid={error ? true : undefined}
              className={radioClassName}
            />
            {o.label}
          </Label>
        ))}
      </RadioGroup>
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** A text area at the room's 16 px that grows with its text (`rows` lines to start). */
export function NoteField({
  label,
  hint,
  required,
  optionalLabel,
  rows = 2,
  className,
}: {
  label: ReactNode
  hint?: ReactNode
  required?: boolean
  optionalLabel?: ReactNode
  rows?: number
  className?: string
}) {
  const field = useFieldContext<string>()
  const error = useError()
  return (
    <Field {...{ label, required, optionalLabel, error }} hint={hint} className={className}>
      {(p) => (
        <Textarea
          {...p}
          name={field.name}
          dir="auto"
          rows={rows}
          className={cn('field-sizing-content text-base', rows >= 4 ? 'min-h-24' : rows > 2 ? 'min-h-20' : 'min-h-16')}
          value={field.state.value}
          onBlur={() => {
            field.handleBlur()
          }}
          onChange={(e) => {
            field.handleChange(e.target.value)
          }}
        />
      )}
    </Field>
  )
}

/** A one-line text field at the room's 16 px. */
export function LineField({
  label,
  hint,
  optionalLabel,
}: {
  label: ReactNode
  hint?: ReactNode
  optionalLabel?: ReactNode
}) {
  const field = useFieldContext<string>()
  const error = useError()
  return (
    <Field {...{ label, hint, optionalLabel, error }}>
      {(p) => (
        <Input
          {...p}
          name={field.name}
          dir="auto"
          className="text-base"
          value={field.state.value}
          onBlur={() => {
            field.handleBlur()
          }}
          onChange={(e) => {
            field.handleChange(e.target.value)
          }}
        />
      )}
    </Field>
  )
}
