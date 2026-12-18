// The committee room's form parts on the kit's forms (redesign E02 T6c, ui/form): a text area and a one-line field at
// the room's 16 px, each inside a `form.AppField`, so the field's error shows under it and a failed submit puts focus
// on it (`data-slot="field"` with `data-invalid`, as the kit's `Field`). The radio sets are the kit's
// `field.RadioField` (E02 T7).
import { useSelector } from '@tanstack/react-form'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Field } from '@/components/ui/field'
import { formatFormError, useFieldContext } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/** The first error of the current field, translated. */
function useError(): string | undefined {
  const intl = useIntl()
  const field = useFieldContext<unknown>()
  const errors = useSelector(field.store, (s): unknown[] => s.meta.errors)
  return formatFormError(intl, errors[0])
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
          className={cn(
            'field-sizing-content touch:text-base',
            rows >= 4 ? 'min-h-24' : rows > 2 ? 'min-h-20' : 'min-h-16',
          )}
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
          className="touch:text-base"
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
