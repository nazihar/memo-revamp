// A list's filter (redesign E04 T4, design §4.2; Rules § Tabs, filters, sort: "Filters are dashed buttons that show
// their chosen value"; 2026-12-14: solid once a value is chosen, with the sort's border). The button names its
// filter and, once one is chosen, the value: "Memo type: Credit proposal",
// "Due: Overdue", two values and then "+2". It opens the kit's Popover holding the picker the page passes (a list of
// checkboxes, a `RadioField`, a `ComboboxSelect`), with Clear at its foot while a value is chosen. The Popover is not
// modal: Escape and a click outside close it, and focus goes back to the button.
import { CirclePlus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const messages = defineMessages<{
  chosen: { label: string; values: string }
  more: { values: string; count: number }
  clear: NoMessageValues
}>({
  chosen: { id: 'listKit.filter.chosen', defaultMessage: '{label}: {values}' },
  more: { id: 'listKit.filter.more', defaultMessage: '{values} +{count, number}' },
  clear: { id: 'listKit.filter.clear', defaultMessage: 'Clear' },
})

/** How many chosen values the button names before "+N". */
const SHOWN = 2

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
}

export function FilterButton({ label, value, onClear, children, open, onOpenChange, className }: FilterButtonProps) {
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
  const listed = intl.formatList(values.slice(0, SHOWN), { type: 'unit', style: 'short' })
  const words =
    values.length > SHOWN ? intl.formatMessage(messages.more, { values: listed, count: values.length - SHOWN }) : listed
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          // Dashed while off (a slot to fill), solid once it has a value, as the sort beside it, which always has one.
          <Button variant="outline" className={cn('border-border-strong', values.length === 0 && 'border-dashed')} />
        }
      >
        <CirclePlus aria-hidden="true" />
        {values.length > 0 ? intl.formatMessage(messages.chosen, { label, values: words }) : label}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className={cn('gap-0 p-0', className)}>
        <div className="max-h-80 overflow-y-auto p-2.5">
          {typeof children === 'function' ? children(close) : children}
        </div>
        {values.length > 0 ? (
          <div className="border-t p-1.5">
            <Button
              variant="ghost"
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
