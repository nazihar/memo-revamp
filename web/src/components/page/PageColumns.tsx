import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * A page of one record (a memo, a meeting, minutes, a resolution, an action; feature updates, item 7): the main column
 * stretches over the page's whole width, and from 1024 px a side column of 320 to 380 px sits beside it, narrower under
 * it (director mode's reading column, `data-columns="one"`, keeps them under each other). Without [aside] the main
 * column takes the full width.
 *
 * Inside the wide column, running text keeps a comfortable line with `TEXT_WIDTH` (a motion, a description, the
 * minutes' words), and a form's single fields with `FIELD_WIDTH`; tables, lists and cards stretch.
 */
export function PageColumns({
  children,
  aside,
  asideLabel,
  asideClassName,
  className,
}: {
  children: ReactNode
  /** The side column's cards. */
  aside?: ReactNode
  /** Names the side column for assistive technology ("About this meeting"). */
  asideLabel?: string
  asideClassName?: string
  className?: string
}) {
  const main = <div className="flex min-w-0 flex-col gap-4">{children}</div>
  if (!aside) return main
  return (
    <div
      className={cn(
        'grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23.75rem)] lg:in-data-[columns=one]:grid-cols-1 print:block',
        className,
      )}
    >
      {main}
      <aside aria-label={asideLabel} className={cn('flex min-w-0 flex-col gap-4', asideClassName)}>
        {aside}
      </aside>
    </div>
  )
}
