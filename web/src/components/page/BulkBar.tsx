// The bulk bar (redesign E04 T4, design §4.2; Rules § Lists and tables: "Bulk actions appear in a dark bar at the
// bottom; decisions are never bulk"), moved into the kit from the inbox. While rows are selected it shows "{n} selected",
// the actions and Clear selection (an icon). From 640 px it floats at the bottom of the content, centred, staying in view
// as the list scrolls; on phones it is a full-width bar fixed at the bottom of the screen, with room left under the list
// so it never covers the last row. It is a toolbar named "Bulk actions"; the outcome of an action is said in a polite
// status that stays on the page after the bar has gone with the selection.
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button, type ButtonProps } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const messages = defineMessages<{
  label: NoMessageValues
  selected: { count: number }
  clear: NoMessageValues
}>({
  label: { id: 'listKit.bulk.label', defaultMessage: 'Bulk actions' },
  selected: { id: 'listKit.bulk.selected', defaultMessage: '{count, plural, one {# selected} other {# selected}}' },
  clear: { id: 'listKit.bulk.clear', defaultMessage: 'Clear selection' },
})

/** A button on the dark bar: the bar's own colours, 30 px (44 on touch screens), a focus outline that shows on it. */
const ON_BAR =
  'min-h-7.5 px-2.5 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground aria-expanded:bg-primary-foreground/15 focus-visible:outline-primary-foreground touch:min-h-11'

export interface BulkBarProps {
  /** How many rows are selected; the bar shows only while there are some. */
  count: number
  onClear: () => void
  /** The actions (`BulkBarAction`s). Never a decision. */
  children: ReactNode
  /** The last action's outcome in words ("3 claimed · 1 not changed"), said politely; empty for none. */
  status?: ReactNode
}

export function BulkBar({ count, onClear, children, status }: BulkBarProps) {
  const intl = useIntl()
  return (
    <>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {status}
      </div>
      {count > 0 ? (
        <>
          {/* Phones: room under the list for the fixed bar. */}
          <div aria-hidden="true" className="h-16 sm:hidden" />
          <div
            role="toolbar"
            aria-label={intl.formatMessage(messages.label)}
            className={cn(
              'z-20 flex items-center gap-1 bg-primary text-primary-foreground',
              'fixed inset-x-0 bottom-0 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]',
              'sm:sticky sm:inset-x-auto sm:bottom-4 sm:mx-auto sm:mt-3 sm:w-fit sm:max-w-full sm:rounded-xl sm:py-1.5 sm:ps-3.5 sm:pe-1.5 sm:shadow-lg',
            )}
          >
            <span className="flex-1 pe-2 text-sm font-medium tabular-nums sm:flex-none">
              {intl.formatMessage(messages.selected, { count })}
            </span>
            <span aria-hidden="true" className="me-1 hidden h-4.5 w-px bg-primary-foreground/25 sm:block" />
            <div className="flex flex-wrap items-center gap-1">{children}</div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={intl.formatMessage(messages.clear)}
              className={cn(ON_BAR, 'px-0 text-primary-foreground/80 touch:min-w-11')}
              onClick={onClear}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </>
      ) : null}
    </>
  )
}

/** One action on the bar: "Claim", "Stop watching", "Reassign…". */
export function BulkBarAction({ className, ...props }: Omit<ButtonProps, 'variant' | 'size'>) {
  return <Button variant="ghost" size="sm" className={cn(ON_BAR, className)} {...props} />
}
