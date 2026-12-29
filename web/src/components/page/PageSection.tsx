import { Link, type LinkProps } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * One section of an overview page (Home, the admin overview; feature updates, items 37 and 38): its heading with the
 * section's link at the end, then what it holds.
 */
export function PageSection({
  id,
  title,
  link,
  children,
  className,
}: {
  id: string
  title: ReactNode
  /** The heading's link ("All meetings"), a `SectionLink`. */
  link?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-2.5', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {link}
      </div>
      {children}
    </section>
  )
}

/** A heading's link: 13 px, 24 px tall (WCAG 2.5.8) and 44 px on touch screens, neither moving the heading. */
export function SectionLink({ children, ...props }: LinkProps & { children: ReactNode }) {
  return (
    <Link
      {...props}
      className="-my-1 inline-flex min-h-6 items-center text-meta font-medium underline decoration-border-strong underline-offset-4 hover:decoration-current touch:-my-3 touch:min-h-11"
    >
      {children}
    </Link>
  )
}

/** The bordered box a section's rows sit in. */
export const SECTION_BOX = 'overflow-hidden rounded-[10px] border bg-card text-card-foreground'

/** One row of a box, a hairline above all but the first. */
export const SECTION_ROW = 'border-t border-hover first:border-t-0'

/** A section with nothing in it: one muted line in the box ("Nothing is waiting for you."). */
export function SectionEmpty({ children }: { children: ReactNode }) {
  return <p className={cn(SECTION_BOX, 'px-4 py-3 text-sm text-muted-foreground')}>{children}</p>
}
