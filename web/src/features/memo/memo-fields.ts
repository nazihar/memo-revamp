import type { IntlShape } from 'react-intl'
import type { MemoDetailView, MemoField } from '@/api/generated/types.gen'
import type { MetadataState, MetadataValue } from './MetadataFields'

import { memoTitles } from './memo-messages'

export const SUBJECT_MAX = 300

/** The longest text a text field takes when its type sets no limit (the server's defaults). */
export const TEXT_MAX = 200
export const LONG_TEXT_MAX = 4000

/** The most a text detail takes: its type's limit, else the server's default; undefined for other kinds. */
export function textLimit(field: MemoField): number | undefined {
  if (field.type === 'LONG_TEXT') return field.rules.maxLength ?? LONG_TEXT_MAX
  if (field.type === 'TEXT') return field.rules.maxLength ?? TEXT_MAX
  return undefined
}

const FSI = String.fromCodePoint(0x2068)
const PDI = String.fromCodePoint(0x2069)

/**
 * A memo reference (`M-2026-00042`) set apart from the text around it (Unicode first-strong isolate), so its hyphens and
 * digits keep their order inside Arabic sentences.
 */
export function isolated(reference: string | null | undefined): string {
  return FSI + (reference ?? '') + PDI
}

/**
 * How a memo's number reads in text: the number, isolated, or "Unnumbered" while it has none (memos are numbered at
 * submit or at final approval, as their type says).
 */
export function referenceOf(intl: IntlShape, reference: string | null | undefined): string {
  return reference ? isolated(reference) : intl.formatMessage(memoTitles.unnumbered)
}

/** The values a memo request carries: the filled fields only. */
export function metadataBody(state: MetadataState): Record<string, MetadataValue> {
  return Object.fromEntries(
    Object.entries(state.values).filter((entry): entry is [string, MetadataValue] => entry[1] !== undefined),
  )
}

/** A form's starting state from a memo's details (the names of units and people come with them). */
export function metadataStateOf(details: MemoDetailView[]): MetadataState {
  return {
    values: Object.fromEntries(details.map((d) => [d.key, d.value as MetadataValue])),
    labels: Object.fromEntries(details.flatMap((d) => (d.display ? [[d.key, d.display]] : []))),
  }
}
