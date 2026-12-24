// A list's filter (redesign E04 T4, design §4.2; owner feedback 2026-12-19: shadcn's data-table filter). A dashed
// button names the filter ("Memo type"); once values are chosen it is solid (2026-12-14, the sort's border) and shows
// them as chips after a divider: up to two, then one chip "3 selected". Its name says them all: "Memo type: Credit
// proposal, Procurement". It opens the kit's Popover holding the picker the page passes: `FilterOptions` for a list of
// choices, so every filter's list looks alike, or a picker of its own (two dates, a person); with Clear at its foot
// while a value is chosen. The Popover is not modal: Escape and a click outside close it, and focus goes back.
import { Check, CirclePlus, Search } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

const messages = defineMessages<{
  chosen: { label: string; values: string }
  selected: { count: number }
  clear: NoMessageValues
  find: { label: string }
  typeForMore: NoMessageValues
  nothingFound: NoMessageValues
  choiceCount: { label: string; count: number }
  clearFilters: NoMessageValues
}>({
  chosen: { id: 'listKit.filter.chosen', defaultMessage: '{label}: {values}' },
  selected: { id: 'listKit.filter.selected', defaultMessage: '{count, number} selected' },
  clear: { id: 'listKit.filter.clear', defaultMessage: 'Clear' },
  find: { id: 'listKit.filter.find', defaultMessage: 'Find a {label}' },
  typeForMore: { id: 'listKit.filter.typeForMore', defaultMessage: 'Type to find more.' },
  nothingFound: { id: 'listKit.filter.nothingFound', defaultMessage: 'Nothing matches.' },
  choiceCount: { id: 'listKit.filters.choiceCount', defaultMessage: '{label} ({count, number})' },
  clearFilters: { id: 'listKit.filters.clear', defaultMessage: 'Clear filters' },
})

/** How many chosen values the button shows as chips before one "N selected" chip. */
const SHOWN = 2

/** A chosen value on the button: the kit's muted badge look, cut short when long. */
function ValueChip({ children }: { children: ReactNode }) {
  return (
    <span className="max-w-56 truncate rounded-sm bg-muted px-1.5 py-px text-xs leading-4 font-normal text-foreground">
      {children}
    </span>
  )
}

export interface FilterButtonProps {
  /** The filter's name: "Memo type", "Due". It names the button and the popover. */
  label: string
  /** The chosen values in words; none (or an empty list) while the filter is off. */
  value?: string | readonly string[] | undefined
  /** Clear: the page drops the filter. The popover then closes. */
  onClear: () => void
  /** The picker; a function gets `close`, for a picker that closes the popover once something is chosen. */
  children: ReactNode | ((close: () => void) => ReactNode)
  /** Open from outside (a test, a page that opens it with a key); by default it keeps its own state. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** On the popover (its width). */
  className?: string
  /** The picker brings its own padding (`FilterOptions`); a picker of its own gets 10 px around it. */
  flush?: boolean
}

export function FilterButton({
  label,
  value,
  onClear,
  children,
  open,
  onOpenChange,
  className,
  flush = false,
}: FilterButtonProps) {
  const intl = useIntl()
  const [own, setOwn] = useState(false)
  const isOpen = open ?? own
  const setOpen = (next: boolean) => {
    if (open === undefined) setOwn(next)
    onOpenChange?.(next)
  }
  const close = () => {
    setOpen(false)
  }
  const values = value === undefined ? [] : typeof value === 'string' ? [value] : [...value]
  const name =
    values.length > 0
      ? intl.formatMessage(messages.chosen, {
          label,
          values: intl.formatList(values, { type: 'unit', style: 'short' }),
        })
      : undefined
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          // Dashed while off (a slot to fill), solid once it has a value, as the sort beside it, which always has one.
          <Button variant="outline" aria-label={name} className={values.length === 0 ? 'border-dashed' : undefined} />
        }
      >
        <CirclePlus aria-hidden="true" />
        {label}
        {values.length > 0 ? (
          <span aria-hidden="true" className="flex min-w-0 items-center gap-1">
            <span className="me-1 ms-0.5 h-4 w-px shrink-0 bg-border" />
            {values.length > SHOWN ? (
              <ValueChip>{intl.formatMessage(messages.selected, { count: values.length })}</ValueChip>
            ) : (
              values.map((v) => <ValueChip key={v}>{v}</ValueChip>)
            )}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className={cn('gap-0 p-0', className)}>
        <div className={cn('max-h-80 overflow-y-auto', flush ? '' : 'p-2.5')}>
          {typeof children === 'function' ? children(close) : children}
        </div>
        {values.length > 0 ? (
          <div className="border-t p-1">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                onClear()
                close()
              }}
            >
              {intl.formatMessage(messages.clear)}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

/** "Clear filters" at the end of a toolbar's filters: shown only while one of them is on (owner feedback 2026-12-19). */
export function ClearFilters({ onClear, label }: { onClear: () => void; label?: string }) {
  const intl = useIntl()
  return (
    <Button variant="outline" size="sm" onClick={onClear}>
      {label ?? intl.formatMessage(messages.clearFilters)}
    </Button>
  )
}

/**
 * A filter that is on or off ("Resolutions only", "Waiting for you"), beside the filter buttons and in their look:
 * dashed with ⊕ while off, solid with a tick while on (`aria-pressed`).
 */
export function FilterToggle({
  label,
  pressed,
  onPressedChange,
}: {
  label: string
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
}) {
  return (
    <Button
      variant="outline"
      aria-pressed={pressed}
      className={pressed ? undefined : 'border-dashed'}
      onClick={() => {
        onPressedChange(!pressed)
      }}
    >
      {pressed ? <Check aria-hidden="true" /> : <CirclePlus aria-hidden="true" />}
      {label}
    </Button>
  )
}

/** One choice of a filter: its value in the address and its words. */
export interface FilterChoice {
  value: string
  label: string
  /** How many the choice finds, shown at the row's end (not on the button): the tracker's totals per colour. */
  count?: number
}

/** A choice's words, with its count at the end when it has one (read as "Overdue (3)"). */
export function ChoiceLabel({ choice }: { choice: FilterChoice }) {
  const intl = useIntl()
  if (choice.count === undefined) return <span className="min-w-0 flex-1 break-words">{choice.label}</span>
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

/** A row of the list: the whole row is the control's label, so a click anywhere on it ticks it. */
const ROW =
  'flex min-h-8 cursor-pointer items-center gap-2.5 rounded-sm px-2 text-sm hover:bg-accent has-[:focus-visible]:bg-accent has-[[data-disabled]]:cursor-not-allowed has-[[data-disabled]]:opacity-60 touch:min-h-11'

/** From this many choices the list gets a field to find one by its words. */
const FIND_FROM = 8

/**
 * The choices of a filter, in one look for every filter (owner feedback 2026-12-19, shadcn's): rows with a box to tick
 * (`many`) or a circle (`one`, which the page may close the popover on), the count at the row's end, and a field to
 * find a choice from eight of them. Put it in a `FilterButton` with `flush`.
 */
export function FilterOptions({
  label,
  kind,
  options,
  value,
  onChange,
  max,
  none,
  note,
  atMost,
}: {
  /** The filter's name: names the group (and the find field: "Find a memo type"). */
  label: string
  kind: 'many' | 'one'
  options: readonly FilterChoice[]
  value: readonly string[]
  onChange: (values: string[]) => void
  /** At most this many chosen (`many`). */
  max?: number | undefined
  /** Said instead of the choices when there are none. */
  none?: string | undefined
  /** Said under the choices: what their counts include. */
  note?: string | undefined
  /** Shows this many at a time, for a list too long to scroll: the words find the others (the audit's actions). */
  atMost?: number | undefined
}) {
  const intl = useIntl()
  const group = useId()
  const [words, setWords] = useState('')
  if (options.length === 0 && none) return <p className="p-2.5 text-sm text-muted-foreground">{none}</p>
  const finds = options.length >= FIND_FROM
  const wanted = words.trim().toLocaleLowerCase(intl.locale)
  const found = wanted ? options.filter((o) => o.label.toLocaleLowerCase(intl.locale).includes(wanted)) : options
  // The chosen ones stay in view when only some fit.
  const cut = atMost !== undefined && found.length > atMost
  const shown = cut
    ? [...found.filter((o) => value.includes(o.value)), ...found.filter((o) => !value.includes(o.value))].slice(
        0,
        atMost,
      )
    : found
  const find = finds ? (
    <div className="relative border-b p-1">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={intl.formatMessage(messages.find, { label: label.toLocaleLowerCase(intl.locale) })}
        placeholder={label}
        value={words}
        onChange={(e) => {
          setWords(e.target.value)
        }}
        className="border-transparent ps-8 shadow-none focus-visible:border-transparent"
      />
    </div>
  ) : null
  const empty =
    shown.length === 0 ? (
      <p className="px-2 py-1.5 text-sm text-muted-foreground">{intl.formatMessage(messages.nothingFound)}</p>
    ) : null
  const more = cut ? (
    <p className="px-2 py-1.5 text-xs text-muted-foreground">{intl.formatMessage(messages.typeForMore)}</p>
  ) : null
  const foot = note ? <p className="mx-1 mt-1 border-t px-1 pt-2 pb-1 text-xs text-muted-foreground">{note}</p> : null
  if (kind === 'one') {
    return (
      <>
        {find}
        <RadioGroup
          aria-label={label}
          value={value[0] ?? null}
          onValueChange={(next) => {
            onChange([next as string])
          }}
          className="gap-0 p-1"
        >
          {shown.map((o) => (
            <label key={o.value} className={ROW}>
              <RadioGroupItem value={o.value} />
              <ChoiceLabel choice={o} />
            </label>
          ))}
          {empty}
          {more}
        </RadioGroup>
        {foot}
      </>
    )
  }
  return (
    <>
      {find}
      <div role="group" aria-labelledby={group} className="flex flex-col p-1">
        <span id={group} className="sr-only">
          {label}
        </span>
        {shown.map((o) => {
          const on = value.includes(o.value)
          return (
            <label key={o.value} className={ROW}>
              <Checkbox
                checked={on}
                disabled={!on && max !== undefined && value.length >= max}
                onCheckedChange={(checked) => {
                  onChange(checked ? [...value, o.value] : value.filter((v) => v !== o.value))
                }}
              />
              <ChoiceLabel choice={o} />
            </label>
          )
        })}
        {empty}
        {more}
      </div>
      {foot}
    </>
  )
}
