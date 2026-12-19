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
import { createFormHook, createFormHookContexts, revalidateLogic, useSelector } from '@tanstack/react-form'
import type { AnyFormApi } from '@tanstack/react-form'
import { TriangleAlert } from 'lucide-react'
import { useCallback, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { defineMessages, useIntl, type IntlShape, type MessageDescriptor } from 'react-intl'
import { isProblem } from '@/api/http'
import { formatIsoDay } from '@/lib/day'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription, AlertTitle } from './alert'
import { Checkbox } from './checkbox'
import { ComboboxSelect, type ComboboxOption, type ComboboxSearch } from './combobox'
import { DatePicker } from './date-picker'
import { Field, type FieldControlProps } from './field'
import { FieldSizeContext, type FieldSize } from './field-size'
import { Input } from './input'
import { Label } from './label'
import { RadioField as RadioControl, type RadioFieldProps } from './radio-field'
import { SimpleSelect, type SelectOption } from './select'
import { Textarea } from './textarea'
import { TimeInput } from './time-input'

const messages = defineMessages({
  required: { id: 'form.required', defaultMessage: 'Required.' },
  between: { id: 'form.between', defaultMessage: 'Between {min, number} and {max, number}.' },
  atMost: {
    id: 'form.atMost',
    defaultMessage: '{max, plural, one {At most # character.} other {At most # characters.}}',
  },
  atLeast: {
    id: 'form.atLeast',
    defaultMessage: '{min, plural, one {At least # character.} other {At least # characters.}}',
  },
  email: { id: 'form.email', defaultMessage: 'Not an email address.' },
  webAddress: { id: 'form.webAddress', defaultMessage: 'Not a web address. Start it with https://.' },
  notBefore: { id: 'form.notBefore', defaultMessage: 'Must be on or after {date}.' },
  notAfter: { id: 'form.notAfter', defaultMessage: 'Must be on or before {date}.' },
  taken: { id: 'form.taken', defaultMessage: 'Already in use.' },
  notDone: { id: 'form.notDone', defaultMessage: 'Not done' },
  failed: { id: 'form.failed', defaultMessage: 'That did not work. Try again.' },
  cancel: { id: 'form.cancel', defaultMessage: 'Cancel' },
  discard: { id: 'form.discard', defaultMessage: 'Discard changes' },
})
export { messages as formMessages }

// ── Validators ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * What a validator returns for a field with a problem: our own sentence (already translated), or a message the kit
 * translates (what `required` and `between` return). `undefined` when the value is fine.
 */
export type FormError = string | (MessageDescriptor & { values?: Record<string, string | number | { day: string }> })

function missing(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  return false
}

/** "Required.": an empty or blank text, no choice (`''`, `null`, `undefined`), an empty list or an unticked box. */
export function required({ value }: { value: unknown }): FormError | undefined {
  return missing(value) ? messages.required : undefined
}

/** "Between 5 and 480.": a number (or a number typed as text) outside [min, max]. An empty value passes. */
export function between(min: number, max: number) {
  return ({ value }: { value: unknown }): FormError | undefined => {
    if (missing(value)) return undefined
    const n = typeof value === 'number' ? value : Number(String(value).trim())
    return Number.isFinite(n) && n >= min && n <= max ? undefined : { ...messages.between, values: { min, max } }
  }
}

/** "At most 500 characters.": a text longer than [max]. An empty value passes. */
export function atMost(max: number) {
  return ({ value }: { value: unknown }): FormError | undefined =>
    typeof value === 'string' && value.trim().length > max ? { ...messages.atMost, values: { max } } : undefined
}

/** "At least 12 characters.": a text shorter than [min]. An empty value passes (that is `required`'s). */
export function atLeast(min: number) {
  return ({ value }: { value: unknown }): FormError | undefined =>
    typeof value === 'string' && !missing(value) && value.trim().length < min
      ? { ...messages.atLeast, values: { min } }
      : undefined
}

/** One "@" with something on each side and a dot after it, no spaces. The server has the last word. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** "Not an email address.". An empty value passes. */
export function email({ value }: { value: unknown }): FormError | undefined {
  return typeof value === 'string' && !missing(value) && !EMAIL.test(value.trim()) ? messages.email : undefined
}

/** "Not a web address. Start it with https://.": anything but an https address. An empty value passes. */
export function webAddress({ value }: { value: unknown }): FormError | undefined {
  if (typeof value !== 'string' || missing(value)) return undefined
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && url.hostname.includes('.') ? undefined : messages.webAddress
  } catch {
    return messages.webAddress
  }
}

/**
 * "Must be on or after 1 Dec 2026.": a day (`YYYY-MM-DD`) before [earliest] (a day, or one read when the check runs,
 * such as the start date's field). An empty value, or no earliest day, passes.
 */
export function notBefore(earliest: string | (() => string | undefined)) {
  return ({ value }: { value: unknown }): FormError | undefined => {
    const min = typeof earliest === 'function' ? earliest() : earliest
    if (typeof value !== 'string' || missing(value) || !min) return undefined
    return value < min ? { ...messages.notBefore, values: { date: { day: min } } } : undefined
  }
}

/** "Must be on or before 31 Dec 2026.": a day after [latest]. An empty value, or no latest day, passes. */
export function notAfter(latest: string | (() => string | undefined)) {
  return ({ value }: { value: unknown }): FormError | undefined => {
    const max = typeof latest === 'function' ? latest() : latest
    if (typeof value !== 'string' || missing(value) || !max) return undefined
    return value > max ? { ...messages.notAfter, values: { date: { day: max } } } : undefined
  }
}

/** The first problem of [checks] (`[required, atMost(200)]`), for one `onDynamic` validator. */
export function all(...checks: ((field: { value: unknown }) => FormError | undefined)[]) {
  return (field: { value: unknown }): FormError | undefined => {
    for (const check of checks) {
      const problem = check(field)
      if (problem) return problem
    }
    return undefined
  }
}

export function formatFormError(intl: IntlShape, error: unknown): string | undefined {
  if (error === undefined || error === null || error === false || error === '') return undefined
  if (typeof error === 'string') return error
  if (typeof error === 'object' && 'id' in error) {
    const e = error as FormError & object
    // A day (`{ day: 'YYYY-MM-DD' }`) in the pages' own way: "1 Dec 2026".
    const values = e.values
      ? Object.fromEntries(
          Object.entries(e.values).map(([k, v]) => [k, typeof v === 'object' ? formatIsoDay(intl.locale, v.day) : v]),
        )
      : undefined
    return intl.formatMessage(e, values)
  }
  return typeof error === 'number' ? String(error) : JSON.stringify(error)
}

// ── Field parts ─────────────────────────────────────────────────────────────────────────────────────────────────────

const { fieldContext, formContext, useFieldContext } = createFormHookContexts()

/** The field of the `form.AppField` (or `form.Field`) a part is rendered in. */
export { useFieldContext }

/** The first error of the current field, translated. */
function useFieldError(): string | undefined {
  const intl = useIntl()
  const field = useFieldContext<unknown>()
  const errors = useSelector(field.store, (s): unknown[] => s.meta.errors)
  return formatFormError(intl, errors[0])
}

/** What every field part takes for its label and messages (the kit's `Field`). */
export interface FieldLook {
  label: ReactNode
  hint?: ReactNode
  /** Says the field is required (`aria-required`, no "(optional)"). The rule itself is the validator, `required`. */
  required?: boolean
  /** An optional field: "(optional)" after its label. */
  optional?: boolean
  /** Words after the label of an optional field in place of "(optional)"; prefer `optional`. */
  optionalLabel?: ReactNode
  /** On the field's box, e.g. `md:col-span-2` in a `FormGrid`. */
  className?: string
  /** `room`: 16 px text and a 44 px control (the committee room); a `large` FormDialog gives it to its fields. */
  size?: FieldSize
}

type InputProps = Omit<
  ComponentProps<'input'>,
  'id' | 'name' | 'value' | 'defaultValue' | 'onChange' | 'className' | 'children' | 'required' | 'pattern'
>

/**
 * A text field (the kit's `Input`) for a string value. Other input props (`autoComplete`, `dir`) pass
 * through to the control; `controlClassName` styles the control, `className` the field's box.
 */
function TextField({
  label,
  hint,
  required,
  optional,
  optionalLabel,
  className,
  size,
  controlClassName,
  onBlur,
  ...input
}: FieldLook & InputProps & { controlClassName?: string }) {
  const field = useFieldContext<string>()
  const error = useFieldError()
  return (
    <Field {...{ label, hint, required, optional, optionalLabel, className, size, error }}>
      {(p) => (
        <Input
          {...input}
          {...p}
          className={controlClassName}
          name={field.name}
          value={field.state.value}
          onBlur={(e) => {
            field.handleBlur()
            onBlur?.(e)
          }}
          onChange={(e) => {
            field.handleChange(e.target.value)
          }}
        />
      )}
    </Field>
  )
}

type TextareaProps = Omit<
  ComponentProps<'textarea'>,
  'id' | 'name' | 'value' | 'defaultValue' | 'onChange' | 'className' | 'children' | 'required'
>

/** A text area (the kit's `Textarea`) for a string value; `controlClassName` styles the control. */
function TextareaField({
  label,
  hint,
  required,
  optional,
  optionalLabel,
  className,
  size,
  controlClassName,
  onBlur,
  ...area
}: FieldLook & TextareaProps & { controlClassName?: string }) {
  const field = useFieldContext<string>()
  const error = useFieldError()
  return (
    <Field {...{ label, hint, required, optional, optionalLabel, className, size, error }}>
      {(p) => (
        <Textarea
          {...area}
          {...p}
          className={controlClassName}
          name={field.name}
          value={field.state.value}
          onBlur={(e) => {
            field.handleBlur()
            onBlur?.(e)
          }}
          onChange={(e) => {
            field.handleChange(e.target.value)
          }}
        />
      )}
    </Field>
  )
}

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

/**
 * Any other control (the directory picker, a native control the sweep has not reached): the kit's `Field` with this
 * field's error. `children` gets the `Field`'s props (`id`, `aria-describedby`, `aria-invalid`, `aria-required`) and
 * renders the control with `field.state.value` and `field.handleChange`.
 */
function CustomField({ children, ...look }: FieldLook & { children: (control: FieldControlProps) => ReactNode }) {
  const error = useFieldError()
  return (
    <Field {...look} error={error}>
      {children}
    </Field>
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

/** How FormDialog and FormPage hand their submit to the form (TanStack's `onSubmitMeta`). */
interface SubmitMeta {
  run?: (value: unknown) => Promise<void>
}

const noMeta: SubmitMeta = {}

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

// ── Submitting ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * What a submit returns when the change was not made: a sentence for the "Not done" alert, or field errors (by field
 * name) shown under their fields, with an optional sentence. Field errors for a field the form does not have go to the
 * alert too. Nothing (`undefined`) means it worked.
 */
export type Refusal = string | { message?: string; fields?: Record<string, string> }

/** FormDialog's and FormPage's `onSubmit`: nothing when it worked, else the refusal. */
export type SubmitAction<TValues> = (value: TValues) => Promise<Refusal | undefined> | Promise<void>

/** A thrown error as a refusal: an API problem's field errors on their fields, anything else "That did not work…". */
export function defaultRefusal(intl: IntlShape, error: unknown): Refusal {
  if (isProblem(error) && error.errors?.length) {
    return { fields: Object.fromEntries(error.errors.map((e) => [e.field, e.message])) }
  }
  return intl.formatMessage(messages.failed)
}

/** Focus the first field with an error, in the order the page shows them. */
export function focusFirstError(root: HTMLElement): boolean {
  const field = root.querySelector<HTMLElement>('[data-slot="field"][data-invalid]')
  // In a radio group, the invalid radio that is the group's Tab stop, not the first one.
  const target =
    field?.querySelector<HTMLElement>('[aria-invalid="true"]:not([tabindex="-1"])') ??
    field?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
    field?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, button, [tabindex="0"]')
  if (!target) return false
  target.focus()
  return true
}

function applyRefusal(form: AnyFormApi, refusal: Refusal): { sentences: string[]; onFields: boolean } {
  if (typeof refusal === 'string') return { sentences: [refusal], onFields: false }
  const sentences = refusal.message ? [refusal.message] : []
  let onFields = false
  for (const [name, message] of Object.entries(refusal.fields ?? {})) {
    if (form.fieldInfo[name]?.instance) {
      form.setFieldMeta(name, (meta) => ({ ...meta, errorMap: { ...meta.errorMap, onServer: message } }))
      onFields = true
    } else {
      sentences.push(message)
    }
  }
  return { sentences, onFields }
}

/**
 * The submit FormDialog and FormPage share. `submit(action)` validates the form; when every field is fine it runs
 * `action(values)` and shows its refusal (or the thrown error through `problemMessage`, else `defaultRefusal`). It
 * resolves to true when the action worked. `ref` goes on the `<form>`, so focus can move to the first error.
 */
export function useFormSubmit<TValues>(form: AppForm<TValues>, problemMessage?: (error: unknown) => Refusal) {
  const intl = useIntl()
  const ref = useRef<HTMLFormElement>(null)
  const [notDone, setNotDone] = useState<string[]>([])
  const [focusRequest, setFocusRequest] = useState(0)
  const busy = useSelector(form.store, (s) => s.isSubmitting)

  // After the render that shows the errors.
  useEffect(() => {
    if (focusRequest && ref.current) focusFirstError(ref.current)
  }, [focusRequest])

  const submit = useCallback(
    async (action: SubmitAction<TValues>): Promise<boolean> => {
      if (form.state.isSubmitting) return false
      setNotDone([])
      // The server's field errors from the last try go now: TanStack keeps an `onServer` error until the field
      // changes, which would leave a field without validators invalid and stop this submit (E02 T6a).
      for (const name of Object.keys(form.fieldInfo)) {
        if (form.getFieldMeta(name as never)?.errorMap.onServer !== undefined) {
          form.setFieldMeta(name as never, (meta) => ({ ...meta, errorMap: { ...meta.errorMap, onServer: undefined } }))
        }
      }
      const outcome: { ran: boolean; refusal?: Refusal } = { ran: false }
      await form.handleSubmit({
        run: async (value) => {
          outcome.ran = true
          try {
            outcome.refusal = (await action(value as TValues)) ?? undefined
          } catch (error) {
            outcome.refusal = problemMessage ? problemMessage(error) : defaultRefusal(intl, error)
          }
        },
      })
      if (!outcome.ran) {
        setFocusRequest((n) => n + 1)
        return false
      }
      if (outcome.refusal === undefined) return true
      const { sentences, onFields } = applyRefusal(form, outcome.refusal)
      setNotDone(sentences)
      if (onFields) setFocusRequest((n) => n + 1)
      return false
    },
    [form, intl, problemMessage],
  )

  return { ref, submit, busy, notDone }
}

/** The "Not done" alert above a form's buttons (Rules §6 and §9): read out as it appears, never a passing toast. */
export function FormRefusal({ sentences, large = false }: { sentences: readonly string[]; large?: boolean }) {
  const intl = useIntl()
  if (!sentences.length) return null
  return (
    <Alert variant="destructive" className={cn(large && 'text-base')}>
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>{intl.formatMessage(messages.notDone)}</AlertTitle>
      <AlertDescription className={cn(large && 'text-base')}>
        {sentences.length === 1 ? (
          sentences[0]
        ) : (
          <ul className="list-disc ps-5">
            {sentences.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  )
}
