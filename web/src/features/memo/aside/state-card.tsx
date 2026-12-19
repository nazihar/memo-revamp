import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { isOverdue } from '../due'
import { dueWords } from './steps'

/**
 * A right-column card (redesign E05 T11, design §6): a region named by its heading, with a quieter line under the
 * heading and something at the end of the heading row (a badge, a few words or a button). [strong] is the state's card
 * (the `Memo` board's stronger border and shadow): the one that asks something of the reader.
 */
export function CardFrame({
  id,
  title,
  sub,
  end,
  strong = false,
  className,
  children,
}: {
  id: string
  title: string
  sub?: ReactNode
  end?: ReactNode
  strong?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-md border bg-card p-4',
        strong && 'border-border-strong shadow-xs',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          {sub ? <p className="text-sm text-muted-foreground">{sub}</p> : null}
        </div>
        {end}
      </div>
      {children}
    </section>
  )
}

/**
 * The due badge: solid red only when overdue (Rules §7), a quiet outline otherwise; the kit's Badge, with its icon,
 * but without its `data-tone`: on the memo page that marks the one status badge in the header, which the journeys find.
 */
export function DueBadge({ dueAt }: { dueAt: string | null | undefined }) {
  const intl = useIntl()
  if (!dueAt) return null
  return (
    <Badge tone={isOverdue(dueAt) ? 'overdue' : 'neutral'} unmarked>
      {dueWords(intl, dueAt)}
    </Badge>
  )
}
