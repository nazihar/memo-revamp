// The breadcrumb trail: the shell's top bar (until E03 T1 replaces it with back links) and the Organisation unit path.
// Moved out of the old `misc.tsx` when its Radix tabs went (redesign E02 T7).
import { ChevronRight } from 'lucide-react'
import { useIntl } from 'react-intl'

export interface Crumb {
  label: string
  /** Rendered as a link when present; the last crumb is the current page. */
  href?: string
}

/** [label] names the navigation landmark; pages that show a second trail next to the shell's give it its own. */
export function Breadcrumbs({ items, className, label }: { items: Crumb[]; className?: string; label?: string }) {
  const intl = useIntl()
  if (items.length === 0) return null
  return (
    <nav
      aria-label={label ?? intl.formatMessage({ id: 'shell.breadcrumb', defaultMessage: 'Breadcrumb' })}
      className={className}
    >
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {items.map((item, i) => {
          const last = i === items.length - 1
          return (
            <li key={`${String(i)}-${item.label}`} className="flex items-center gap-1.5">
              {last ? (
                <span aria-current="page" className="font-medium text-foreground">
                  {item.label}
                </span>
              ) : item.href ? (
                <a href={item.href} className="hover:text-foreground hover:underline">
                  {item.label}
                </a>
              ) : (
                <span>{item.label}</span>
              )}
              {last ? null : <ChevronRight aria-hidden="true" className="size-3.5 rtl:rotate-180" />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
