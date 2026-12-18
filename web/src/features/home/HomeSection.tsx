import { Link, type LinkProps } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { isProblem } from '@/api/http'
import { SectionError } from '@/components/page/States'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { hm } from './home-messages'

/**
 * One card of Home (design §3.1, the Home board): a 14 px heading with the card's link at the end, then the card.
 * Each card reads on its own and shows its own skeleton, error or content; Home never waits for one.
 */
export function HomeSection({
  id,
  title,
  link,
  children,
  className,
}: {
  id: string
  title: ReactNode
  /** The header's link ("Open Inbox", "See all"). */
  link?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-2', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-sm font-semibold">
          {title}
        </h2>
        {link}
      </div>
      {children}
    </section>
  )
}

/** The header's link of a card: 13 px, 24 px tall (WCAG 2.5.8) and 44 px on touch screens, neither moving the header. */
export function HeaderLink({ children, ...props }: LinkProps & { children: ReactNode }) {
  return (
    <Link
      {...props}
      className="-my-1 inline-flex min-h-6 items-center text-[0.8125rem] font-medium underline-offset-4 hover:underline touch:-my-3 touch:min-h-11"
    >
      {children}
    </Link>
  )
}

/** The bordered list a card's rows sit in. */
export const CARD_LIST = 'overflow-hidden rounded-[10px] border bg-card text-card-foreground'

/** One row of a card's list, a hairline above all but the first. */
export const CARD_ROW = 'border-t border-hover first:border-t-0'

/** A card's placeholder while it reads: [rows] rows of two lines in the card's shape, "Loading…" for screen readers. */
export function CardSkeleton({ rows, tall = false }: { rows: number; tall?: boolean }) {
  const intl = useIntl()
  return (
    <div className={CARD_LIST}>
      <span className="sr-only">{intl.formatMessage(hm.loading)}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={cn('flex flex-col gap-1.5 px-4 py-2.5', CARD_ROW, tall && 'py-3.5')}>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
          {tall ? <Skeleton className="h-3 w-1/2" /> : null}
        </div>
      ))}
    </div>
  )
}

/** A card whose read failed: its sentence, the reference and Try again; the rest of Home stays (E03 T5). */
export function CardError({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  return (
    <SectionError title={title} correlationId={isProblem(error) ? error.correlationId : undefined} onRetry={onRetry} />
  )
}

/** A card with nothing in it: one muted line in the card's frame. */
export function CardEmpty({ children }: { children: ReactNode }) {
  return <p className={cn(CARD_LIST, 'px-4 py-3 text-[0.8125rem] text-muted-foreground')}>{children}</p>
}
