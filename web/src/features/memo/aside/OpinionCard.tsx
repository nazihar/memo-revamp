import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { mm } from '../memo-messages'
import { cm } from './aside-messages'
import { DecisionBar, type Decided } from './DecisionBar'
import type { NextTaskOffer } from '../next/useNextTask'
import { TaskLines } from './DecisionCard'
import { CardFrame, DueBadge } from './state-card'
import { currentStep } from './steps'

/**
 * **Your opinion** or **Your answer** (redesign E05 design §6): first in the right column of a reader asked for an
 * opinion (OPINION) or asked a question (CLARIFY). What was asked leads the Overview (T12); here are "Give your opinion"
 * or "Answer" (`DecisionBar`) and the task's state lines. On a phone [bar] says the button is in the bottom bar.
 */
export function OpinionCard({
  view,
  me,
  bar = false,
  inReview = false,
  onDecided,
  nextTask,
}: {
  view: MemoView
  me: string | undefined
  bar?: boolean
  /** In review (the `Memo` board): the task's state lines are in the banner above the tabs. */
  inReview?: boolean
  onDecided: Decided
  nextTask?: NextTaskOffer | undefined
}) {
  const intl = useIntl()
  const task = view.myTask
  if (!task) return null
  const answer = task.role === 'CLARIFY'
  return (
    <CardFrame
      id="memo-opinion"
      title={intl.formatMessage(answer ? cm.yourAnswer : cm.yourOpinion)}
      sub={intl.formatMessage(answer ? mm.roleClarify : mm.roleOpinion)}
      end={<DueBadge dueAt={currentStep(view, me)?.dueAt ?? view.dueAt} />}
      strong
    >
      {inReview ? null : <TaskLines task={task} allowed={view.allowedActions} />}
      {bar ? null : <DecisionBar view={view} onDecided={onDecided} nextTask={nextTask} />}
    </CardFrame>
  )
}
