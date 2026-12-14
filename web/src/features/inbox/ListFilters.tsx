import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { FilterButton } from '@/components/page/FilterButton'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RadioField } from '@/components/ui/radio-field'
import { usePhone } from '@/lib/use-media-query'
import { MAX_WORDS } from './inbox-params'

const messages = defineMessages<{
  filters: NoMessageValues
  filtersCount: { count: number }
  clearFilters: NoMessageValues
}>({
  filters: { id: 'inbox.filters.title', defaultMessage: 'Filters' },
  filtersCount: { id: 'inbox.filters.count', defaultMessage: 'Filters ({count, number})' },
  clearFilters: { id: 'inbox.filters.clear', defaultMessage: 'Clear filters' },
})

/** How long the words rest before the list asks the server (design §4.3). */
const DEBOUNCE_MS = 300

/** One choice of a filter: its value in the address and its words. */
export interface FilterChoice {
  value: string
  label: string
}

/** One filter of a list's toolbar: a dashed button on desktops, a section of the Filters sheet on phones. */
export interface ListFilter {
  id: string
  /** Its name: "Memo type", "Your part". */
  label: string
  /** `many`: checkboxes, any of them; `one`: one choice, and the popover closes once made. */
  kind: 'many' | 'one'
  options: readonly FilterChoice[]
  /** The chosen values; none while the filter is off. */
  value: readonly string[]
  onChange: (values: string[]) => void
  /** Said instead of the choices when there are none ("No memo types yet"). */
  none?: string
  /** At most this many chosen (`many`). */
  max?: number
  /** The popover's width. */
  className?: string
}

export interface ListFiltersProps {
  /** The toolbar's name: "Search and filter ongoing memos". */
  label: string
  /** The words shown (from the fragment). */
  words: string
  /** The field's name and its placeholder. */
  wordsLabel: string
  placeholder: string
  /** The words, after they rest for 300 ms (empty: none). */
  onWords: (q: string) => void
  filters: readonly ListFilter[]
  /** The sort button, after the filters. */
  sort?: ReactNode
  /** A filter of its own kind (Team's people picker), after the filters, and whether it is on. */
  extra?: { node: ReactNode; active: boolean }
  /** The phone sheet's button: "Show 12 memos" (the server's count of what the filters find). */
  showLabel: string
  /** Clear filters: every filter off (not the words). */
  onClear: () => void
}

/**
 * A list's toolbar (2026-12-14: every Inbox tab has search and filters; Rules: filters above the list): the words (their
 * own row on phones), then a dashed button for each filter and the sort. On phones the filters are in a bottom sheet
 * ("Filters (2)"), each choice applied at once, with "Show {n} …" and "Clear filters" at its foot.
 */
export function ListFilters({
  label,
  words,
  wordsLabel,
  placeholder,
  onWords,
  filters,
  sort,
  extra,
  showLabel,
  onClear,
}: ListFiltersProps) {
  const intl = useIntl()
  const phone = usePhone()
  const field = <WordsField words={words} label={wordsLabel} placeholder={placeholder} onWords={onWords} />
  if (phone) {
    const count = filters.filter((f) => f.value.length > 0).length + (extra?.active ? 1 : 0)
    return (
      <div role="search" aria-label={label} className="flex flex-col gap-2">
        {field}
        <div className="flex flex-wrap items-center gap-2">
          {filters.length > 0 ? (
            <FilterSheet filters={filters} count={count} showLabel={showLabel} onClear={onClear} />
          ) : null}
          {extra?.node}
          {sort}
        </div>
      </div>
    )
  }
  return (
    <div role="search" aria-label={label} className="flex flex-wrap items-center gap-2">
      {field}
      {filters.map((filter) => (
        <FilterButton
          key={filter.id}
          label={filter.label}
          value={filter.options.filter((o) => filter.value.includes(o.value)).map((o) => o.label)}
          onClear={() => {
            filter.onChange([])
          }}
          className={filter.className}
        >
          {(close) => (
            <Choices
              filter={filter}
              onChange={(values) => {
                filter.onChange(values)
                if (filter.kind === 'one') close()
              }}
            />
          )}
        </FilterButton>
      ))}
      {extra?.node}
      {sort}
      {extra?.active || filters.some((f) => f.value.length > 0) ? (
        <Button variant="ghost" size="sm" onClick={onClear}>
          {intl.formatMessage(messages.clearFilters)}
        </Button>
      ) : null}
    </div>
  )
}

/**
 * The words the list filters by, sent once they rest for 300 ms. Words set from outside (back and forward, a link,
 * Clear filters) replace what the field holds.
 */
export function WordsField({
  words,
  label,
  placeholder,
  onWords,
}: {
  words: string
  label: string
  placeholder: string
  onWords: (q: string) => void
}) {
  const [text, setText] = useState(words)
  const [seen, setSeen] = useState(words)
  if (words !== seen) {
    setSeen(words)
    if (words !== text.trim()) setText(words)
  }
  const send = useEffectEvent((q: string) => {
    onWords(q)
  })
  useEffect(() => {
    const clean = text.trim()
    if (clean === words) return
    const timer = setTimeout(() => {
      send(clean)
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text, words])
  return (
    <Input
      type="search"
      aria-label={label}
      placeholder={placeholder}
      maxLength={MAX_WORDS}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
      }}
      className="w-full sm:w-72"
    />
  )
}

/** A filter's choices: checkboxes (`many`) or one choice (`one`); [label] heads them in the phone sheet. */
function Choices({
  filter,
  onChange,
  label,
}: {
  filter: ListFilter
  onChange: (values: string[]) => void
  label?: string
}) {
  const legend = useId()
  if (filter.options.length === 0 && filter.none) {
    return <p className="text-sm text-muted-foreground">{filter.none}</p>
  }
  if (filter.kind === 'one') {
    return (
      <RadioField
        {...(label ? { label } : { 'aria-label': filter.label })}
        value={filter.value[0] ?? null}
        onValueChange={(value) => {
          onChange([value])
        }}
        options={filter.options.map((o) => ({ value: o.value, label: o.label }))}
      />
    )
  }
  const chosen = filter.value
  return (
    <div role="group" aria-labelledby={legend} className="flex flex-col">
      <span id={legend} className={label ? 'mb-1.5 text-sm font-medium' : 'sr-only'}>
        {label ?? filter.label}
      </span>
      {filter.options.map((option) => {
        const on = chosen.includes(option.value)
        return (
          <label key={option.value} className="flex min-h-8 items-center gap-2 text-sm touch:min-h-11">
            <Checkbox
              checked={on}
              disabled={!on && filter.max !== undefined && chosen.length >= filter.max}
              onCheckedChange={(checked) => {
                onChange(checked ? [...chosen, option.value] : chosen.filter((v) => v !== option.value))
              }}
            />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        )
      })}
    </div>
  )
}

/** Phones: "Filters" (with how many are on) opens a bottom sheet with every filter. */
function FilterSheet({
  filters,
  count,
  showLabel,
  onClear,
}: {
  filters: readonly ListFilter[]
  count: number
  showLabel: string
  onClear: () => void
}) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true)
        }}
      >
        <SlidersHorizontal aria-hidden="true" />
        {count > 0 ? intl.formatMessage(messages.filtersCount, { count }) : intl.formatMessage(messages.filters)}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={intl.formatMessage(messages.filters)}
        footer={
          <>
            <Button variant="outline" onClick={onClear}>
              {intl.formatMessage(messages.clearFilters)}
            </Button>
            <Button
              onClick={() => {
                setOpen(false)
              }}
            >
              {showLabel}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          {filters.map((filter) => (
            <Choices key={filter.id} filter={filter} onChange={filter.onChange} label={filter.label} />
          ))}
        </div>
      </Dialog>
    </>
  )
}
