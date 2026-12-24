import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { ComboboxSelect } from '@/components/ui/combobox'
import { useDirectorySearch, type DirectoryKind } from './directory-search'

const m = defineMessages({
  searchUsers: { id: 'picker.search.user', defaultMessage: 'Search people' },
  searchPositions: { id: 'picker.search.position', defaultMessage: 'Search positions' },
  searchUnits: { id: 'picker.search.unit', defaultMessage: 'Search units' },
})

export interface Picked {
  id: string
  label: string
  detail?: string
}

/**
 * The directory picker (Rules §1, redesign E02 T3): a Combobox over `GET /directory/search` for people, positions or
 * units (Phase 3 E01). The trigger shows the chosen one; its popup has the search field. The directory is searched
 * after a pause in typing (`SEARCH_PAUSE_MS`); each search is its own query (the text is in the query key), so a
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
  kind: DirectoryKind
  value?: Picked
  onChange: (picked: Picked | undefined) => void
  invalid?: boolean
  describedBy?: string
}) {
  const intl = useIntl()
  const [text, setText] = useState('')
  const { options, status } = useDirectorySearch(kind, text)

  const selected = value ? { value: value.id, label: value.label, detail: value.detail } : undefined
  return (
    <ComboboxSelect
      id={id}
      value={value?.id ?? null}
      selected={selected}
      options={options}
      onValueChange={(_, option) => {
        onChange(option ? { id: option.value, label: option.label, detail: option.detail } : undefined)
        setText('')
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
