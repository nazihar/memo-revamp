// Branch and authority conditions in plain words (feature updates, item 20): "Amount is at least 5,000,000" and
// "Classification is at least Confidential" instead of `item.amount >= 5000000.0` and `item.classificationRank >= 2`.
import { useQuery } from '@tanstack/react-query'
import { defineMessages, type IntlShape } from 'react-intl'
import { getBuilderCatalogueOptions, listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { humanised } from '@/lib/humanised'
import { parseCondition, type AttributeKind, type ConditionRow } from './conditions'
import type { Labels } from './describe'

/** The two attributes every memo has; the others are named after the memo types' own fields. */
export const CLASSIFICATION = 'classificationRank'
export const MEMO_TYPE = 'memoTypeId'
/** An amount's companion attribute: `amountCurrency` holds the currency of `amount` (ADR-0043). */
const CURRENCY = 'Currency'

export const opLabels = defineMessages({
  '==': { id: 'builder.op.eq', defaultMessage: 'is' },
  '!=': { id: 'builder.op.ne', defaultMessage: 'is not' },
  '<': { id: 'builder.op.lt', defaultMessage: 'is less than' },
  '<=': { id: 'builder.op.le', defaultMessage: 'is at most' },
  '>': { id: 'builder.op.gt', defaultMessage: 'is more than' },
  '>=': { id: 'builder.op.ge', defaultMessage: 'is at least' },
  in: { id: 'builder.op.in', defaultMessage: 'is one of' },
})

const cw = defineMessages({
  classification: { id: 'builder.attribute.classification', defaultMessage: 'Classification' },
  memoType: { id: 'builder.attribute.memoType', defaultMessage: 'Memo type' },
  yes: { id: 'builder.condition.true', defaultMessage: 'Yes' },
  no: { id: 'builder.condition.false', defaultMessage: 'No' },
  notChosen: { id: 'builder.condition.notChosen', defaultMessage: 'not chosen yet' },
})

const cwv = defineMessages<{
  comparison: { attribute: string; op: string; value: string }
  level: { rank: number }
  amountIn: { currency: string; amount: string }
}>({
  comparison: { id: 'builder.condition.words', defaultMessage: '{attribute} {op} {value}' },
  level: { id: 'builder.condition.level', defaultMessage: 'Level {rank}' },
  amountIn: { id: 'builder.condition.amountIn', defaultMessage: '{currency} {amount}' },
})

/** An attribute's name: "Classification", "Memo type", "Facility amount". */
export function attributeLabel(intl: IntlShape, name: string): string {
  if (name === CLASSIFICATION) return intl.formatMessage(cw.classification)
  if (name === MEMO_TYPE) return intl.formatMessage(cw.memoType)
  return humanised(name)
}

const levelKey = (rank: number) => `level:${String(rank)}`

/** A classification level's name; "Level 7" when the organisation has none at that place. */
export function levelLabel(intl: IntlShape, labels: Labels, rank: number): string {
  return labels[levelKey(rank)] ?? intl.formatMessage(cwv.level, { rank })
}

function scalarText(
  intl: IntlShape,
  labels: Labels,
  attribute: string,
  value: string | number | boolean,
  currency?: string,
) {
  if (attribute === CLASSIFICATION && typeof value === 'number') return levelLabel(intl, labels, value)
  if (value === '') return intl.formatMessage(cw.notChosen)
  if (attribute === MEMO_TYPE && typeof value === 'string') return labels[value] ?? value
  if (typeof value === 'boolean') return intl.formatMessage(value ? cw.yes : cw.no)
  if (typeof value === 'string') return value
  const amount = intl.formatNumber(value, { maximumFractionDigits: 20 })
  return currency ? intl.formatMessage(cwv.amountIn, { currency, amount }) : amount
}

function rowText(intl: IntlShape, labels: Labels, row: ConditionRow, currency?: string): string {
  const value = Array.isArray(row.value)
    ? intl.formatList(
        row.value.map((v) => scalarText(intl, labels, row.attribute, v)),
        { type: 'disjunction' },
      )
    : scalarText(intl, labels, row.attribute, row.value, currency)
  return intl.formatMessage(cwv.comparison, {
    attribute: attributeLabel(intl, row.attribute),
    op: intl.formatMessage(opLabels[row.op]),
    value,
  })
}

/**
 * [text] in words, or undefined when the simple form cannot read it (it is then shown as written). An amount and its
 * currency, both required, read as one: "Amount is at least BDT 5,000,000".
 */
export function describeCondition(intl: IntlShape, labels: Labels, text: string): string | undefined {
  const condition = parseCondition(text)
  if (!condition) return undefined
  const currencies = new Map<string, string>()
  if (condition.join === 'all') {
    for (const row of condition.rows) {
      const amount = row.attribute.endsWith(CURRENCY) ? row.attribute.slice(0, -CURRENCY.length) : ''
      const priced = condition.rows.some((r) => r.attribute === amount && typeof r.value === 'number')
      if (priced && row.op === '==' && typeof row.value === 'string' && row.value !== '') {
        currencies.set(amount, row.value)
      }
    }
  }
  const parts = condition.rows
    .filter((row) => !(row.attribute.endsWith(CURRENCY) && currencies.has(row.attribute.slice(0, -CURRENCY.length))))
    .map((row) => rowText(intl, labels, row, currencies.get(row.attribute)))
  return intl.formatList(parts, { type: condition.join === 'any' ? 'disjunction' : 'conjunction' })
}

/** The names conditions need: the memo types' by id and the classification levels' by rank. */
export function useConditionNames() {
  const catalogue = useQuery(getBuilderCatalogueOptions())
  const levels = useQuery(listClassificationLevelsOptions())
  const attributes: Record<string, AttributeKind> = {}
  const labels: Labels = {}
  const types = new Map<string, string>()
  for (const subject of catalogue.data?.subjectTypes ?? []) {
    for (const a of subject.attributes) attributes[a.name] = a.type as AttributeKind
    for (const kind of subject.kinds) {
      types.set(kind.id, kind.name)
      labels[kind.id] = kind.name
    }
  }
  for (const level of levels.data ?? []) labels[levelKey(level.rank)] = level.name
  return {
    /** The attributes conditions may compare, of every item type (the validator uses all of them). */
    attributes,
    labels,
    types: [...types].map(([id, name]) => ({ id, name })),
    levels: levels.data ?? [],
    pending: catalogue.isPending,
  }
}
