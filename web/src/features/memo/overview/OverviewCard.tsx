import { useId, type ReactNode } from 'react'
import { initialsOf } from '@/features/auth/account-menu'
import { cn } from '@/lib/utils'

/**
 * A card of the Overview (the state boards): a region named by its heading, with an optional note beside the heading
 * and actions at its end. `lead` marks the card that leads the page (a stronger border, as the boards draw the reason).
 */
export function OverviewCard({
  title,
  mark,
  aside,
  actions,
  lead = false,
  children,
  className,
}: {
  title: ReactNode
  /** Beside the heading, outside it: the `Returned` board's Changed or Not changed. */
  mark?: ReactNode
  aside?: ReactNode
  actions?: ReactNode
  lead?: boolean
  children?: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5 text-card-foreground',
        lead && 'border-border-strong shadow-xs',
        className,
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <h2 id={id} className="text-sm font-semibold">
            {title}
          </h2>
          {mark}
        </span>
        {aside ? <span className="text-xs text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  )
}

/** The initials in a circle, the name, and a quieter line: who wrote a remark, with their position and when. */
export function AuthorLine({ name, detail }: { name: string; detail?: string }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
      <span
        aria-hidden="true"
        className="inline-flex size-[22px] items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-text-2"
      >
        {initialsOf(name)}
      </span>
      <span className="font-medium">{name}</span>
      {detail ? <span className="text-muted-foreground">{detail}</span> : null}
    </p>
  )
}

/**
 * A remark as the boards quote it: a rule at its start, larger text, lines kept. A person's words take their own
 * direction (`dir="auto"`), so an English remark reads left to right on an Arabic page (E11 T9).
 */
export function Remark({ children }: { children: ReactNode }) {
  return (
    <blockquote
      dir="auto"
      className="border-s-2 border-border-strong ps-3 text-[0.9375rem] leading-6 whitespace-pre-line text-foreground"
    >
      {children}
    </blockquote>
  )
}

/**
 * The action a remark came with ("Approved", "Returned"), drawn as the kit's muted badge but without its `data-tone`:
 * on the memo page `data-tone` marks the one status badge in the header, which the journeys find by it.
 */
export function ActionChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-5 items-center rounded-md bg-muted px-1.5 text-[11px] font-medium text-foreground">
      {children}
    </span>
  )
}
