import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PageTitle } from './PageHeader'

/**
 * The header of a page about one thing (the meeting page's; feature updates, item 19: the memo type, committee type,
 * workflow and delegation of authority editors use it too): the way back, the title with its one status badge beside it,
 * a line of facts under it, and the page's actions at the top end, the main one last and filled. On phones the actions
 * wrap under the title.
 */
export function RecordHeader({
  back,
  title,
  titleId,
  status,
  facts = [],
  actions,
  size = 'meta',
  className,
}: {
  /** A `BackLink`, on a page whose route does not declare one. */
  back?: ReactNode
  title: ReactNode
  /** The title's id, for the page's `aria-labelledby`. */
  titleId?: string
  /** One badge: where it stands. */
  status?: ReactNode
  /** The facts under the title, joined by "·"; empty ones are left out. */
  facts?: readonly ReactNode[]
  actions?: ReactNode
  /** The facts' size: 13 px grey, or 16 px on the meeting's page. */
  size?: 'meta' | 'base'
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <PageTitle id={titleId} dir="auto">
              {title}
            </PageTitle>
            {status}
          </div>
          <Facts parts={facts} size={size} />
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  )
}

/** Facts on one line, joined by "·". */
export function Facts({ parts, size = 'meta' }: { parts: readonly ReactNode[]; size?: 'meta' | 'base' }) {
  const shown = parts.filter((part) => part !== null && part !== undefined && part !== false && part !== '')
  if (shown.length === 0) return null
  return (
    // Each part carries its dot in front; the dot that starts a line is clipped, so none dangles at a line's end.
    <p
      className={cn(
        'overflow-hidden',
        size === 'base' ? 'text-base text-text-2 max-sm:text-sm' : 'text-meta text-muted-foreground',
      )}
    >
      <span className="-ms-5 flex flex-wrap gap-y-1">
        {shown.map((part, i) => (
          <span key={i} className="flex min-w-0">
            <span aria-hidden="true" className="w-5 shrink-0 text-center before:content-['·']" />
            <span className="min-w-0">{part}</span>
          </span>
        ))}
      </span>
    </p>
  )
}
