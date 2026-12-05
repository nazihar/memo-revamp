import type { ReactNode } from 'react'
import { initialsOf } from '@/features/auth/account-menu'
import { cn } from '@/lib/utils'

/**
 * One person (or position, or list) in a right-column card (the `MemoParts` board): the initials in a circle, the name,
 * up to two quieter lines under it, then what can be done with it at the end. A list item, so the card's list says how
 * many there are.
 */
export function PersonLine({
  name,
  initialsFrom,
  detail,
  note,
  end,
  className,
}: {
  name: ReactNode
  /** The initials come from this; defaults to `name` when that is a string. */
  initialsFrom?: string
  detail?: ReactNode
  note?: ReactNode
  end?: ReactNode
  className?: string
}) {
  return (
    <li className={cn('flex min-h-10 items-center gap-2.5 py-1.5 text-sm', className)}>
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center self-start rounded-full bg-muted text-[10px] font-semibold text-text-2"
      >
        {initialsOf(initialsFrom ?? (typeof name === 'string' ? name : ''))}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium break-words">{name}</span>
        {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
        {note ? <span className="text-xs break-words text-muted-foreground">{note}</span> : null}
      </span>
      {end ? <span className="flex shrink-0 items-center gap-1">{end}</span> : null}
    </li>
  )
}

/** A right-column card with its heading, an optional lead and its body (the `MemoParts` board, Rules §5). */
export function AsideCard({
  id,
  title,
  lead,
  children,
}: {
  /** The heading's id: the card is a region named by it. */
  id: string
  title: string
  lead?: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-md border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {lead ? <p className="text-sm text-muted-foreground">{lead}</p> : null}
      </div>
      {children}
    </section>
  )
}
