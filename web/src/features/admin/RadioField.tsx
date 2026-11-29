// A labelled RadioGroup for the administration pages (redesign E02 T6b): 2–4 choices that should stay in view (Rules
// §1, design §5), where the pages had a native <select>. The kit's RadioGroup takes no `Field` (a <label for> cannot
// name a group), so this gives it the same parts: a visible label naming the group, an optional hint and error
// describing it, and one labelled radio per choice. Arrow keys move and choose; Tab leaves the group.
// `RadioFormField` is the same as a field of a kit form (ui/form).
import { useSelector } from '@tanstack/react-form'
import { useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { formatFormError, useFieldContext } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

export interface RadioChoice<V extends string> {
  value: V
  label: ReactNode
  disabled?: boolean
}

export interface RadioFieldProps<V extends string> {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  value: V | null
  onValueChange: (value: V) => void
  options: readonly RadioChoice<V>[]
  disabled?: boolean
  /** The choices on one line (they wrap at narrow widths) instead of one under another. */
  inline?: boolean
  className?: string
}

export function RadioField<V extends string>({
  label,
  hint,
  error,
  required,
  value,
  onValueChange,
  options,
  disabled,
  inline = false,
  className,
}: RadioFieldProps<V>) {
  const id = useId()
  const labelId = `${id}-label`
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  return (
    // A field box like `Field`'s: `data-invalid` lets a form (ui/form) move focus to it, onto the chosen radio (the
    // group's one Tab stop), so the group itself carries no aria-invalid; the error is in its description.
    <div data-slot="field" data-invalid={error ? '' : undefined} className={cn('flex flex-col gap-1.5', className)}>
      <div id={labelId} className="text-sm leading-snug font-medium">
        {label}
      </div>
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-required={required ? true : undefined}
        value={value}
        onValueChange={(next) => {
          onValueChange(next as V)
        }}
        disabled={disabled}
        className={cn(inline ? 'flex flex-wrap gap-x-5 gap-y-2' : 'gap-2')}
      >
        {options.map((o) => (
          <Label key={o.value} className="font-normal">
            <RadioGroupItem value={o.value} disabled={o.disabled} />
            {o.label}
          </Label>
        ))}
      </RadioGroup>
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/**
 * A `RadioField` as a field of a kit form, inside `<form.AppField name="…">{() => <RadioFormField … />}</form.AppField>`:
 * its value and error are the field's, as with the kit's field parts.
 */
export function RadioFormField<V extends string>(props: Omit<RadioFieldProps<V>, 'value' | 'onValueChange' | 'error'>) {
  const intl = useIntl()
  const field = useFieldContext<V>()
  const value = useSelector(field.store, (s) => s.value)
  const errors = useSelector(field.store, (s): unknown[] => s.meta.errors)
  return (
    <RadioField
      {...props}
      value={value}
      onValueChange={(next) => {
        field.handleChange(next)
      }}
      error={formatFormError(intl, errors[0])}
    />
  )
}
