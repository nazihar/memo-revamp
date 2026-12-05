import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { actionLabels } from '../memo-messages'
import { OverviewCard, Remark } from './OverviewCard'
import type { Ending } from './outcome-facts'
import { om } from './overview-messages'

/**
 * Final decision (redesign E05 T12, design §5.3, the `Approved` and `Closed` boards): the last approval's person, the
 * position they held, the decision, when, and their remark.
 */
export function FinalDecision({ approval }: { approval: Ending }) {
  const intl = useIntl()
  const { action } = approval
  return (
    <OverviewCard title={intl.formatMessage(om.finalDecision)}>
      <p className="flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
        <span className="font-medium">{action.actor.name}</span>
        {approval.position ? <span className="text-muted-foreground">{approval.position}</span> : null}
        <Badge tone="muted">{intl.formatMessage(actionLabels[action.kind])}</Badge>
        <span className="text-muted-foreground">
          {intl.formatDate(action.occurredAt, { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
      </p>
      {action.remark ? <Remark>{action.remark}</Remark> : null}
    </OverviewCard>
  )
}
