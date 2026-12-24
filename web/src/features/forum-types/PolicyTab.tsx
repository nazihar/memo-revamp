import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { Plus } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { FORM_COLUMN, FORM_COLUMNS } from '@/components/page/widths'
import { Button } from '@/components/ui/button'
import { Field, FieldError } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { all, atMost, focusFirstError, formatFormError, formMessages, required } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ft, ftv } from './messages'
import { NumberInput } from './NumberInput'
import { ATTRIBUTE_KEY, keyFromLabel, MAX_ATTRIBUTES, type Attribute, type TypeSettings } from './settings'

/** Attributes most charters use (research §3.1), offered as ticks; their labels are written in the admin's language. */
const SUGGESTED = [
  { key: 'independent', label: ft.attributeIndependent },
  { key: 'nonExecutive', label: ft.attributeNonExecutive },
  { key: 'management', label: ft.attributeManagement },
]

/** An attribute's label: as long as the server takes (`ForumTypeChecks.MAX_LABEL`). */
const MAX_LABEL = 60

/**
 * The Policy tab (flow J3): name, description, default classification, how long records are kept, and the member
 * attributes quorum rules and the roster use. Read-only unless the version is a draft ([onChange] set). Problems come
 * from the editor's checks and the server (`errors`), each under its field.
 */
export function PolicyTab({
  settings,
  onChange,
  levels,
  errors,
}: {
  settings: TypeSettings
  onChange?: (next: Partial<TypeSettings>) => void
  levels: { id: string; name: string }[]
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const set = (next: Partial<TypeSettings>) => onChange?.(next)
  return (
    <ReadOnlyFieldset className={FORM_COLUMNS}>
      <div className={FORM_COLUMN}>
        <Field label={intl.formatMessage(ft.name)} required error={errors.name}>
          {(p) => (
            <Input
              {...p}
              value={settings.name}
              onChange={(e) => {
                set({ name: e.target.value })
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(ft.description)} optional error={errors.description}>
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              value={settings.description}
              onChange={(e) => {
                set({ description: e.target.value })
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(ft.classification)} error={errors.defaultClassificationId}>
          {(p) => (
            <ComboboxSelect
              {...p}
              className="max-w-xs"
              disabled={!onChange}
              value={settings.defaultClassificationId ?? ''}
              onValueChange={(next) => {
                set({ defaultClassificationId: next === '' ? null : next })
              }}
              options={[
                { value: '', label: intl.formatMessage(ft.lowest) },
                ...levels.map((l) => ({ value: l.id, label: l.name })),
              ]}
              searchLabel={intl.formatMessage(ft.searchClassifications)}
              emptyText={intl.formatMessage(ft.noClassifications)}
            />
          )}
        </Field>
        <Field
          label={intl.formatMessage(ft.retention)}
          hint={intl.formatMessage(ft.retentionHint)}
          optional
          error={errors['retention.years']}
        >
          {(p) => (
            <NumberInput
              {...p}
              value={settings.retentionYears}
              onChange={(retentionYears) => {
                set({ retentionYears })
              }}
            />
          )}
        </Field>
      </div>
      <div className={FORM_COLUMN}>
        <Attributes
          attributes={settings.memberAttributes}
          onChange={
            onChange
              ? (memberAttributes) => {
                  onChange({ memberAttributes })
                }
              : undefined
          }
          errors={errors}
        />
      </div>
    </ReadOnlyFieldset>
  )
}

function Attributes({
  attributes,
  onChange,
  errors,
}: {
  attributes: Attribute[]
  onChange?: (next: Attribute[]) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const id = useId()
  const [adding, setAdding] = useState(false)
  // The suggestions are for adding: a version that cannot change lists only its own attributes.
  const offered = onChange ? SUGGESTED.filter((s) => !attributes.some((a) => a.key === s.key)) : []
  const full = attributes.length >= MAX_ATTRIBUTES
  const relabel = (index: number, label: string) => {
    onChange?.(attributes.map((a, i) => (i === index ? { ...a, label } : a)))
  }
  const groupError = errors.memberAttributes
  const groupErrorId = `${id}-error`

  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={groupError ? `${id}-hint ${groupErrorId}` : `${id}-hint`}
      data-slot="field"
      data-invalid={groupError ? '' : undefined}
    >
      <legend className="text-sm font-medium">{intl.formatMessage(ft.attributes)}</legend>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {intl.formatMessage(ft.attributesHint)}
      </p>
      <ul className="flex flex-col gap-2">
        {attributes.map((a, i) => {
          const error = errors[`memberAttributes[${String(i)}].key`] ?? errors[`memberAttributes[${String(i)}].label`]
          const errorId = `${id}-row-${String(i)}-error`
          return (
            <li key={a.key} className="flex flex-col gap-1" data-slot="field" data-invalid={error ? '' : undefined}>
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox
                  checked
                  disabled={!onChange}
                  aria-label={intl.formatMessage(ftv.attributeUse, { label: a.label || a.key })}
                  onCheckedChange={() => onChange?.(attributes.filter((_, j) => j !== i))}
                />
                <Input
                  className="max-w-64"
                  aria-label={intl.formatMessage(ftv.attributeLabelOf, { key: a.key })}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  value={a.label}
                  onChange={(e) => {
                    relabel(i, e.target.value)
                  }}
                />
                <code className="text-xs text-muted-foreground">
                  {intl.formatMessage(ftv.attributeKeyShown, { key: a.key })}
                </code>
              </div>
              <FieldError id={errorId}>{error}</FieldError>
            </li>
          )
        })}
        {offered.map((s) => {
          const label = intl.formatMessage(s.label)
          return (
            <li key={s.key} className="flex flex-wrap items-center gap-3">
              <Label className="py-1 font-normal">
                <Checkbox
                  checked={false}
                  disabled={!onChange || full}
                  onCheckedChange={() => onChange?.([...attributes, { key: s.key, label }])}
                />
                {label}
              </Label>
              <code className="text-xs text-muted-foreground">
                {intl.formatMessage(ftv.attributeKeyShown, { key: s.key })}
              </code>
            </li>
          )
        })}
      </ul>
      <FieldError id={groupErrorId}>{groupError}</FieldError>
      {onChange ? (
        adding ? (
          <NewAttribute
            taken={attributes.map((a) => a.key)}
            onAdd={(attribute) => {
              onChange([...attributes, attribute])
              setAdding(false)
            }}
            onCancel={() => {
              setAdding(false)
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              disabled={full}
              onClick={() => {
                setAdding(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(ft.addAttribute)}
            </Button>
            {full ? (
              <span className="text-xs text-muted-foreground">{intl.formatMessage(ft.attributesFull)}</span>
            ) : null}
          </div>
        )
      ) : null}
    </fieldset>
  )
}

/**
 * A new attribute: its label and key, added to the draft by Add. It sits inside the page's tab, so it is no `<form>`;
 * it behaves like the kit's forms by hand (owner feedback 2026-12-19): Add checks, moves focus to the first problem
 * and stays enabled; once Add was pressed, the problems follow every change.
 */
function NewAttribute({
  taken,
  onAdd,
  onCancel,
}: {
  taken: string[]
  onAdd: (attribute: Attribute) => void
  onCancel: () => void
}) {
  const intl = useIntl()
  const box = useRef<HTMLDivElement>(null)
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')
  const [keyEdited, setKeyEdited] = useState(false)
  const [tried, setTried] = useState(false)

  const problems = (): { label?: string; key?: string } => {
    const labelProblem = formatFormError(intl, all(required, atMost(MAX_LABEL))({ value: label }))
    const keyProblem = !key.trim()
      ? formatFormError(intl, required({ value: key }))
      : !ATTRIBUTE_KEY.test(key)
        ? intl.formatMessage(ft.attributeKeyFormat)
        : taken.includes(key)
          ? intl.formatMessage(formMessages.taken)
          : undefined
    return { ...(labelProblem ? { label: labelProblem } : {}), ...(keyProblem ? { key: keyProblem } : {}) }
  }
  const errors = tried ? problems() : {}

  const add = () => {
    setTried(true)
    const found = problems()
    if (found.label || found.key) {
      // After the render that shows them.
      requestAnimationFrame(() => {
        if (box.current) focusFirstError(box.current)
      })
      return
    }
    onAdd({ key, label: label.trim() })
  }

  return (
    <div ref={box} className="flex flex-col gap-3 rounded-md border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={intl.formatMessage(ft.attributeLabel)} required error={errors.label}>
          {(p) => (
            <Input
              {...p}
              value={label}
              onChange={(e) => {
                setLabel(e.target.value)
                if (!keyEdited) setKey(keyFromLabel(e.target.value))
              }}
            />
          )}
        </Field>
        <Field
          label={intl.formatMessage(ft.attributeKey)}
          hint={intl.formatMessage(ft.attributeKeyHint)}
          required
          error={errors.key}
        >
          {(p) => (
            <Input
              {...p}
              dir="ltr"
              value={key}
              onChange={(e) => {
                setKeyEdited(true)
                setKey(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onCancel}>
          {intl.formatMessage(ft.cancel)}
        </Button>
        <Button onClick={add}>{intl.formatMessage(ft.keepAttribute)}</Button>
      </div>
    </div>
  )
}
