import { ArrowRight } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MemoView, TaskRef } from '@/api/generated/types.gen'
import { nextWords } from '../review/next-step'
import { cm } from './aside-messages'
import { DecisionBar, type Decided } from './DecisionBar'
import type { NextTaskOffer } from '../next/useNextTask'
import { CardFrame, DueBadge } from './state-card'
import { currentStep, stepLine } from './steps'
import { taskLineWords } from './task-lines'

/**
 * **Your decision** (redesign E05 design §6), first in the right column of a reader with a DECIDE task: the step ("Head
 * of Credit review · step 3 of 5") with its due badge, the decisions (`DecisionBar`), and the task's state lines: why a
 * blocked task waits, whether a shared one is claimed, and that a question asked holds the decision. Claim and Release
 * are in the header's More options (§4.1). On a phone [bar] says the decisions are in the bottom bar instead (§4.5).
 *
 * In review (the `Memo` board, 2026-12-14, [inReview]) the task's state lines are in the banner above the tabs, and a
 * line under the decisions says what deciding does next ("Approving sends it to …", or that the reader is the last
 * approver).
 */
export function DecisionCard({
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
  inReview?: boolean
  onDecided: Decided
  nextTask?: NextTaskOffer | undefined
}) {
  const intl = useIntl()
  const task = view.myTask
  if (!task) return null
  const next = inReview ? nextWords(intl, view, me) : undefined
  return (
    <CardFrame
      id="memo-decision"
      title={intl.formatMessage(cm.yourDecision)}
      sub={stepLine(intl, view, me)}
      end={<DueBadge dueAt={currentStep(view, me)?.dueAt ?? view.dueAt} />}
      strong
    >
      {inReview ? null : <TaskLines task={task} allowed={view.allowedActions} />}
      {bar ? null : <DecisionBar view={view} onDecided={onDecided} nextTask={nextTask} />}
      {next && !bar ? (
        <p className="flex items-start gap-2 rounded-md border border-hover bg-sidebar px-3 py-2.5 text-[0.8125rem] leading-[19px] text-text-2">
          <ArrowRight aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
          <span>{next.long}</span>
        </p>
      ) : null}
    </CardFrame>
  )
}

/** The task's state lines (`taskLineWords`), as a status under the card's heading. */
export function TaskLines({ task, allowed }: { task: TaskRef; allowed: MemoView['allowedActions'] }) {
  const intl = useIntl()
  const lines = taskLineWords(intl, task, allowed)
  if (lines.length === 0) return null
  return (
    <div role="status" className="flex flex-col gap-1 text-sm text-muted-foreground">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}
