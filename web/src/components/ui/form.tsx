// The kit's forms (redesign E02 T4; design §4, Rules §6): TanStack Form (`@tanstack/react-form`) with our rhythm and
// our field parts, shared by `ui/form-dialog` (FormDialog) and `page/FormPage` (FormPage).
//
// - Validation runs on submit, then on every change once the person has submitted (`revalidateLogic`), so a message
//   goes as soon as the field is fixed. Validators are `onDynamic`.
// - One wording for every form (owner feedback 2026-12-19): an empty field says "Required." (the label says what);
//   every other problem is a short statement with a full stop and no "Please": `between`, `atMost`, `atLeast`,
//   `email`, `webAddress`, `notBefore`, `notAfter`, and `formMessages.taken` for a server's "already in use".
//   Text fields carry no `maxLength`: a limit is `atMost`, so nothing is cut short without a word.
// - An optional field says "(optional)" after its label (`optional`); a required one has no marker but `required`.
// - A submit that fails validation leaves the button enabled and moves focus to the first field with an error.
// - A refusal from the server (`Refusal`) puts its field errors under their fields and the rest in the "Not done"
//   alert above the buttons; what the person typed stays.
// - No browser validation: the <form> is `noValidate`, and no `required`, `pattern` or `min` is left for the browser.
import { createFormHook, revalidateLogic, useSelector } from '@tanstack/react-form'
import { useContext, useId, type ReactNode } from 'react'
import { Field } from './field'
import { cn } from '@/lib/utils'
import { Checkbox } from './checkbox'
import { ComboboxSelect, type ComboboxOption, type ComboboxSearch } from './combobox'
import { DatePicker } from './date-picker'
import { FieldSizeContext, type FieldSize } from './field-size'
import {
  CustomField,
  fieldContext,
  formContext,
  noMeta,
  TextareaField,
  TextField,
  useFieldContext,
  useFieldError,
  type FieldLook,
} from './form-core'
import { Label } from './label'
import { RadioField as RadioControl, type RadioFieldProps } from './radio-field'
import { SimpleSelect, type SelectOption } from './select'
import { TimeInput } from './time-input'

export * from './form-core'

/**
 * A fixed list of up to about ten (design §5) on the kit's `SimpleSelect`. The value is the chosen option's value, `''`
 * while nothing is chosen (unless `''` is an option itself, such as "All").
 */
function SelectField<V extends string>({
  options,
  placeholder,
  disabled,
  ...look
}: FieldLook & { options: readonly SelectOption<V>[]; placeholder?: string; disabled?: boolean }) {
  const field = useFieldContext<V | ''>()
  const error = useFieldError()
  const value = field.state.value
  return (
    <Field {...look} error={error}>
      {(p) => (
        <SimpleSelect<V>
          {...p}
          name={field.name}
          value={value === '' && !options.some((o) => o.value === '') ? null : (value as V)}
          onValueChange={(next) => {
            field.handleChange(next)
            field.handleBlur()
          }}
          options={options}
          placeholder={placeholder}
          disabled={disabled}
        />
      )}
    </Field>
  )
}

/**
 * The organisation's data or a long list (design §5) on the kit's `ComboboxSelect`: the value is the chosen option's
 * value, `''` while nothing is chosen (unless `''` is an option itself, such as "All" or "In general").
 * `searchLabel` names the search field in the popup ("Search units"); `selected`, `search`, `clearable` and `dir`
 * are the ComboboxSelect's.
 */
function ComboboxField({
  options,
  searchLabel,
  emptyText,
  placeholder,
  selected,
  search,
  clearable,
  disabled,
  dir,
  onChoose,
  ...look
}: FieldLook & {
  options: readonly ComboboxOption[]
  searchLabel: string
  emptyText?: ReactNode
  placeholder?: string
  selected?: ComboboxOption
  search?: ComboboxSearch
  clearable?: boolean
  disabled?: boolean
  /** The values' text direction (`ltr` for codes and time zones on an Arabic page). */
  dir?: 'ltr' | 'rtl' | 'auto'
  /** Also told the whole option (or null) when the choice changes. */
  onChoose?: (option: ComboboxOption | null) => void
}) {
  const field = useFieldContext<string>()
  const error = useFieldError()
  return (
    <Field {...look} error={error}>
      {(p) => (
        <ComboboxSelect
          {...p}
          value={field.state.value === '' && !options.some((o) => o.value === '') ? null : field.state.value}
          onValueChange={(next, option) => {
            field.handleChange(next ?? '')
            field.handleBlur()
            onChoose?.(option)
          }}
          {...{ options, searchLabel, emptyText, placeholder, selected, search, clearable, disabled, dir }}
        />
      )}
    </Field>
  )
}

/** A day on the kit's `DatePicker`: ISO `YYYY-MM-DD`, `''` for none. `min` and `max` grey out days. */
function DateField({ min, max, disabled, ...look }: FieldLook & { min?: string; max?: string; disabled?: boolean }) {
  const field = useFieldContext<string>()
  const error = useFieldError()
  return (
    <Field {...look} error={error}>
      {(p) => (
        <DatePicker
          {...p}
          value={field.state.value}
          onChange={(next) => {
            field.handleChange(next)
            field.handleBlur()
          }}
          {...{ min, max, disabled }}
        />
      )}
    </Field>
  )
}

/** A time of day on the kit's `TimeInput`: `HH:mm` on a 24-hour clock, `''` for none. */
function TimeField({ disabled, ...look }: FieldLook & { disabled?: boolean }) {
  const field = useFieldContext<string>()
  const error = useFieldError()
  return (
    <Field {...look} error={error}>
      {(p) => (
        <TimeInput
          {...p}
          name={field.name}
          value={field.state.value}
          disabled={disabled}
          onBlur={() => {
            field.handleBlur()
          }}
          onChange={(next) => {
            field.handleChange(next)
          }}
        />
      )}
    </Field>
  )
}

/**
 * 2–4 choices that stay in view (design §5) on the kit's `RadioField` (`ui/radio-field`): the value is the chosen
 * option's, `''` while none is chosen (unless `''` is an option itself, such as "Blank"). Its other props (`inline`,
 * `look`, `before`, `after`, the class names) are the RadioField's.
 */
function RadioFormField<V extends string>(
  props: Omit<RadioFieldProps<V>, 'value' | 'onValueChange' | 'error' | 'name'>,
) {
  const field = useFieldContext<V | ''>()
  const error = useFieldError()
  const value = useSelector(field.store, (s) => s.value)
  return (
    <RadioControl<V>
      {...props}
      name={field.name}
      value={value === '' && !props.options.some((o) => o.value === '') ? null : (value as V)}
      onValueChange={(next) => {
        field.handleChange(next)
        field.handleBlur()
      }}
      error={error}
    />
  )
}

/**
 * One box with its label beside it (the kit's `Checkbox`) for a boolean value. With `required` (and the `required`
 * validator) it must be ticked, as for "I have read the papers".
 */
function CheckboxField({
  label,
  hint,
  required,
  className,
  size,
  disabled,
}: Omit<FieldLook, 'optional' | 'optionalLabel'> & { disabled?: boolean }) {
  const field = useFieldContext<boolean>()
  const error = useFieldError()
  const room = useRoom(size)
  return (
    <Choices hint={hint} error={error} className={className} room={room}>
      {(describedBy) => (
        <Label className={cn('items-start font-normal', room && 'text-base')}>
          <Checkbox
            name={field.name}
            checked={field.state.value}
            onCheckedChange={(checked) => {
              field.handleChange(checked)
              field.handleBlur()
            }}
            disabled={disabled}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            aria-required={required ? true : undefined}
            className="mt-0.5"
          />
          <span>{label}</span>
        </Label>
      )}
    </Choices>
  )
}

export interface CheckboxChoice {
  value: string
  label: ReactNode
  /** Smaller lines under the label ("Privileged."). */
  detail?: ReactNode
  disabled?: boolean
}

/** A group of boxes named by `legend` (a `fieldset`) for the list of the chosen values. */
function CheckboxGroupField({
  legend,
  options,
  hint,
  className,
  size,
}: Omit<FieldLook, 'label' | 'optional' | 'optionalLabel' | 'required'> & {
  legend: ReactNode
  options: readonly CheckboxChoice[]
}) {
  const field = useFieldContext<string[]>()
  const error = useFieldError()
  const room = useRoom(size)
  const chosen = new Set(field.state.value)
  return (
    <Choices hint={hint} error={error} className={className} legend={legend} room={room}>
      {(describedBy) =>
        options.map((o) => (
          <Label key={o.value} className={cn('items-start font-normal', room && 'text-base')}>
            <Checkbox
              checked={chosen.has(o.value)}
              disabled={o.disabled}
              onCheckedChange={(checked) => {
                const next = new Set(chosen)
                if (checked) next.add(o.value)
                else next.delete(o.value)
                field.handleChange([...next])
                field.handleBlur()
              }}
              aria-describedby={describedBy}
              aria-invalid={error ? true : undefined}
              className="mt-0.5"
            />
            <span>
              {o.label}
              {o.detail ? <span className="block text-xs text-muted-foreground">{o.detail}</span> : null}
            </span>
          </Label>
        ))
      }
    </Choices>
  )
}

/** Whether a part is the room's size: its own `size`, else the one around it (a `large` FormDialog). */
function useRoom(size: FieldSize | undefined): boolean {
  const inherited = useContext(FieldSizeContext)
  return (size ?? inherited) === 'room'
}

/** The box of a checkbox field or group: the hint and the error under the boxes, wired like `Field`'s. */
function Choices({
  legend,
  hint,
  error,
  className,
  room = false,
  children,
}: {
  legend?: ReactNode
  hint?: ReactNode
  error?: string
  className?: string
  room?: boolean
  children: (describedBy: string | undefined) => ReactNode
}) {
  const base = useId()
  const hintId = hint ? `${base}-hint` : undefined
  const errorId = error ? `${base}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const body = (
    <>
      {children(describedBy)}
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
    </>
  )
  const props = { 'data-slot': 'field', 'data-invalid': error ? '' : undefined }
  return legend ? (
    <fieldset {...props} className={cn('flex flex-col gap-2', className)}>
      <legend className={cn('mb-1 text-sm font-medium', room && 'text-base')}>{legend}</legend>
      {body}
    </fieldset>
  ) : (
    <div {...props} className={cn('flex flex-col gap-1.5', className)}>
      {body}
    </div>
  )
}

const { useAppForm: useTanStackForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
    TextareaField,
    SelectField,
    ComboboxField,
    DateField,
    TimeField,
    RadioField: RadioFormField,
    CheckboxField,
    CheckboxGroupField,
    CustomField,
  },
  formComponents: {},
})

/** A part of a form in its own component (TanStack's `withForm`). */
export { withForm }

/**
 * A form with the kit's validation rhythm (design §4). Give it the starting values; the submit is FormDialog's or
 * FormPage's `onSubmit`, not an option here.
 */
export function useAppForm<TValues>({ defaultValues }: { defaultValues: TValues }) {
  return useTanStackForm({
    defaultValues,
    validationLogic: revalidateLogic({ mode: 'submit', modeAfterSubmission: 'change' }),
    onSubmitMeta: noMeta,
    onSubmit: async ({ value, meta }) => {
      await meta.run?.(value)
    },
  })
}

export type AppForm<TValues> = ReturnType<typeof useAppForm<TValues>>
