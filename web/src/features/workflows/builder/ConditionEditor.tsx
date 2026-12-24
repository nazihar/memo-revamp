import { Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { RadioField } from '@/components/ui/radio-field'
import {
  comparisonsFor,
  parseCondition,
  printCondition,
  type AttributeKind,
  type Comparison,
  type ConditionRow,
  type SimpleCondition,
  type Value,
} from './conditions'
import { attributeLabel, CLASSIFICATION, levelLabel, MEMO_TYPE, opLabels, useConditionNames } from './condition-words'

const cm = defineMessages({
  join: { id: 'builder.condition.join', defaultMessage: 'Holds when' },
  joinAll: { id: 'builder.condition.join.all', defaultMessage: 'all of these are true' },
  joinAny: { id: 'builder.condition.join.any', defaultMessage: 'any of these is true' },
  attribute: { id: 'builder.condition.attribute', defaultMessage: 'Compare' },
  comparison: { id: 'builder.condition.comparison', defaultMessage: 'Comparison' },
  value: { id: 'builder.condition.value', defaultMessage: 'Value' },
  valueList: { id: 'builder.condition.valueList', defaultMessage: 'Values, separated by commas' },
  addRow: { id: 'builder.condition.addRow', defaultMessage: 'Add a comparison' },
  asCel: { id: 'builder.condition.asCel', defaultMessage: 'Write it as an expression' },
  asSimple: { id: 'builder.condition.asSimple', defaultMessage: 'Use the simple form' },
  cel: { id: 'builder.condition.cel', defaultMessage: 'Condition (expression)' },
  celHint: {
    id: 'builder.condition.celHint',
    defaultMessage: 'The simple form cannot show this condition; it is kept exactly as written.',
  },
  noAttributes: {
    id: 'builder.condition.noAttributes',
    defaultMessage: 'Items of this kind have nothing a condition can compare. Write the condition as an expression.',
  },
  yes: { id: 'builder.condition.true', defaultMessage: 'Yes' },
  no: { id: 'builder.condition.false', defaultMessage: 'No' },
  searchAttributes: { id: 'builder.condition.searchAttributes', defaultMessage: 'Search' },
  chooseType: { id: 'builder.condition.chooseType', defaultMessage: 'Choose a memo type' },
  addType: { id: 'builder.condition.addType', defaultMessage: 'Add a memo type' },
  memoTypes: { id: 'builder.condition.memoTypes', defaultMessage: 'Memo types' },
  searchTypes: { id: 'builder.condition.searchTypes', defaultMessage: 'Search memo types' },
  noTypes: { id: 'builder.condition.noTypes', defaultMessage: 'No memo types found.' },
  noAttributesFound: { id: 'builder.condition.noAttributesFound', defaultMessage: 'Nothing found.' },
})

const cmv = defineMessages<{ removeRow: { n: number }; row: { n: number }; removeValue: { name: string } }>({
  removeValue: { id: 'builder.condition.removeValue', defaultMessage: 'Remove {name}' },
  removeRow: { id: 'builder.condition.removeRow', defaultMessage: 'Remove comparison {n}' },
  row: { id: 'builder.condition.row', defaultMessage: 'Comparison {n}' },
})

function defaultValue(kind: AttributeKind | undefined, op: Comparison): Value {
  if (op === 'in') return ['']
  if (kind === 'bool') return true
  if (kind === 'string') return ''
  return 0
}

/**
 * A branch condition (design E06 §3): attribute · comparison · value rows joined by "all of" or "any of", written as
 * CEL; or the CEL itself. A condition the simple form cannot read opens as CEL and is never rewritten.
 */
export function ConditionEditor({
  text,
  onChange,
}: {
  text: string
  onChange: (text: string, declare: { name: string; type: string }[]) => void
}) {
  const intl = useIntl()
  const conditionNames = useConditionNames()
  const kinds = conditionNames.attributes
  const names = Object.keys(kinds).filter((n) => comparisonsFor(kinds[n] ?? 'timestamp').length > 0)
  const parsed = parseCondition(text)
  const [mode, setMode] = useState<'simple' | 'cel'>(parsed || text.trim() === '' ? 'simple' : 'cel')
  const write = (condition: SimpleCondition) => {
    const declare = [...new Set(condition.rows.map((r) => r.attribute))].map((name) => ({
      name,
      type: kinds[name] ?? 'string',
    }))
    onChange(printCondition(condition, kinds), declare)
  }

  if (conditionNames.pending) return null
  if (mode === 'cel' || names.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <Field
          label={intl.formatMessage(cm.cel)}
          {...(parsed ? {} : { hint: intl.formatMessage(names.length === 0 ? cm.noAttributes : cm.celHint) })}
        >
          {(p) => (
            <Input
              {...p}
              dir="ltr"
              className="font-mono text-xs"
              value={text}
              onChange={(e) => {
                onChange(e.target.value, [])
              }}
            />
          )}
        </Field>
        {names.length > 0 ? (
          <div>
            <Button
              variant="outline"
              disabled={!parsed && text.trim() !== ''}
              onClick={() => {
                setMode('simple')
              }}
            >
              {intl.formatMessage(cm.asSimple)}
            </Button>
          </div>
        ) : null}
      </div>
    )
  }

  const first = names[0] ?? ''
  const condition: SimpleCondition = parsed ?? {
    join: 'all',
    rows: [
      {
        attribute: first,
        op: comparisonsFor(kinds[first] ?? 'int')[0] ?? '==',
        value: defaultValue(kinds[first], '=='),
      },
    ],
  }
  const setRow = (i: number, row: ConditionRow) => {
    write({ ...condition, rows: condition.rows.map((r, j) => (j === i ? row : r)) })
  }
  return (
    <div className="flex flex-col gap-2">
      {condition.rows.length > 1 ? (
        // Two choices that stay in view: a RadioGroup (redesign E02 T6b, design §5).
        <RadioField<'all' | 'any'>
          label={intl.formatMessage(cm.join)}
          value={condition.join}
          onValueChange={(join) => {
            write({ ...condition, join })
          }}
          options={[
            { value: 'all', label: intl.formatMessage(cm.joinAll) },
            { value: 'any', label: intl.formatMessage(cm.joinAny) },
          ]}
        />
      ) : null}
      {condition.rows.map((row, i) => {
        const kind = kinds[row.attribute]
        const ops = comparisonsFor(kind ?? 'string')
        return (
          <fieldset key={String(i)} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <legend className="sr-only">{intl.formatMessage(cmv.row, { n: i + 1 })}</legend>
            <Field label={intl.formatMessage(cm.attribute)}>
              {(p) => (
                // Every item type's attributes, a list that grows: a Combobox.
                <ComboboxSelect
                  {...p}
                  value={row.attribute}
                  onValueChange={(attribute) => {
                    if (attribute === null) return
                    const op = comparisonsFor(kinds[attribute] ?? 'string')[0] ?? '=='
                    setRow(i, { attribute, op, value: defaultValue(kinds[attribute], op) })
                  }}
                  options={[
                    ...(names.includes(row.attribute)
                      ? []
                      : [{ value: row.attribute, label: attributeLabel(intl, row.attribute) }]),
                    ...names.map((n) => ({ value: n, label: attributeLabel(intl, n) })),
                  ]}
                  searchLabel={intl.formatMessage(cm.searchAttributes)}
                  emptyText={intl.formatMessage(cm.noAttributesFound)}
                />
              )}
            </Field>
            <Field label={intl.formatMessage(cm.comparison)}>
              {(p) => (
                <SimpleSelect<Comparison>
                  {...p}
                  value={row.op}
                  onValueChange={(op) => {
                    setRow(i, {
                      ...row,
                      op,
                      value: op === 'in' || row.op === 'in' ? defaultValue(kind, op) : row.value,
                    })
                  }}
                  options={ops.map((op) => ({ value: op, label: intl.formatMessage(opLabels[op]) }))}
                />
              )}
            </Field>
            <ValueInput
              key={`${row.attribute}:${row.op}`}
              kind={kind}
              row={row}
              names={conditionNames}
              onChange={(value) => {
                setRow(i, { ...row, value })
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={intl.formatMessage(cmv.removeRow, { n: i + 1 })}
              disabled={condition.rows.length === 1}
              onClick={() => {
                write({ ...condition, rows: condition.rows.filter((_, j) => j !== i) })
              }}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </fieldset>
        )
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            const op = comparisonsFor(kinds[first] ?? 'int')[0] ?? '=='
            write({
              ...condition,
              rows: [...condition.rows, { attribute: first, op, value: defaultValue(kinds[first], op) }],
            })
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(cm.addRow)}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            if (!parsed) write(condition)
            setMode('cel')
          }}
        >
          {intl.formatMessage(cm.asCel)}
        </Button>
      </div>
    </div>
  )
}

function ValueInput({
  kind,
  row,
  names,
  onChange,
}: {
  kind: AttributeKind | undefined
  row: ConditionRow
  names: ReturnType<typeof useConditionNames>
  onChange: (value: Value) => void
}) {
  const intl = useIntl()
  if (row.attribute === MEMO_TYPE && names.types.length > 0) {
    return row.op === 'in' ? (
      <MemoTypesInput value={row.value} types={names.types} onChange={onChange} />
    ) : (
      <Field label={intl.formatMessage(cm.value)}>
        {(p) => (
          <MemoTypeSelect
            {...p}
            value={typeof row.value === 'string' ? row.value : ''}
            types={names.types}
            onChange={onChange}
          />
        )}
      </Field>
    )
  }
  if (row.attribute === CLASSIFICATION && typeof row.value === 'number' && names.levels.length > 0) {
    const ranks = names.levels.map((l) => l.rank)
    // A level the organisation no longer has stays chosen, by its place.
    const offered = ranks.includes(row.value) ? ranks : [row.value, ...ranks]
    return (
      <Field label={intl.formatMessage(cm.value)}>
        {(p) => (
          <SimpleSelect
            {...p}
            value={String(row.value)}
            onValueChange={(rank) => {
              onChange(Number(rank))
            }}
            options={offered.map((rank) => ({ value: String(rank), label: levelLabel(intl, names.labels, rank) }))}
          />
        )}
      </Field>
    )
  }
  if (row.op === 'in') return <ListInput value={row.value} onChange={onChange} />
  if (kind === 'bool') {
    return (
      <RadioField<'true' | 'false'>
        label={intl.formatMessage(cm.value)}
        inline
        value={row.value === false ? 'false' : 'true'}
        onValueChange={(next) => {
          onChange(next === 'true')
        }}
        options={[
          { value: 'true', label: intl.formatMessage(cm.yes) },
          { value: 'false', label: intl.formatMessage(cm.no) },
        ]}
      />
    )
  }
  return <ScalarInput kind={kind} value={row.value} onChange={onChange} />
}

interface NamedType {
  id: string
  name: string
}

/** A memo type by its name; the condition keeps its id. One that is gone shows as its id until another is chosen. */
function MemoTypeSelect({
  value,
  types,
  placeholder,
  onChange,
  ...field
}: {
  value: string
  types: readonly NamedType[]
  placeholder?: string
  onChange: (value: string) => void
} & Pick<
  Parameters<typeof ComboboxSelect>[0],
  'id' | 'aria-describedby' | 'aria-invalid' | 'aria-required' | 'aria-label'
>) {
  const intl = useIntl()
  return (
    <ComboboxSelect
      {...field}
      value={value === '' ? null : value}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
      options={types.map((t) => ({ value: t.id, label: t.name }))}
      {...(value === '' ? {} : { selected: { value, label: value } })}
      placeholder={placeholder ?? intl.formatMessage(cm.chooseType)}
      searchLabel={intl.formatMessage(cm.searchTypes)}
      emptyText={intl.formatMessage(cm.noTypes)}
    />
  )
}

/** Several memo types by name ("is one of"): the chosen ones, each with Remove, and a list that adds another. */
function MemoTypesInput({
  value,
  types,
  onChange,
}: {
  value: Value
  types: readonly NamedType[]
  onChange: (value: Value) => void
}) {
  const intl = useIntl()
  const chosen = (Array.isArray(value) ? value : []).map(String).filter((id) => id !== '')
  const nameOf = (id: string) => types.find((t) => t.id === id)?.name ?? id
  return (
    <Field label={intl.formatMessage(cm.memoTypes)}>
      {(p) => (
        <div className="flex flex-col gap-1.5">
          {chosen.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {chosen.map((id) => (
                <li key={id} className="flex min-h-6.5 items-center gap-1 rounded-md border bg-background ps-2 text-sm">
                  <span dir="auto">{nameOf(id)}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={intl.formatMessage(cmv.removeValue, { name: nameOf(id) })}
                    onClick={() => {
                      const rest = chosen.filter((x) => x !== id)
                      onChange(rest.length > 0 ? rest : [''])
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <MemoTypeSelect
            {...p}
            value=""
            types={types.filter((t) => !chosen.includes(t.id))}
            placeholder={intl.formatMessage(cm.addType)}
            onChange={(id) => {
              onChange([...chosen, id])
            }}
          />
        </div>
      )}
    </Field>
  )
}

/** Several words, separated by commas; what is typed is kept as typed, so a comma can be typed. */
function ListInput({ value, onChange }: { value: Value; onChange: (value: Value) => void }) {
  const intl = useIntl()
  const [draft, setDraft] = useState((Array.isArray(value) ? value : []).join(', '))
  return (
    <Field label={intl.formatMessage(cm.valueList)}>
      {(p) => (
        <Input
          {...p}
          dir="auto"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            const items = e.target.value
              .split(',')
              .map((v) => v.trim())
              .filter((v) => v !== '')
            onChange(items.length > 0 ? items : [''])
          }}
        />
      )}
    </Field>
  )
}

/**
 * A number or text value. What is typed is kept as typed, so a number can be cleared and retyped; it reaches the
 * condition once it reads as a number.
 */
function ScalarInput({
  kind,
  value,
  onChange,
}: {
  kind: AttributeKind | undefined
  value: Value
  onChange: (value: Value) => void
}) {
  const intl = useIntl()
  const [draft, setDraft] = useState(String(value))
  const numeric = kind === 'int' || kind === 'double'
  return (
    <Field label={intl.formatMessage(cm.value)}>
      {(p) => (
        <Input
          {...p}
          dir="auto"
          {...(numeric ? { type: 'number', step: kind === 'int' ? 1 : 'any' } : {})}
          value={draft}
          onChange={(e) => {
            const raw = e.target.value
            setDraft(raw)
            if (!numeric) {
              onChange(raw)
              return
            }
            const n = Number(raw)
            if (raw !== '' && !Number.isNaN(n)) onChange(kind === 'int' ? Math.trunc(n) : n)
          }}
        />
      )}
    </Field>
  )
}
