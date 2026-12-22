import { CircleCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { LoadingState, SectionError } from '@/components/page/States'
import { cn } from '@/lib/utils'

/**
 * A section of a place (boards D2–D5): its heading, then its rows, its empty line, or its error with Try again. Each
 * section reads on its own, so one that fails leaves the others showing (design §5).
 */
export function PlaceSection({
  id,
  title,
  loading = false,
  error,
  errorTitle,
  onRetry,
  empty,
  partial = false,
  children,
  className,
}: {
  id: string
  title: string
  loading?: boolean
  error?: unknown
  errorTitle: string
  onRetry: () => void
  /** The empty line, shown when the section has nothing (and did not fail). */
  empty?: string | undefined
  /**
   * Some of the section's reads answered and some failed: the error with Try again shows above what did answer, instead
   * of replacing it (design §5, review S1).
   */
  partial?: boolean
  children?: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {error && partial ? (
        <>
          <SectionError title={errorTitle} error={error} onRetry={onRetry} />
          {children}
        </>
      ) : error ? (
        <SectionError title={errorTitle} error={error} onRetry={onRetry} />
      ) : loading ? (
        <LoadingState rows={2} rowHeight={72} />
      ) : empty ? (
        <Nothing>{empty}</Nothing>
      ) : (
        children
      )}
    </section>
  )
}

/** "Nothing is waiting for you.": a quiet line with a tick (the boards' empty state). */
export function Nothing({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 rounded-[10px] border border-dashed p-4.5 text-base text-text-2">
      <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-status-ok-fg" />
      {children}
    </p>
  )
}

/** A row of a place: one sentence (and its second line) with its one button, as a card (boards D2–D5). */
export function PlaceRow({
  kind,
  text,
  sub,
  action,
  children,
}: {
  /** The small line above: the kind of row, with its icon. */
  kind?: ReactNode
  text: ReactNode
  sub?: ReactNode
  action?: ReactNode
  /** Under the sentence: the reply's answers. */
  children?: ReactNode
}) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex items-center gap-3 max-sm:flex-col max-sm:items-stretch">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          {kind ? (
            <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0">
              {kind}
            </span>
          ) : null}
          <span className="text-base font-medium" dir="auto">
            {text}
          </span>
          {sub ? <span className="text-sm text-muted-foreground">{sub}</span> : null}
        </span>
        {action ? <span className="flex shrink-0 flex-col">{action}</span> : null}
      </div>
      {children}
    </li>
  )
}
