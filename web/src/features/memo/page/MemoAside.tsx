import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { pm } from './page-messages'

/**
 * The right column (design §4.4): from 1024 px a column of 320–380 px beside the tabs; narrower, under them. Its parts
 * come in this order and nothing else goes in it (Rules §5):
 * 1. the state's card (T11; on phones the page puts it before the tabs instead, §4.5);
 * 2. Approvers (T11's `RouteProgress`);
 * 3. Committees (when there are papers);
 * 4. People with access (T15);
 * 5. Co-authors (T15);
 * 6. Declared interests (T15).
 */
export function MemoAside({ children, sticky = false }: { children: ReactNode; sticky?: boolean }) {
  const intl = useIntl()
  return (
    <aside
      aria-label={intl.formatMessage(pm.about)}
      // The `Returned` board keeps Back with you (and its Resubmit) in view beside the Overview, from 1024 px.
      className={cn('flex min-w-0 flex-col gap-6', sticky && 'lg:sticky lg:top-4 lg:self-start')}
    >
      {children}
    </aside>
  )
}

/** A card of the page with its heading and an optional lead, as the memo page has drawn them since Phase 1. */
export function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section className="rounded-md border p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {lead ? <p className="mb-3 text-sm text-muted-foreground">{lead}</p> : <div className="mb-3" />}
      {children}
    </section>
  )
}
