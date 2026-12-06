import type { IntlShape, MessageDescriptor } from 'react-intl'
import { statusLabels } from '@/features/memo/memo-messages'
import type { MemoStatus } from '@/features/memo/memo-status'
import { sm, smv } from './search-messages'
import { SOURCES, type Origin, type SearchParams, type Source } from './search-params'

export type Facet = 'status' | 'type' | 'unit'
export const FACETS: readonly Facet[] = ['status', 'type', 'unit']
export const facetLabels: Record<Facet, MessageDescriptor> = {
  status: sm.facetStatus,
  type: sm.facetType,
  unit: sm.facetUnit,
}
export const originLabels: Record<Origin, MessageDescriptor> = {
  native: sm.originNative,
  imported: sm.originImported,
}
export const sourceLabels: Record<Source, MessageDescriptor> = {
  metadata: sm.sourceMetadata,
  notes: sm.sourceNotes,
  documents: sm.sourceDocuments,
}

/** The name of a type or a unit by its id; a status is named by `statusLabel`. */
export type NameOf = (facet: 'type' | 'unit', id: string) => string

export function statusLabel(intl: IntlShape, status: string): string {
  return status in statusLabels ? intl.formatMessage(statusLabels[status as MemoStatus]) : status
}

function dateLabel(intl: IntlShape, date: string): string {
  return intl.formatDate(`${date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' })
}

/** One chosen filter in words ("Status: In review") and the search without it. */
export interface Chip {
  key: string
  text: string
  without: SearchParams
}

/**
 * The filters chosen in [params], each as a chip: the Search page's removable chips, the save dialog's "What is saved"
 * and a saved search's row. Search in is a chip only when it is narrowed.
 */
export function chipsOf(intl: IntlShape, params: SearchParams, nameOf: NameOf): Chip[] {
  const chips: Chip[] = []
  const chip = (key: string, name: MessageDescriptor, value: string, without: SearchParams) => {
    chips.push({ key, text: intl.formatMessage(smv.chip, { name: intl.formatMessage(name), value }), without })
  }
  for (const facet of FACETS) {
    for (const value of params[facet] ?? []) {
      const rest = params[facet]?.filter((v) => v !== value)
      chip(
        `${facet}:${value}`,
        facetLabels[facet],
        facet === 'status' ? statusLabel(intl, value) : nameOf(facet, value),
        { ...params, [facet]: rest?.length ? rest : undefined },
      )
    }
  }
  if (params.from) chip('from', sm.from, dateLabel(intl, params.from), { ...params, from: undefined })
  if (params.to) chip('to', sm.to, dateLabel(intl, params.to), { ...params, to: undefined })
  if (params.amountMin !== undefined) {
    chip('amountMin', sm.amountMin, intl.formatNumber(params.amountMin), { ...params, amountMin: undefined })
  }
  if (params.amountMax !== undefined) {
    chip('amountMax', sm.amountMax, intl.formatNumber(params.amountMax), { ...params, amountMax: undefined })
  }
  if (params.origin) {
    chip('origin', sm.origin, intl.formatMessage(originLabels[params.origin]), { ...params, origin: undefined })
  }
  if (params.in) chip('in', sm.searchIn, sourcesText(intl, params.in), { ...params, in: undefined })
  return chips
}

function sourcesText(intl: IntlShape, sources: readonly Source[]): string {
  return intl.formatList(sources.map((s) => intl.formatMessage(sourceLabels[s])))
}

/** A part of a search's summary: the words stand out, the order is quieter. */
export interface SummaryPart {
  key: string
  text: string
  look: 'words' | 'filter' | 'sort'
}

/**
 * A whole search in words, as it is saved (design §4.1): the words, where they are looked for, each filter, and the
 * order. The save dialog's "What is saved" and each row of Saved searches.
 */
export function summaryOf(intl: IntlShape, params: SearchParams, q: string, nameOf: NameOf): SummaryPart[] {
  const parts: SummaryPart[] = []
  if (q) parts.push({ key: 'q', text: intl.formatMessage(smv.words, { q }), look: 'words' })
  parts.push({
    key: 'in',
    text: intl.formatMessage(smv.sources, { sources: sourcesText(intl, params.in ?? SOURCES) }),
    look: 'filter',
  })
  for (const chip of chipsOf(intl, params, nameOf)) {
    if (chip.key !== 'in') parts.push({ key: chip.key, text: chip.text, look: 'filter' })
  }
  parts.push({
    key: 'sort',
    text: intl.formatMessage(params.sort === 'newest' ? sm.newestFirst : sm.sortRelevance),
    look: 'sort',
  })
  return parts
}
