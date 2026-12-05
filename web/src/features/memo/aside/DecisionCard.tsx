import { useIntl } from 'react-intl'
import type { MemoView, TaskRef } from '@/api/generated/types.gen'
import { mm } from '../memo-messages'
import { cm, cmv } from './aside-messages'
import { DecisionBar, type Decided } from './DecisionBar'
import type { NextTaskOffer } from '../next/useNextTask'
import { CardFrame, DueBadge } from './state-card'
import { currentStep, stepLine } from './steps'

const BLOCKED = {
  NO_CLEARANCE: cm.blockedNoClearance,
  INACTIVE: cm.blockedInactive,
  UNRESOLVED: cm.blockedUnresolved,
} as const

/**
 * **Your decision** (redesign E05 design §6), first in the right column of a reader with a DECIDE task: the step ("Head
 * of Credit review · step 3 of 5") with its due badge, the decisions (`DecisionBar`), and the task's state lines: why a
 * blocked task waits, whether a shared one is claimed, and that a question asked holds the decision. Claim and Release
 * are in the header's More options (§4.1). On a phone [bar] says the decisions are in the bottom bar instead (§4.5).
 */
export function DecisionCard({
  view,
  me,
  bar = false,
  onDecided,
  nextTask,
}: {
  view: MemoView
  me: string | undefined
  bar?: boolean
  onDecided: Decided
  nextTask?: NextTaskOffer | undefined
}) {
  const intl = useIntl()
  const task = view.myTask
  if (!task) return null
  return (
    <CardFrame
      id="memo-decision"
      title={intl.formatMessage(cm.yourDecision)}
      sub={stepLine(intl, view, me)}
      end={<DueBadge dueAt={currentStep(view, me)?.dueAt ?? view.dueAt} />}
      strong
    >
      <TaskLines task={task} allowed={view.allowedActions} />
      {bar ? null : <DecisionBar view={view} onDecided={onDecided} nextTask={nextTask} />}
    </CardFrame>
  )
}

/** Why a blocked task waits, who works on a shared one, and a question waiting for its answer (as before E05). */
export function TaskLines({ task, allowed }: { task: TaskRef; allowed: MemoView['allowedActions'] }) {
  const intl = useIntl()
  const lines: string[] = []
  if (task.blocked) lines.push(intl.formatMessage(BLOCKED[task.blocked]))
  if (task.shared) {
    lines.push(
      allowed.includes('RELEASE')
        ? intl.formatMessage(cm.claimedShort)
        : task.claimedBy
          ? intl.formatMessage(cmv.claimedBy, { name: task.claimedBy.name })
          : intl.formatMessage(cm.sharedShort),
    )
  }
  if (task.waiting) lines.push(intl.formatMessage(mm.waitingForAnswer))
  if (lines.length === 0) return null
  return (
    <div role="status" className="flex flex-col gap-1 text-sm text-muted-foreground">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}
