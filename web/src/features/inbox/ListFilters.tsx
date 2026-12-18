import { Search, SlidersHorizontal } from 'lucide-react'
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
  choiceCount: { label: string; count: number }
  clearFilters: NoMessageValues
}>({
  filters: { id: 'listKit.filters.title', defaultMessage: 'Filters' },
  filtersCount: { id: 'listKit.filters.count', defaultMessage: 'Filters ({count, number})' },
  choiceCount: { id: 'listKit.filters.choiceCount', defaultMessage: '{label} ({count, number})' },
  clearFilters: { id: 'listKit.filters.clear', defaultMessage: 'Clear filters' },
})

/** How long the words rest before the list asks the server (design §4.3). */
const DEBOUNCE_MS = 300

/** One choice of a filter: its value in the address and its words. */
export interface FilterChoice {
  value: string
  label: string
  /** How many the choice finds, shown after it in the menu (not on the button): the tracker's totals per colour. */
  count?: number
}

/** A choice's words in the menu, with its count at the end when it has one. */
function ChoiceLabel({ choice }: { choice: FilterChoice }) {
  const intl = useIntl()
  if (choice.count === undefined) return <span className="min-w-0 break-words">{choice.label}</span>
  // Read as "Overdue or off track (3)"; seen as the words with the count at the end.
  return (
    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
      <span className="sr-only">
        {intl.formatMessage(messages.choiceCount, { label: choice.label, count: choice.count })}
      </span>
      <span aria-hidden="true" className="min-w-0 break-words">
        {choice.label}
      </span>
      <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
        {intl.formatNumber(choice.count)}
      </span>
    </span>
  )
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
  /** Said under the choices: what their counts include (the register's outcomes). */
  note?: string | undefined
  /** The popover's width. */
  className?: string
}

/**
 * A filter with a picker of its own (two dates): a dashed button on desktops, a section of the Filters sheet on phones,
 * where [render] gets a `close` that does nothing (the sheet stays open).
 */
export interface CustomFilter {
  id: string
  label: string
  /** The choice in words ("1 Oct 2026 – 30 Nov 2026"); none while the filter is off. */
  value?: string | undefined
  onClear: () => void
  render: (close: () => void) => ReactNode
  /** The popover's width. */
  className?: string
  /** In the phone sheet, the picker without its name over it: a lone checkbox that names itself ("Resolutions only"). */
  bare?: boolean
}

export interface ListFiltersProps {
  /** The toolbar's name: "Search and filter ongoing memos". */
  label: string
  /** The words shown (from the fragment). A list the server cannot search leaves the words out. */
  words?: string
  /** The field's name and its placeholder. */
  wordsLabel?: string
  placeholder?: string
  /** The words, after they rest for 300 ms (empty: none). */
  onWords?: (q: string) => void
  filters: readonly ListFilter[]
  /** A control before the filters, on phones beside Filters (analytics' period, which always has a value). */
  lead?: ReactNode
  /** Filters with a picker of their own, after the others. */
  custom?: readonly CustomFilter[]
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
  lead,
  custom = [],
  sort,
  extra,
  showLabel,
  onClear,
}: ListFiltersProps) {
  const intl = useIntl()
  const phone = usePhone()
  const field =
    onWords && wordsLabel !== undefined ? (
      <WordsField words={words ?? ''} label={wordsLabel} placeholder={placeholder ?? ''} onWords={onWords} />
    ) : null
  const customOn = custom.filter((c) => Boolean(c.value)).length
  if (phone) {
    const count = filters.filter((f) => f.value.length > 0).length + customOn + (extra?.active ? 1 : 0)
    return (
      <div role="search" aria-label={label} className="flex flex-col gap-2">
        {field}
        <div className="flex flex-wrap items-center gap-2">
          {lead}
          {filters.length + custom.length > 0 ? (
            <FilterSheet filters={filters} custom={custom} count={count} showLabel={showLabel} onClear={onClear} />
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
      {lead}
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
      {custom.map((c) => (
        <FilterButton key={c.id} label={c.label} value={c.value} onClear={c.onClear} className={c.className}>
          {c.render}
        </FilterButton>
      ))}
      {extra?.node}
      {sort}
      {extra?.active || customOn > 0 || filters.some((f) => f.value.length > 0) ? (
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
  // The magnifier as the boards draw it, inside the field's start.
  return (
    <span className="relative w-full sm:w-80">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        maxLength={MAX_WORDS}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
        }}
        className="w-full ps-8"
      />
    </span>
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
  const note = filter.note ? <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">{filter.note}</p> : null
  if (filter.kind === 'one') {
    return (
      <>
        <RadioField
          {...(label ? { label } : { 'aria-label': filter.label })}
          value={filter.value[0] ?? null}
          onValueChange={(value) => {
            onChange([value])
          }}
          options={filter.options.map((o) => ({ value: o.value, label: <ChoiceLabel choice={o} /> }))}
        />
        {note}
      </>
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
            <ChoiceLabel choice={option} />
          </label>
        )
      })}
      {note}
    </div>
  )
}

/** Phones: "Filters" (with how many are on) opens a bottom sheet with every filter. */
function FilterSheet({
  filters,
  custom,
  count,
  showLabel,
  onClear,
}: {
  filters: readonly ListFilter[]
  custom: readonly CustomFilter[]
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
          {custom.map((c) => (
            <CustomSection key={c.id} filter={c} />
          ))}
        </div>
      </Dialog>
    </>
  )
}

/** A custom filter in the phone sheet: its name over its picker, which stays open as the others do. */
function CustomSection({ filter }: { filter: CustomFilter }) {
  const heading = useId()
  if (filter.bare) return filter.render(() => undefined)
  return (
    <div role="group" aria-labelledby={heading} className="flex flex-col gap-1.5">
      <span id={heading} className="text-sm font-medium">
        {filter.label}
      </span>
      {filter.render(() => undefined)}
    </div>
  )
}
