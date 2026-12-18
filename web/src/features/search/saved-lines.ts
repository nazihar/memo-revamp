import type { IntlShape } from 'react-intl'
import type { SavedSearchView } from '@/api/generated/types.gen'
import { criteriaLine, type NameOf } from './search-chips'
import { sm, smv } from './search-messages'
import { locationOf } from './search-params'

/** Newest first (design §4.1): by when each was saved, in the browser. */
export function newestFirst(items: readonly SavedSearchView[]): SavedSearchView[] {
  return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** The names of a saved search's types and units as they are now (E06-d); one no longer known says so. */
export function namesOf(intl: IntlShape, saved: SavedSearchView): NameOf {
  const types = new Map(saved.labels.types.map((l) => [l.id, l.name]))
  const units = new Map(saved.labels.units.map((l) => [l.id, l.name]))
  return (facet, id) =>
    facet === 'type'
      ? (types.get(id) ?? intl.formatMessage(sm.typeGone))
      : (units.get(id) ?? intl.formatMessage(sm.unitGone))
}

/**
 * A saved search as one plain line (2026-12-15): its words in quotes, then only what differs from a plain search
 * (`criteriaLine`). The Saved searches rows and the Search page's start view.
 */
export function savedLine(intl: IntlShape, saved: SavedSearchView): { words: string; rest: string[] } {
  const target = locationOf(saved.criteria)
  return {
    words: intl.formatMessage(smv.words, { q: saved.criteria.q ?? '' }),
    rest: criteriaLine(intl, target.search, namesOf(intl, saved)),
  }
}
