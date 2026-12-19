import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * The page's one h1, 22 px semibold (`text-title`, the type scale in index.css). PageHeader draws it; a page with a
 * header of its own (the meeting, the memo, a paper) puts it there, so every page title has the same size.
 */
export function PageTitle({ className, ...props }: ComponentProps<'h1'>) {
  return <h1 data-slot="page-title" className={cn('text-title font-semibold', className)} {...props} />
}

/** The one h1 of a page, an optional description, and the page's primary actions (E01 design §3). */
export function PageHeader({
  title,
  description,
  status,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  status?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-end gap-3', className)}>
      <div className="min-w-0 flex-[1_1_20rem]">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>{title}</PageTitle>
          {status}
        </div>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
