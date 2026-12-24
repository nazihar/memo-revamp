import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { searchDirectoryOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ComboboxOption } from '@/components/ui/combobox'

const m = defineMessages({
  hint: { id: 'picker.hint', defaultMessage: 'Type at least two letters of a name or title.' },
  none: { id: 'picker.none', defaultMessage: 'Nobody found.' },
  searching: { id: 'picker.searching', defaultMessage: 'Searching…' },
  failed: { id: 'picker.failed', defaultMessage: 'Search failed. Try again.' },
  vacant: { id: 'picker.vacant', defaultMessage: 'Vacant' },
})

/** How long typing must pause before the directory is searched. */
export const SEARCH_PAUSE_MS = 250

/** Someone, a position or a unit found in the directory. */
export type DirectoryKind = 'user' | 'position' | 'unit'

/**
 * The directory search behind the pickers (`GET /directory/search`, Phase 3 E01): what is found for [text] once typing
 * pauses ([SEARCH_PAUSE_MS]), and what the list says while it has nothing to show. Each search is its own query (the
 * text is in the query key), so a search the person has typed past is cancelled and its answer never shows.
 */
export function useDirectorySearch(kind: DirectoryKind, text: string) {
  const intl = useIntl()
  const [term, setTerm] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(text.trim())
    }, SEARCH_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text])

  const ready = term.length >= 2
  const search = useQuery({
    ...searchDirectoryOptions({ query: { q: term, kind: [kind], limit: 10 } }),
    enabled: ready,
  })
  const found: ComboboxOption[] = !ready
    ? []
    : kind === 'user'
      ? (search.data?.users ?? []).map((u) => ({
          value: u.person.id,
          label: u.person.displayName,
          detail: u.position ? `${u.position.title} · ${u.position.unitName}` : u.person.email,
        }))
      : kind === 'unit'
        ? (search.data?.units ?? []).map((u) => ({ value: u.id, label: u.name, detail: u.code }))
        : (search.data?.positions ?? []).map((p) => ({
            value: p.id,
            label: p.title,
            detail: `${p.unitName} · ${p.holder?.displayName ?? intl.formatMessage(m.vacant)}`,
          }))

  // What the list says while it has nothing to show: a search still waiting for the pause counts as searching.
  const typed = text.trim()
  const status =
    typed.length < 2
      ? intl.formatMessage(m.hint)
      : term !== typed || search.isPending
        ? intl.formatMessage(m.searching)
        : search.isError
          ? intl.formatMessage(m.failed)
          : found.length === 0
            ? intl.formatMessage(m.none)
            : undefined

  return { typed, status, options: typed.length < 2 ? [] : found }
}
