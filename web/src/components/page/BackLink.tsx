import { Link } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * "‹ Back to …" above a deeper page's title (Rules §5, §7: the words are "Back to" and the page's name). [children] is
 * the whole sentence, from the page's catalogue. The chevron turns with the reading direction. [search] is the target's
 * query (an Inbox tab); [onClick] may go back through the history instead (and call `preventDefault()`), keeping [to]
 * for a new tab and for a page opened from a link.
 */
export function BackLink({
  to,
  search,
  onClick,
  children,
  className,
}: {
  to: string
  search?: Record<string, string>
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
  children: ReactNode
  className?: string
}) {
  return (
    <Link
      to={to}
      {...(search ? { search } : {})}
      {...(onClick ? { onClick } : {})}
      className={cn(
        'mb-2 inline-flex min-h-6 items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground hover:underline touch:min-h-11',
        className,
      )}
    >
      <ChevronLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      {children}
    </Link>
  )
}
