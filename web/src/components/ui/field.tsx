import { useContext, useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FieldSizeContext, type FieldSize } from './field-size'
import { Label } from './label'

/** Props a control receives from [Field]: its id and the accessibility wiring for hint and error. */
export interface FieldControlProps {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
  'aria-required'?: true
}

/**
 * A labelled form field (E01 design §3): visible label, optional hint and error, wired with `aria-describedby` and
 * `aria-invalid` so screen readers announce them. The control is rendered by [children] with the props it needs.
 *
 * `hintAt="label"` puts the hint between the label and the control (the memo type's details, the `Draft` board).
 *
 * `size="room"` (or a `FieldSizeContext` of `room`, as a `large` FormDialog gives) makes the label, hint, error and the
 * kit's controls inside it 16 px text, the controls 44 px tall (`field-size.ts`).
 */
export function Field({
  label,
  hint,
  error,
  required,
  optionalLabel,
  size,
  hintAt = 'control',
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  /** Shown after the label of an optional field, e.g. "(optional)". */
  optionalLabel?: ReactNode
  size?: FieldSize
  /** Where the hint goes: under the control (the kit's default) or under the label. */
  hintAt?: 'control' | 'label'
  className?: string
  children: (control: FieldControlProps) => ReactNode
}) {
  const inherited = useContext(FieldSizeContext)
  const room = (size ?? inherited) === 'room'
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  return (
    // `data-invalid` marks a field with an error, so a form can move focus to the first one (ui/form).
    <div
      data-slot="field"
      data-invalid={error ? '' : undefined}
      data-size={room ? 'room' : undefined}
      className={cn('group/field flex flex-col gap-1.5', className)}
    >
      <Label htmlFor={id} className={cn('block', room && 'text-base')}>
        {label}
        {!required && optionalLabel ? (
          <>
            {' '}
            <span className="font-normal text-muted-foreground">{optionalLabel}</span>
          </>
        ) : null}
      </Label>
      {hint && hintAt === 'label' ? (
        <p id={hintId} className={cn('text-xs text-muted-foreground', room && 'text-sm')}>
          {hint}
        </p>
      ) : null}
      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        'aria-required': required ? true : undefined,
      })}
      {hint && hintAt === 'control' ? (
        <p id={hintId} className={cn('text-xs text-muted-foreground', room && 'text-sm')}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={cn('text-xs font-medium text-destructive', room && 'text-sm')}>
          {error}
        </p>
      ) : null}
    </div>
  )
}
