import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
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
 * A chip drawn as the kit's Badge (neutral, or solid red for [overdue]) but without its `data-tone`: on the memo page
 * `data-tone` marks the one status badge in the header, which the journeys find by it (as T12's `ActionChip`).
 */
export function Chip({
  overdue = false,
  small = false,
  children,
}: {
  overdue?: boolean
  small?: boolean
  children: ReactNode
}) {
  return (
    <span
      data-overdue={overdue ? '' : undefined}
      className={cn(
        'inline-flex w-fit shrink-0 items-center rounded-sm border font-medium',
        small ? 'min-h-[18px] px-1.5 text-[11px] font-normal' : 'min-h-[22px] px-2 text-xs leading-4',
        overdue ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-border text-text-2',
      )}
    >
      {children}
    </span>
  )
}

/** The due badge: solid red only when overdue (Rules §7), a quiet outline otherwise. */
export function DueBadge({ dueAt }: { dueAt: string | null | undefined }) {
  const intl = useIntl()
  if (!dueAt) return null
  return <Chip overdue={isOverdue(dueAt)}>{dueWords(intl, dueAt)}</Chip>
}
