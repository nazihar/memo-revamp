import { useSelector } from '@tanstack/react-form'
import { ArrowDown, ArrowUp, Pencil, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { MemoField } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { MetadataFields, type MetadataState } from '@/features/memo/MetadataFields'
import { tm, tmv } from './messages'

const TYPES: MemoField['type'][] = [
  'TEXT',
  'LONG_TEXT',
  'NUMBER',
  'AMOUNT',
  'DATE',
  'UNIT',
  'PERSON',
  'CHOICE',
  'MULTI_CHOICE',
]
const SEPARATOR = ' · '
const ATTRIBUTABLE = new Set<MemoField['type']>(['TEXT', 'NUMBER', 'AMOUNT', 'DATE', 'UNIT', 'PERSON', 'CHOICE'])

/**
 * The Form tab (design E01 §10 flow A4): the fields in order, moved with buttons (no dragging), each edited in a dialog,
 * beside a live preview of the form authors will fill in. Read-only unless the version is a draft ([onChange] set).
 */
export function FieldsTab({
  fields,
  onChange,
  errors,
}: {
  fields: MemoField[]
  onChange?: (fields: MemoField[]) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const [editing, setEditing] = useState<number | 'new'>()
  const [preview, setPreview] = useState<MetadataState>({ values: {}, labels: {} })
  const move = (from: number, to: number) => {
    const next = [...fields]
    const [item] = next.splice(from, 1)
    if (item) next.splice(to, 0, item)
    onChange?.(next)
  }
  const describe = (field: MemoField) =>
    [
      intl.formatMessage(tm[field.type]),
      field.key,
      field.required ? intl.formatMessage(tm.fieldRequired) : undefined,
      field.attribute ? intl.formatMessage(tm.fieldAttribute) : undefined,
    ]
      .filter(Boolean)
      .join(SEPARATOR)
  const fieldErrors = fields.map((_, i) =>
    Object.entries(errors)
      .filter(([k]) => k.startsWith(`fields/${String(i)}/`))
      .map(([, v]) => v),
  )

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="fields-title" className="flex flex-col gap-3">
        <h2 id="fields-title" className="sr-only">
          {intl.formatMessage(tm.tabForm)}
        </h2>
        <p className="text-sm text-muted-foreground">{intl.formatMessage(tm.fieldsLead)}</p>
        {errors.fields ? <p className="text-sm text-destructive">{errors.fields}</p> : null}
        {fields.length === 0 ? <p className="text-sm">{intl.formatMessage(tm.noFields)}</p> : null}
        <ol className="flex flex-col gap-2">
          {fields.map((field, i) => (
            <li key={field.key} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
              <span className="w-6 text-center text-sm text-muted-foreground">{i + 1}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{field.label}</span>
                <span className="text-xs text-muted-foreground">{describe(field)}</span>
                {fieldErrors[i]?.length ? (
                  <span className="text-xs text-destructive">{fieldErrors[i].join(' ')}</span>
                ) : null}
              </span>
              {onChange ? (
                <span className="flex gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={i === 0}
                    aria-label={intl.formatMessage(tmv.moveUp, { name: field.label })}
                    onClick={() => {
                      move(i, i - 1)
                    }}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={i === fields.length - 1}
                    aria-label={intl.formatMessage(tmv.moveDown, { name: field.label })}
                    onClick={() => {
                      move(i, i + 1)
                    }}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={intl.formatMessage(tmv.edit, { name: field.label })}
                    onClick={() => {
                      setEditing(i)
                    }}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={intl.formatMessage(tmv.remove, { name: field.label })}
                    onClick={() => {
                      onChange(fields.filter((_, j) => j !== i))
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
        {onChange ? (
          <Button
            variant="outline"
            className="self-start"
            onClick={() => {
              setEditing('new')
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(tm.addField)}
          </Button>
        ) : null}
      </section>
      <section aria-labelledby="preview-title" className="rounded-md border bg-muted/30 p-4">
        <h2 id="preview-title" className="mb-3 text-base font-semibold">
          {intl.formatMessage(tm.preview)}
        </h2>
        <MetadataFields
          fields={fields}
          state={preview}
          onChange={(key, value, label) => {
            setPreview((s) => ({
              values: { ...s.values, [key]: value },
              labels: label ? { ...s.labels, [key]: label } : s.labels,
            }))
          }}
        />
      </section>
      {editing !== undefined && onChange ? (
        <FieldDialog
          field={editing === 'new' ? undefined : fields[editing]}
          taken={fields.filter((_, j) => j !== editing).map((f) => f.key)}
          onClose={() => {
            setEditing(undefined)
          }}
          onSave={(field) => {
            onChange(editing === 'new' ? [...fields, field] : fields.map((f, j) => (j === editing ? field : f)))
            setEditing(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

/** "key = label" lines to choices and back. */
function choicesText(field?: MemoField): string {
  return (field?.rules.choices ?? []).map((c) => `${c.key} = ${c.label}`).join('\n')
}

function parseChoices(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.indexOf('=')
      return at < 0
        ? { key: line.toLowerCase(), label: line }
        : { key: line.slice(0, at).trim(), label: line.slice(at + 1).trim() }
    })
}

function decimalOrNull(text: string): number | null {
  const n = Number(text)
  return text.trim() === '' || !Number.isFinite(n) ? null : n
}

function FieldDialog({
  field,
  taken,
  onClose,
  onSave,
}: {
  field?: MemoField
  taken: string[]
  onClose: () => void
  onSave: (field: MemoField) => void
}) {
  const intl = useIntl()
  const form = useAppForm({
    defaultValues: {
      label: field?.label ?? '',
      key: field?.key ?? '',
      help: field?.help ?? '',
      type: field?.type ?? 'TEXT',
      required: field?.required ?? false,
      attribute: field?.attribute ?? false,
      inbox: field?.inbox ?? false,
      maxLength: field?.rules.maxLength == null ? '' : String(field.rules.maxLength),
      min: field?.rules.min == null ? '' : String(field.rules.min),
      max: field?.rules.max == null ? '' : String(field.rules.max),
      decimals: field?.rules.decimals == null ? '' : String(field.rules.decimals),
      currencies: (field?.rules.currencies ?? ['BDT']).join(', '),
      choices: choicesText(field),
    },
  })
  const type = useSelector(form.store, (s) => s.values.type)
  const text = type === 'TEXT' || type === 'LONG_TEXT'
  const numeric = type === 'NUMBER' || type === 'AMOUNT'
  const chosen = type === 'CHOICE' || type === 'MULTI_CHOICE'

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(field ? tm.editField : tm.addField)}
      submitLabel={intl.formatMessage(tm.saveField)}
      cancelLabel={intl.formatMessage(tm.cancel)}
      // A long form: a side sheet on desktop, a tall bottom sheet on phones (Rules §11).
      side
      onSubmit={(value) => {
        const t = value.type
        const isText = t === 'TEXT' || t === 'LONG_TEXT'
        const isNumeric = t === 'NUMBER' || t === 'AMOUNT'
        onSave({
          key: value.key,
          label: value.label.trim(),
          help: value.help.trim() || null,
          type: t,
          required: value.required,
          attribute: value.attribute && ATTRIBUTABLE.has(t),
          inbox: value.inbox,
          rules: {
            maxLength: isText ? decimalOrNull(value.maxLength) : null,
            min: isNumeric ? decimalOrNull(value.min) : null,
            max: isNumeric ? decimalOrNull(value.max) : null,
            decimals: isNumeric ? decimalOrNull(value.decimals) : null,
            currencies:
              t === 'AMOUNT'
                ? value.currencies
                    .split(',')
                    .map((c) => c.trim().toUpperCase())
                    .filter(Boolean)
                : [],
            choices: t === 'CHOICE' || t === 'MULTI_CHOICE' ? parseChoices(value.choices) : [],
          },
        })
        return Promise.resolve()
      }}
      onClose={onClose}
    >
      <form.AppField name="label" validators={{ onDynamic: required }}>
        {(f) => (
          <f.CustomField label={intl.formatMessage(tm.fieldLabel)} required>
            {(p) => (
              <Input
                {...p}
                name={f.name}
                maxLength={100}
                value={f.state.value}
                onBlur={f.handleBlur}
                onChange={(e) => {
                  const before = f.state.value
                  f.handleChange(e.target.value)
                  // A new field's key follows its label until it is edited by hand.
                  const key = form.getFieldValue('key')
                  if (!field && (key === '' || key === keyOf(before))) form.setFieldValue('key', keyOf(e.target.value))
                }}
              />
            )}
          </f.CustomField>
        )}
      </form.AppField>
      <form.AppField
        name="key"
        validators={{
          onDynamic: ({ value }) =>
            !/^[a-z][a-zA-Z0-9]{0,39}$/.test(value) || taken.includes(value)
              ? intl.formatMessage(tm.fieldKeyHint)
              : undefined,
        }}
      >
        {(f) => (
          <f.TextField
            label={intl.formatMessage(tm.fieldKey)}
            hint={intl.formatMessage(tm.fieldKeyHint)}
            required
            maxLength={40}
          />
        )}
      </form.AppField>
      <form.AppField name="type">
        {(f) => (
          <f.SelectField<MemoField['type']>
            label={intl.formatMessage(tm.fieldType)}
            options={TYPES.map((t) => ({ value: t, label: intl.formatMessage(tm[t]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="help">
        {(f) => <f.TextField label={intl.formatMessage(tm.fieldHelp)} maxLength={300} />}
      </form.AppField>
      {text ? (
        <form.AppField name="maxLength">
          {(f) => <f.TextField label={intl.formatMessage(tm.maxLength)} inputMode="numeric" className="w-28" />}
        </form.AppField>
      ) : null}
      {numeric ? (
        <div className="flex flex-wrap gap-3">
          <form.AppField name="min">
            {(f) => <f.TextField label={intl.formatMessage(tm.min)} inputMode="decimal" className="w-32" />}
          </form.AppField>
          <form.AppField name="max">
            {(f) => <f.TextField label={intl.formatMessage(tm.max)} inputMode="decimal" className="w-32" />}
          </form.AppField>
          <form.AppField name="decimals">
            {(f) => <f.TextField label={intl.formatMessage(tm.decimals)} inputMode="decimal" className="w-32" />}
          </form.AppField>
        </div>
      ) : null}
      {type === 'AMOUNT' ? (
        <form.AppField name="currencies">
          {(f) => (
            <f.TextField label={intl.formatMessage(tm.currencies)} hint={intl.formatMessage(tm.currenciesHint)} />
          )}
        </form.AppField>
      ) : null}
      {chosen ? (
        <form.AppField name="choices">
          {(f) => (
            <f.TextareaField
              label={intl.formatMessage(tm.choices)}
              hint={intl.formatMessage(tm.choicesHint)}
              rows={5}
            />
          )}
        </form.AppField>
      ) : null}
      <form.AppField name="required">
        {(f) => <f.CheckboxField label={intl.formatMessage(tm.fieldRequired)} />}
      </form.AppField>
      {ATTRIBUTABLE.has(type) ? (
        <form.AppField name="attribute">
          {(f) => <f.CheckboxField label={intl.formatMessage(tm.fieldAttribute)} />}
        </form.AppField>
      ) : null}
      <form.AppField name="inbox">{(f) => <f.CheckboxField label={intl.formatMessage(tm.fieldInbox)} />}</form.AppField>
    </FormDialog>
  )
}

/** A key from a label: its words in camel case, letters and digits only ("Facility amount" → facilityAmount). */
function keyOf(label: string): string {
  const words = label
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const key = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('')
  return /^[a-z]/.test(key) ? key.slice(0, 40) : ''
}
