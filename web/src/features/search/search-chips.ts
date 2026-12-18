import type { IntlShape, MessageDescriptor } from 'react-intl'
import { statusLabels } from '@/features/memo/memo-messages'
import type { MemoStatus } from '@/features/memo/memo-status'
import { sm, smv } from './search-messages'
import type { Origin, SearchParams, Source } from './search-params'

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

/** One chosen filter in words ("Status: In review"), its value alone ("In review") and the search without it. */
export interface Chip {
  key: string
  text: string
  /** What a saved search's line shows: the value alone for a status, type, unit or origin, else [text]. */
  short: string
  without: SearchParams
}

/**
 * The filters chosen in [params], each as a chip: the Search page's removable chips, the save dialog's "What is saved"
 * and a saved search's line. Found in is a chip for each place only when it is narrowed (2026-12-15).
 */
export function chipsOf(intl: IntlShape, params: SearchParams, nameOf: NameOf): Chip[] {
  const chips: Chip[] = []
  const chip = (key: string, name: MessageDescriptor, value: string, without: SearchParams, valueAlone = false) => {
    const text = intl.formatMessage(smv.chip, { name: intl.formatMessage(name), value })
    chips.push({ key, text, short: valueAlone ? value : text, without })
  }
  for (const facet of FACETS) {
    for (const value of params[facet] ?? []) {
      const rest = params[facet]?.filter((v) => v !== value)
      chip(
        `${facet}:${value}`,
        facetLabels[facet],
        facet === 'status' ? statusLabel(intl, value) : nameOf(facet, value),
        { ...params, [facet]: rest?.length ? rest : undefined },
        true,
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
    chip('origin', sm.origin, intl.formatMessage(originLabels[params.origin]), { ...params, origin: undefined }, true)
  }
  for (const source of params.in ?? []) {
    const rest = params.in?.filter((s) => s !== source)
    chip(`in:${source}`, sm.facetSource, intl.formatMessage(sourceLabels[source]), {
      ...params,
      in: rest?.length ? rest : undefined,
    })
  }
  return chips
}

/** A part of a search's summary: the words stand out, the order is quieter. */
export interface SummaryPart {
  key: string
  text: string
  look: 'words' | 'filter' | 'sort'
}

/**
 * A whole search in words, as it is saved (design §4.1): the words, each filter (Found in only when narrowed), and the
 * order. The save dialog's "What is saved".
 */
export function summaryOf(intl: IntlShape, params: SearchParams, q: string, nameOf: NameOf): SummaryPart[] {
  const parts: SummaryPart[] = []
  if (q) parts.push({ key: 'q', text: intl.formatMessage(smv.words, { q }), look: 'words' })
  for (const chip of chipsOf(intl, params, nameOf)) parts.push({ key: chip.key, text: chip.text, look: 'filter' })
  parts.push({
    key: 'sort',
    text: intl.formatMessage(params.sort === 'newest' ? sm.newestFirst : sm.sortRelevance),
    look: 'sort',
  })
  return parts
}

/**
 * A saved search's criteria after its words, as one plain line (2026-12-15, Saved searches like the Inbox): only what
 * differs from a plain search, so each filter's value, Found in when narrowed, and Newest first when sorted so.
 */
export function criteriaLine(intl: IntlShape, params: SearchParams, nameOf: NameOf): string[] {
  const parts = chipsOf(intl, params, nameOf).map((chip) => chip.short)
  if (params.sort === 'newest') parts.push(intl.formatMessage(sm.newestFirst))
  return parts
}
