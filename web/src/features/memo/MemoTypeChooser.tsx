import { useId } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import type { MemoTypeOption } from '@/api/generated/types.gen'
import { Field, FieldError } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cm } from './create/create-messages'
import { mm } from './memo-messages'

const m = defineMessages({
  search: { id: 'memo.type.search', defaultMessage: 'Search memo types' },
  none: { id: 'memo.type.none', defaultMessage: 'No memo types found.' },
})

/** Up to this many types show as choices with a line each; more as a list. */
const CARD_LIMIT = 6

/**
 * The first question of a new memo (ux-review B1): its type. A few types are radio choices that say how each is
 * numbered and whether it asks for details; many are a list, labelled "Memo type" either way.
 */
export function MemoTypeChooser({
  types,
  value,
  onChange,
  error,
  required = false,
}: {
  types: MemoTypeOption[]
  value: string
  onChange: (typeId: string) => void
  error?: string
  /** Says the choice is required (`aria-required`); the rule is the form's validator. */
  required?: boolean
}) {
  const intl = useIntl()
  const id = useId()
  // What a type does, as the board's chips: its document, whether it asks for details, its numbering.
  const factsOf = (t: MemoTypeOption) =>
    [
      intl.formatMessage(t.template ? cm.factTemplate : cm.factOwnFile),
      t.hasFields ? intl.formatMessage(cm.factDetails) : null,
      intl.formatMessage(t.numberingMoment === 'ON_APPROVAL' ? cm.factOnApproval : cm.factOnSubmit),
    ].filter((fact) => fact !== null)
  if (types.length > CARD_LIMIT) {
    const chosen = types.find((t) => t.id === value)
    return (
      <Field
        label={intl.formatMessage(mm.type)}
        required={required}
        error={error}
        {...(chosen ? { hint: factsOf(chosen).join(' · ') } : {})}
      >
        {(p) => (
          // The organisation's memo types, a growing list: a Combobox (redesign E02 T3, design §5).
          <ComboboxSelect
            {...p}
            value={value || null}
            onValueChange={(next) => {
              if (next) onChange(next)
            }}
            options={types.map((t) => ({ value: t.id, label: t.name }))}
            searchLabel={intl.formatMessage(m.search)}
            emptyText={intl.formatMessage(m.none)}
          />
        )}
      </Field>
    )
  }
  const legendId = `${id}-legend`
  const errorId = `${id}-error`
  // The kit's field box (owner feedback 2026-12-19): `data-invalid` lets a form's submit move the focus here, the cards
  // turn red with their radios' `aria-invalid`, and the error sits under them in the kit's look.
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <legend id={legendId} className="mb-2 text-sm font-semibold">
        {intl.formatMessage(cm.typeQuestion)}
      </legend>
      <RadioGroup
        aria-labelledby={legendId}
        aria-describedby={error ? errorId : undefined}
        aria-required={required ? true : undefined}
        name="typeId"
        value={value || null}
        onValueChange={(next) => {
          onChange(String(next))
        }}
        className="grid gap-2 sm:grid-cols-2"
      >
        {types.map((t) => {
          const facts = factsOf(t)
          return (
            <label
              key={t.id}
              className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3.5 has-[[aria-invalid]]:border-destructive has-[[data-checked]]:border-primary has-[[data-checked]]:ring-1 has-[[data-checked]]:ring-primary"
            >
              <RadioGroupItem value={t.id} aria-invalid={error ? true : undefined} className="mt-0.5" />
              <span className="flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-medium">{t.name}</span>
                <span className="flex flex-wrap gap-1">
                  {facts.map((fact) => (
                    <span key={fact} className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                      {fact}
                    </span>
                  ))}
                </span>
              </span>
            </label>
          )
        })}
      </RadioGroup>
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  )
}
