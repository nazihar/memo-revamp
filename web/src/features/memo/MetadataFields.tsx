import { cn } from '@/lib/utils'
import { useId } from 'react'
import { defineMessage, defineMessages, useIntl } from 'react-intl'
import type { MemoField } from '@/api/generated/types.gen'
import { Field, FieldError } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { PeoplePicker } from '@/features/org/PeoplePicker'

const m = defineMessages({
  currency: { id: 'memo.field.currency', defaultMessage: 'Currency' },
  choose: { id: 'memo.field.choose', defaultMessage: 'Choose…' },
  searchChoices: { id: 'memo.field.searchChoices', defaultMessage: 'Search the choices' },
  noChoices: { id: 'memo.field.noChoices', defaultMessage: 'No choices found.' },
  searchCurrencies: { id: 'memo.field.searchCurrencies', defaultMessage: 'Search currencies' },
  noCurrencies: { id: 'memo.field.noCurrencies', defaultMessage: 'No currencies found.' },
})

/** The kit's "(optional)" (ui/field), for a group of choices, which names itself with a legend, not a `Field`. */
const optionalWords = defineMessage({ id: 'form.optional', defaultMessage: '(optional)' })

/** An amount as the API takes it: a decimal string and an ISO 4217 currency. */
export interface AmountValue {
  value: string
  currency: string
}

/** A field's value as the form holds it (and the API takes it): text, a decimal string, an id, a key, keys or an amount. */
export type MetadataValue = string | string[] | AmountValue

/** Values by field key, with the names shown for picked units and people. */
export interface MetadataState {
  values: Record<string, MetadataValue | undefined>
  labels: Record<string, string>
}

/** Choices up to this many show as radio buttons; more as a list. */
const RADIO_LIMIT = 5

/**
 * The details of a memo type (ADR-0043): one control per field, in the type's order, built from the field's type and
 * rules. Used by the create form and the edit dialog, and as the live preview of the memo-type admin. Required fields are
 * checked at submit; [errors] come from the server by `metadata.<key>`.
 */
export function MetadataFields({
  fields,
  state,
  onChange,
  errors = {},
}: {
  fields: MemoField[]
  state: MetadataState
  onChange: (key: string, value: MetadataValue | undefined, label?: string) => void
  errors?: Record<string, string | undefined>
}) {
  return (
    <div className="flex flex-col gap-4">
      {fields.map((field) => (
        <MetadataControl
          key={field.key}
          field={field}
          value={state.values[field.key]}
          label={state.labels[field.key]}
          error={errors[`metadata.${field.key}`]}
          onChange={(value, label) => {
            onChange(field.key, value, label)
          }}
        />
      ))}
    </div>
  )
}

/** One field of a memo type's details (the form pages render each in its own form field). */
export function MetadataControl({
  field,
  value,
  label,
  error,
  onChange,
}: {
  field: MemoField
  value: MetadataValue | undefined
  label?: string
  error?: string
  onChange: (value: MetadataValue | undefined, label?: string) => void
}) {
  const intl = useIntl()
  const groupId = useId()
  const choices = field.rules.choices ?? []
  const text = typeof value === 'string' ? value : ''

  if (field.type === 'MULTI_CHOICE' || (field.type === 'CHOICE' && choices.length <= RADIO_LIMIT)) {
    const multiple = field.type === 'MULTI_CHOICE'
    const picked = multiple ? (Array.isArray(value) ? value : []) : [text]
    // The hint and the error describe each control, which turns red with the error (owner feedback 2026-12-19).
    const describedBy =
      [field.help ? `${groupId}-hint` : '', error ? `${groupId}-error` : ''].join(' ').trim() || undefined
    const invalid = error ? true : undefined
    return (
      <fieldset
        // Marked as the kit's fields are, so a form moves focus here when this field has an error.
        data-slot="field"
        data-invalid={error ? '' : undefined}
        className="flex flex-col gap-1.5"
      >
        <legend id={`${groupId}-legend`} className="text-sm font-medium">
          {field.label}
          {/* As every form here: optional fields say so, required ones carry no mark. */}
          {field.required ? null : (
            <span className="font-normal text-muted-foreground"> {intl.formatMessage(optionalWords)}</span>
          )}
        </legend>
        {field.help ? (
          <p id={`${groupId}-hint`} className="text-xs text-muted-foreground">
            {field.help}
          </p>
        ) : null}
        {multiple ? (
          choices.map((choice) => (
            <label key={choice.key} className="flex items-center gap-2 py-1.5 text-sm">
              <Checkbox
                aria-describedby={describedBy}
                aria-invalid={invalid}
                checked={picked.includes(choice.key)}
                onCheckedChange={(checked) => {
                  const next = checked ? [...picked, choice.key] : picked.filter((k) => k !== choice.key)
                  onChange(next.length ? next : undefined)
                }}
              />
              {choice.label}
            </label>
          ))
        ) : (
          <RadioGroup
            aria-labelledby={`${groupId}-legend`}
            aria-describedby={describedBy}
            aria-required={field.required ? true : undefined}
            value={text || null}
            onValueChange={(next) => {
              onChange(String(next))
            }}
            className="flex flex-wrap gap-2"
          >
            {/* Chips, side by side (the `Draft` board): the chosen one takes the primary border. */}
            {choices.map((choice) => (
              <label
                key={choice.key}
                className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border bg-background px-3 text-sm has-[[aria-invalid]]:border-destructive has-data-checked:border-primary touch:min-h-11"
              >
                <RadioGroupItem value={choice.key} aria-invalid={invalid} />
                {choice.label}
              </label>
            ))}
          </RadioGroup>
        )}
        <FieldError id={`${groupId}-error`}>{error}</FieldError>
      </fieldset>
    )
  }

  return (
    <Field
      label={field.label}
      hint={field.help ?? undefined}
      error={error}
      required={field.required}
      optional={!field.required}
      hintAt="label"
    >
      {(p) => {
        switch (field.type) {
          case 'LONG_TEXT':
            return (
              <Textarea
                {...p}
                rows={4}
                value={text}
                onChange={(e) => {
                  onChange(e.target.value || undefined)
                }}
              />
            )
          case 'NUMBER':
            return (
              <Input
                {...p}
                inputMode="decimal"
                value={text}
                onChange={(e) => {
                  onChange(e.target.value || undefined)
                }}
              />
            )
          case 'AMOUNT':
            return <AmountInput control={p} field={field} value={value} onChange={onChange} />
          case 'DATE':
            return (
              <DatePicker
                {...p}
                value={text}
                onChange={(day) => {
                  onChange(day || undefined)
                }}
              />
            )
          case 'UNIT':
          case 'PERSON':
            return (
              <PeoplePicker
                id={p.id}
                kind={field.type === 'UNIT' ? 'unit' : 'user'}
                value={text ? { id: text, label: label ?? '' } : undefined}
                invalid={p['aria-invalid']}
                describedBy={p['aria-describedby']}
                onChange={(picked) => {
                  onChange(picked?.id, picked?.label)
                }}
              />
            )
          case 'CHOICE':
            return (
              // More than five choices, set by the memo type: a Combobox (redesign E02 T3, design §5).
              <ComboboxSelect
                {...p}
                value={text || null}
                placeholder={intl.formatMessage(m.choose)}
                clearable
                onValueChange={(next) => {
                  onChange(next ?? undefined)
                }}
                options={choices.map((choice) => ({ value: choice.key, label: choice.label }))}
                searchLabel={intl.formatMessage(m.searchChoices)}
                emptyText={intl.formatMessage(m.noChoices)}
              />
            )
          default:
            return (
              <Input
                {...p}
                value={text}
                onChange={(e) => {
                  onChange(e.target.value || undefined)
                }}
              />
            )
        }
      }}
    </Field>
  )
}

function AmountInput({
  control,
  field,
  value,
  onChange,
}: {
  control: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true; 'aria-required'?: true }
  field: MemoField
  value: MetadataValue | undefined
  onChange: (value: MetadataValue | undefined) => void
}) {
  const intl = useIntl()
  const currencies = field.rules.currencies ?? []
  const amount: AmountValue =
    value && typeof value === 'object' && !Array.isArray(value) ? value : { value: '', currency: currencies[0] ?? '' }
  const set = (next: AmountValue) => {
    onChange(next.value ? next : undefined)
  }
  return (
    // The currency first, joined to the amount (the `Draft` board); the amount reads from the end, as figures do.
    <div className="flex">
      {currencies.length > 1 ? (
        <ComboboxSelect
          aria-label={intl.formatMessage(m.currency)}
          className="w-24 shrink-0 rounded-e-none"
          value={amount.currency || null}
          onValueChange={(next) => {
            if (next) set({ ...amount, currency: next })
          }}
          options={currencies.map((c) => ({ value: c, label: c }))}
          searchLabel={intl.formatMessage(m.searchCurrencies)}
          emptyText={intl.formatMessage(m.noCurrencies)}
        />
      ) : (
        <span className="inline-flex shrink-0 items-center rounded-s-md border border-e-0 border-input bg-muted px-3 text-sm text-muted-foreground">
          {amount.currency}
        </span>
      )}
      <Input
        {...control}
        inputMode="decimal"
        className={cn('min-w-0 flex-1 rounded-s-none text-end tabular-nums', currencies.length > 1 && '-ms-px')}
        value={amount.value}
        onChange={(e) => {
          set({ ...amount, value: e.target.value })
        }}
      />
    </div>
  )
}
