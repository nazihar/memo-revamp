import { useIntl, type IntlShape } from 'react-intl'
import type { OverviewLead } from '../page/memo-page-state'
import type { Ending, OutcomeFacts, RoundAction } from './outcome-facts'
import { om } from './overview-messages'
import { AuthorLine, OverviewCard, Remark } from './OverviewCard'

function time(intl: IntlShape, at: string): string {
  return intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
}

/** "{position} · {time} · on document version {n}", leaving out what is not known. */
function authorDetail(intl: IntlShape, action: RoundAction, position: string | undefined): string {
  const at = time(intl, action.occurredAt)
  const version = action.documentNumber ?? undefined
  if (position) {
    return version
      ? intl.formatMessage(om.authorLineVersion, { position, time: at, version })
      : intl.formatMessage(om.authorLine, { position, time: at })
  }
  return version
    ? intl.formatMessage(om.timeLineVersion, { time: at, version })
    : intl.formatMessage(om.timeLine, { time: at })
}

/** A remark that led to the memo's state, with who wrote it: What to change, Reason for … (§5.3). */
function ReasonCard({ title, ending }: { title: string; ending: Ending }) {
  const intl = useIntl()
  const { action } = ending
  return (
    <OverviewCard title={title} lead>
      {action.remark ? (
        <Remark>{action.remark}</Remark>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(om.noReason)}</p>
      )}
      <AuthorLine name={action.actor.name} detail={authorDetail(intl, action, ending.position)} />
    </OverviewCard>
  )
}

/**
 * The card that leads the Overview (redesign E05 T12, design §5.3) when `model.lead` names it: What to change, on a memo
 * returned to someone else. An ended memo's page leads with How it ended (`ended/HowItEnded`) instead, and the question
 * asked of a reader in review is in the banner above the tabs (`review/TaskBanner`). Nothing until the facts load.
 */
export function LeadCards({ lead, facts }: { lead: readonly OverviewLead[]; facts: OutcomeFacts | undefined }) {
  const intl = useIntl()
  const ending = facts?.ending
  if (!lead.includes('whatToChange') || !ending) return null
  return <ReasonCard title={intl.formatMessage(om.whatToChange)} ending={ending} />
}
