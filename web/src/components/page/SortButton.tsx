// A list's sort (redesign E04 T4, design §4.2; Rules § Tabs, filters, sort: "sort is a solid button that names its
// order"). "Sort: Due first" opens a menu of radio items, one per order; choosing one closes it and focus goes back to
// the button. On phones the button shows only the order ("Due first"); its name is "Sort: Due first" everywhere, and the
// menu's items are 44 px (the E02 log: phones had no sort control).
import { ArrowUpDown } from 'lucide-react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const messages = defineMessages<{ name: { order: string }; prefix: NoMessageValues }>({
  name: { id: 'listKit.sort', defaultMessage: 'Sort: {order}' },
  prefix: { id: 'listKit.sort.prefix', defaultMessage: 'Sort:' },
})

export interface SortOption<V extends string> {
  value: V
  /** The order in words: "Due first", "Newest first". */
  label: string
}

export interface SortButtonProps<V extends string> {
  value: V
  options: readonly SortOption<V>[]
  onValueChange: (value: V) => void
  /** On the menu's popup. */
  className?: string
}

export function SortButton<V extends string>({ value, options, onValueChange, className }: SortButtonProps<V>) {
  const intl = useIntl()
  const chosen = options.find((option) => option.value === value) ?? options[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            // The strong border of a filter that has a value: a sort always has one.
            className="border-border-strong"
            aria-label={intl.formatMessage(messages.name, { order: chosen?.label ?? '' })}
          />
        }
      >
        <ArrowUpDown aria-hidden="true" />
        <span className="hidden font-normal text-muted-foreground sm:inline">
          {intl.formatMessage(messages.prefix)}
        </span>
        {chosen?.label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={className}>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const option = options.find((o) => o.value === next)
            if (option && option.value !== value) onValueChange(option.value)
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
