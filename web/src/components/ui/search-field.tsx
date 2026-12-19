// The search box of every list's toolbar (owner feedback 2026-12-19): the kit's Input with the magnifier inside its
// start, 320 px on desktops and the whole row on phones. Its placeholder says what it searches and ends with "…"
// ("Search name or code…").
import { Search } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { Input } from './input'

export function SearchField({
  className,
  inputClassName,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
  /** On the box around the field (its width). */
  className?: string
  /** On the field itself. */
  inputClassName?: string
}) {
  return (
    <span data-slot="search-field" className={cn('relative w-full sm:w-80', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input type="search" autoComplete="off" className={cn('w-full ps-8', inputClassName)} {...props} />
    </span>
  )
}
