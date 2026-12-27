import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const looks = {
  warn: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
  closed: 'bg-sidebar text-text-2',
  info: 'border-info-border bg-info-bg text-info-fg',
}

/** A line about the memo on an item, with its icon: amber when something is to be known, grey when it is closed. */
export function Notice({
  look,
  icon: Icon,
  children,
}: {
  look: keyof typeof looks
  icon: LucideIcon
  children: ReactNode
}) {
  return (
    <div className={cn('flex gap-2.5 rounded-lg border px-3 py-2.5 text-sm', looks[look])}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0">{children}</p>
    </div>
  )
}
