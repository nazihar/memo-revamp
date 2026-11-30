import { Link } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * "‹ Back to …" above a deeper page's title (Rules §5, §7: the words are "Back to" and the page's name). [children] is
 * the whole sentence, from the page's catalogue. The chevron turns with the reading direction. [onClick] lets a page
 * finish something first (the document page waits for the editor's save, then goes back itself).
 */
export function BackLink({
  to,
  children,
  className,
  onClick,
}: {
  to: string
  children: ReactNode
  className?: string
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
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
