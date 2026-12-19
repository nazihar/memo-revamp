// The kit's radio field (redesign E02 T7): 2–4 choices that stay in view (Rules §1, design §5), on the kit's RadioGroup.
// It folds the sweep's five local versions into one (T6a's `ChoiceRadios`, T6b's admin `RadioField`, T6c's room-sized
// declarations `RadioField`, the officer's `ChoiceGroup` and the minutes' fieldsets).
//
// A `Field` cannot name a group (a <label for> names one control), so this has the same parts its own way: a visible
// label naming the group (`aria-labelledby`; or `aria-label` when the dialog's title says it), a hint and an error
// describing it, and one labelled radio per choice. Arrow keys move and choose; Tab leaves the group.
//
// The box is a field box (`data-slot="field"`, `data-invalid`), so a kit form moves focus to it after a failed submit:
// the radios carry `aria-invalid`, and focus goes to the group's Tab stop. In a kit form use `field.RadioField`
// (ui/form), whose value and error are the field's.
import { useContext, useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FieldSizeContext, type FieldSize } from './field-size'
import { Label } from './label'
import { RadioGroup, RadioGroupItem } from './radio-group'

export interface RadioChoice<V extends string = string> {
  value: V
  label: ReactNode
  /** Smaller lines under the label. */
  detail?: ReactNode
  disabled?: boolean
}

export interface RadioFieldProps<V extends string = string> {
  /** Shown above the choices and naming the group. Leave it out and pass `aria-label` when the dialog says it. */
  label?: ReactNode
  'aria-label'?: string
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  /** Shown after the label of an optional choice, e.g. "(optional)". */
  optionalLabel?: ReactNode
  /** The chosen value; `null` (or a value no option has) while none is chosen. */
  value: V | null
  onValueChange: (value: V) => void
  options: readonly RadioChoice<V>[]
  disabled?: boolean
  /** The choices on one line (they wrap at narrow widths) instead of one under another. */
  inline?: boolean
  /** `boxed`: each choice is a bordered box that is its radio's label (the officer's dialogs). */
  look?: 'plain' | 'boxed'
  /** `room`: 16 px text for the committee room (Rules §11); a `large` FormDialog gives it to the fields inside. */
  size?: FieldSize
  /** Between the label and the choices. */
  before?: ReactNode
  /** Under the choices, above the hint and the error (a field the choice opens, such as a date). */
  after?: ReactNode
  /** More ids describing the group (a hint the page shows elsewhere). */
  describedBy?: string
  /** The form field's name; also marks the group (`data-radio-group`) for a page's own focus rules. */
  name?: string
  /** On the field's box. */
  className?: string
  /** The choices' layout, replacing the default column or row. */
  listClassName?: string
  /** On each choice's label. */
  itemClassName?: string
  /** On each radio (`mt-1` beside a two-line label). */
  radioClassName?: string
  /** On the group's label (a section heading's size). */
  labelClassName?: string
}

export function RadioField<V extends string = string>({
  label,
  'aria-label': ariaLabel,
  hint,
  error,
  required,
  optionalLabel,
  value,
  onValueChange,
  options,
  disabled,
  inline = false,
  look = 'plain',
  size,
  before,
  after,
  describedBy,
  name,
  className,
  listClassName,
  itemClassName,
  radioClassName,
  labelClassName,
}: RadioFieldProps<V>) {
  const inherited = useContext(FieldSizeContext)
  const room = (size ?? inherited) === 'room'
  const id = useId()
  const labelId = `${id}-label`
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const described = [describedBy, hintId, errorId].filter(Boolean).join(' ') || undefined
  const chosen = options.some((o) => o.value === value) ? value : null
  return (
    <div
      data-slot="field"
      data-invalid={error ? '' : undefined}
      data-size={room ? 'room' : undefined}
      className={cn('group/field flex flex-col gap-1.5', className)}
    >
      {label ? (
        <div id={labelId} className={cn('text-sm leading-snug font-medium', room && 'text-base', labelClassName)}>
          {label}
          {!required && optionalLabel ? (
            <>
              {' '}
              <span className="font-normal text-muted-foreground">{optionalLabel}</span>
            </>
          ) : null}
        </div>
      ) : null}
      {before}
      <RadioGroup
        aria-labelledby={label ? labelId : undefined}
        aria-label={label ? undefined : ariaLabel}
        aria-describedby={described}
        aria-required={required ? true : undefined}
        data-radio-group={name}
        name={name}
        value={chosen}
        onValueChange={(next) => {
          const option = options.find((o) => o.value === String(next))
          if (option) onValueChange(option.value)
        }}
        disabled={disabled}
        className={cn(
          inline ? 'flex min-h-8 w-auto flex-wrap items-center gap-x-5 gap-y-2' : 'flex flex-col gap-2',
          listClassName,
        )}
      >
        {options.map((o) => (
          <Label
            key={o.value}
            className={cn(
              'font-normal',
              (o.detail !== undefined || look === 'boxed') && 'items-start',
              room && 'text-base',
              look === 'boxed' &&
                'cursor-pointer gap-3 rounded-md border px-3 py-2 has-[[data-checked]]:border-primary has-[[aria-invalid]]:border-destructive',
              itemClassName,
            )}
          >
            <RadioGroupItem
              value={o.value}
              disabled={o.disabled}
              aria-invalid={error ? true : undefined}
              className={cn((o.detail !== undefined || look === 'boxed') && 'mt-0.5', radioClassName)}
            />
            {o.detail === undefined ? (
              <span>{o.label}</span>
            ) : (
              <span>
                {o.label}
                <span className="block text-xs text-muted-foreground">{o.detail}</span>
              </span>
            )}
          </Label>
        ))}
      </RadioGroup>
      {after}
      {hint ? (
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
