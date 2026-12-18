import { Link } from '@tanstack/react-router'
import { ListChecks } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MemoOriginLabel } from '@/api/generated/types.gen'
import { useTerms } from '@/features/terms/terms'
import { al } from './messages'

/**
 * "Raised from action BRC A9/2026 (Board Risk Committee)" at the top of a memo (flow AP, design §1.11 T6): the reference
 * links to the action only for readers who see it (the server gives its id to them alone); others read the words.
 */
export function MemoOrigins({ labels }: { labels: MemoOriginLabel[] | undefined }) {
  const intl = useIntl()
  const terms = useTerms()
  const actions = (labels ?? []).filter((o) => o.recordType === 'ACTION')
  if (!actions.length) return null
  return (
    <ul aria-label={intl.formatMessage(al.origins, terms)} className="mb-4 flex flex-col gap-1">
      {actions.map((o) => {
        const words = intl.formatMessage(o.kind === 'RAISED_FROM' ? al.raisedFrom : al.linkedTo, {
          reference: o.reference,
          committee: o.owner,
        })
        return (
          <li key={`${o.kind}-${o.reference}`} className="flex items-center gap-2 text-lg">
            <ListChecks aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            {o.recordId ? (
              <Link
                to="/actions/$actionId"
                params={{ actionId: o.recordId }}
                className="inline-flex items-center underline underline-offset-4"
              >
                {words}
              </Link>
            ) : (
              <span>{words}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
