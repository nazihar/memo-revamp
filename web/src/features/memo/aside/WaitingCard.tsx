import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { initialsOf } from '@/features/auth/account-menu'
import { pmv } from '@/features/forums/papers-messages'
import type { DecisionKind } from '../decide/decision-kinds'
import { actionButtons } from '../memo-messages'
import { cm, cmv } from './aside-messages'
import { CardFrame, DueBadge } from './state-card'
import { currentStep, stepTime } from './steps'

/**
 * **Waiting for approval** (redesign E05 design §6, the `Sent` board): first in the right column of the initiator or a
 * co-author while the memo is in review. Where it is ("Step 3 of 5 · round 2"), who has it and since when with the due
 * badge (or the committee holding it), then **Recall to change it** while nobody has acted in this round, and
 * **Withdraw**, which says why recalling is gone once someone has acted. Both from `allowedActions`.
 */
export function WaitingCard({ view, onAction }: { view: MemoView; onAction: (kind: DecisionKind) => void }) {
  const intl = useIntl()
  const step = currentStep(view, undefined)
  const recall = view.allowedActions.includes('RECALL')
  const withdraw = view.allowedActions.includes('WITHDRAW')
  const holder = step?.who[0] ?? view.holders[0]
  const detail = [
    step?.title,
    step?.since ? intl.formatMessage(cmv.hasItSince, { time: stepTime(intl, step.since) }) : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <CardFrame
      id="memo-waiting"
      title={intl.formatMessage(cm.waitingForApproval)}
      sub={step ? intl.formatMessage(cmv.stepOfRound, { n: step.ordinal, m: step.of, round: view.round }) : undefined}
      end={<DueBadge dueAt={step?.dueAt ?? view.dueAt} />}
      strong
    >
      {view.withForum ? (
        // A memo waiting for a committee's decision has no holder (ADR-0058): the committee holds it.
        <p className="text-sm font-medium">{intl.formatMessage(pmv.withForum, { committee: view.withForum })}</p>
      ) : holder ? (
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-text-2"
          >
            {initialsOf(holder.name)}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">{holder.name}</span>
            {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
          </span>
        </div>
      ) : null}
      {recall || withdraw ? (
        <div className="flex flex-col gap-2 border-t pt-3">
          {recall ? (
            <>
              <Button
                size="lg"
                variant="outline"
                onClick={() => {
                  onAction('recall')
                }}
              >
                {intl.formatMessage(cm.recall)}
              </Button>
              <p className="text-xs text-muted-foreground">{intl.formatMessage(cm.recallHint)}</p>
            </>
          ) : null}
          {withdraw ? (
            <Button
              size="lg"
              variant="outline"
              className="text-status-danger-fg hover:text-status-danger-fg"
              onClick={() => {
                onAction('withdraw')
              }}
            >
              {intl.formatMessage(actionButtons.withdraw)}
            </Button>
          ) : null}
          {withdraw && !recall ? (
            <p className="text-xs text-muted-foreground">{intl.formatMessage(cm.withdrawHint)}</p>
          ) : null}
        </div>
      ) : null}
    </CardFrame>
  )
}
