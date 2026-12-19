import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/**
 * A count beside a name: a tab's, a sidebar entry's, a heading's (owner feedback 2026-12-19: one look everywhere). A
 * 20 px pill with 12 px figures. The number alone says little to a screen reader: say it in the name beside it too
 * ("Inbox, 8 waiting for you"), or hide the pill (`aria-hidden`) when the name already says it.
 */
export function Count({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="count"
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-chip px-1.5 text-xs font-medium text-text-2 tabular-nums',
        className,
      )}
      {...props}
    />
  )
}
