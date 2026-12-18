import { useSyncExternalStore } from 'react'

/**
 * Recent search words (flow H1), kept in memory only: search terms can be sensitive (names, account numbers), so they
 * never go to Web Storage, and they go with the page. They belong to one person, so another sign-in in the same tab
 * does not see them.
 */
const MAX_RECENT = 5
const NONE: readonly string[] = []

let recent: { owner: string; terms: readonly string[] } = { owner: '', terms: NONE }
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function rememberSearch(owner: string, term: string) {
  const clean = term.trim()
  if (!owner || !clean) return
  // Results follow the words as they are typed (2026-12-15), so "Megh" then "Meghna" is one search, not two: a term
  // that only grows or shrinks the latest one takes its place.
  const mine = recent.owner === owner ? recent.terms : NONE
  const latest = mine[0]?.toLowerCase()
  const lower = clean.toLowerCase()
  const typing = latest !== undefined && (lower.startsWith(latest) || latest.startsWith(lower))
  const earlier = (typing ? mine.slice(1) : mine).filter((t) => t !== clean)
  recent = { owner, terms: [clean, ...earlier].slice(0, MAX_RECENT) }
  listeners.forEach((l) => {
    l()
  })
}

export function forgetRecentSearches() {
  recent = { owner: '', terms: NONE }
  listeners.forEach((l) => {
    l()
  })
}

export function useRecentSearches(owner: string | undefined): readonly string[] {
  const current = useSyncExternalStore(subscribe, () => recent)
  return owner && current.owner === owner ? current.terms : NONE
}
