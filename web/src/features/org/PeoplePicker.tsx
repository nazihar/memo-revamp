import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { searchDirectoryOptions } from '@/api/generated/@tanstack/react-query.gen'
import { ComboboxSelect, type ComboboxOption } from '@/components/ui/combobox'

const m = defineMessages({
  hint: { id: 'picker.hint', defaultMessage: 'Type at least two letters of a name or title.' },
  none: { id: 'picker.none', defaultMessage: 'Nobody found.' },
  searching: { id: 'picker.searching', defaultMessage: 'Searching…' },
  failed: { id: 'picker.failed', defaultMessage: 'Search failed. Try again.' },
  vacant: { id: 'picker.vacant', defaultMessage: 'Vacant' },
  searchUsers: { id: 'picker.search.user', defaultMessage: 'Search people' },
  searchPositions: { id: 'picker.search.position', defaultMessage: 'Search positions' },
  searchUnits: { id: 'picker.search.unit', defaultMessage: 'Search units' },
})

export interface Picked {
  id: string
  label: string
  detail?: string
}

/** How long typing must pause before the directory is searched. */
export const SEARCH_PAUSE_MS = 250

/**
 * The directory picker (Rules §1, redesign E02 T3): a Combobox over `GET /directory/search` for people, positions or
 * units (Phase 3 E01). The trigger shows the chosen one; its popup has the search field. The directory is searched
 * after a pause in typing ([SEARCH_PAUSE_MS]); each search is its own query (the text is in the query key), so a
 * search the person has typed past is cancelled (TanStack Query aborts a query nobody watches any more) and its
 * answer never shows. On phones the popup is a bottom sheet. The choice can be cleared with the button beside it.
 */
export function PeoplePicker({
  id,
  kind,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id?: string
  kind: 'user' | 'position' | 'unit'
  value?: Picked
  onChange: (picked: Picked | undefined) => void
  invalid?: boolean
  describedBy?: string
}) {
  const intl = useIntl()
  const [text, setText] = useState('')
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
  const options: ComboboxOption[] = !ready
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
          : options.length === 0
            ? intl.formatMessage(m.none)
            : undefined

  const selected = value ? { value: value.id, label: value.label, detail: value.detail } : undefined
  return (
    <ComboboxSelect
      id={id}
      value={value?.id ?? null}
      selected={selected}
      options={typed.length < 2 ? [] : options}
      onValueChange={(_, option) => {
        onChange(option ? { id: option.value, label: option.label, detail: option.detail } : undefined)
        setText('')
        setTerm('')
      }}
      searchLabel={intl.formatMessage(
        kind === 'user' ? m.searchUsers : kind === 'position' ? m.searchPositions : m.searchUnits,
      )}
      search={{ inputValue: text, onInputValueChange: setText, status }}
      clearable
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
    />
  )
}
