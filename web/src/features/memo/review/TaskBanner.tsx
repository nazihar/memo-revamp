import { Ban, CircleHelp, Clock3, type LucideIcon } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { taskLineWords } from '../aside/task-lines'
import { currentStep, dueWords, stepLine, stepTime } from '../aside/steps'
import { isOverdue } from '../due'
import { mm } from '../memo-messages'
import type { OutcomeFacts } from '../overview/outcome-facts'
import { rvm, rvmv } from './review-messages'

type Tone = 'info' | 'warn' | 'neutral'

const BOX: Record<Tone, string> = {
  info: 'border-info-border bg-info-bg',
  warn: 'border-status-warn-border bg-status-warn-bg',
  neutral: 'border-border bg-sidebar',
}
const TEXT: Record<Tone, string> = { info: 'text-info-fg', warn: 'text-status-warn-fg', neutral: 'text-text-2' }
const EDGE: Record<Tone, string> = {
  info: 'border-info-border',
  warn: 'border-status-warn-border',
  neutral: 'border-border',
}

/**
 * **Waiting for your decision** (the `Memo` board, 2026-12-14): above the tabs of a reader with a task while the memo
 * is in review, what is asked of them. A decider sees their step, since when they have it and when it is due (amber
 * once overdue), with the task's state under it: shared (with Claim or Release), blocked, or held by the question they
 * asked. A reader asked for an opinion or a question sees who asked, and the question quoted. A reader with no task
 * sees **Where it is now** instead (`progress/StatusLine`).
 */
export function TaskBanner({
  view,
  me,
  facts,
  busy,
  onClaim,
}: {
  view: MemoView
  me: string | undefined
  facts: OutcomeFacts | undefined
  busy: boolean
  onClaim: (release: boolean) => void
}) {
  const intl = useIntl()
  const task = view.myTask
  if (!task) return null
  const step = currentStep(view, me)
  const due = step?.dueAt ?? view.dueAt
  const overdue = isOverdue(due)
  const allowed = view.allowedActions

  let title: string
  let line: string | undefined
  let quote: string | undefined
  let Icon: LucideIcon = Clock3
  if (task.role === 'DECIDE') {
    title = intl.formatMessage(task.waiting ? rvm.waitingForAnswer : rvm.waitingForYou)
    if (task.waiting) Icon = CircleHelp
    if (task.blocked) Icon = Ban
    line = [
      stepLine(intl, view, me),
      step?.since ? intl.formatMessage(rvmv.withYouSince, { time: stepTime(intl, step.since) }) : undefined,
      due ? dueWords(intl, due) : undefined,
    ]
      .filter(Boolean)
      .join(' · ')
  } else {
    // An opinion or a question: who asked, when, and what.
    const asked = facts?.question
    const opinion = task.role === 'OPINION'
    Icon = CircleHelp
    title = asked
      ? intl.formatMessage(opinion ? rvmv.askedOpinion : rvmv.askedQuestion, { name: asked.actor.name })
      : intl.formatMessage(opinion ? mm.roleOpinion : mm.roleClarify)
    line = [asked ? stepTime(intl, asked.occurredAt) : undefined, stepLine(intl, view, me)].filter(Boolean).join(' · ')
    quote = asked?.remark ?? undefined
  }
  const extra = taskLineWords(intl, task, allowed, false)
  const claim = allowed.includes('CLAIM') ? 'claim' : allowed.includes('RELEASE') ? 'release' : undefined
  const tone: Tone = task.blocked ? 'neutral' : overdue ? 'warn' : 'info'

  return (
    <section
      aria-label={intl.formatMessage(task.role === 'DECIDE' ? rvm.waitingForYou : rvm.whatYouAreAsked)}
      className={cn('flex flex-col gap-3 rounded-lg border px-4 py-3.5 max-sm:p-3', BOX[tone])}
    >
      <div className="flex items-start gap-3.5 max-sm:gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-md bg-card max-sm:size-8',
            TEXT[tone],
          )}
        >
          <Icon className="size-[18px] max-sm:size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-[0.9375rem] leading-[22px] font-semibold max-sm:text-sm max-sm:leading-5">{title}</p>
          {line ? <p className={cn('text-[0.8125rem]', TEXT[tone])}>{line}</p> : null}
        </div>
      </div>
      {quote ? (
        <blockquote
          dir="auto"
          className={cn(
            'rounded-md border bg-card px-3.5 py-2.5 text-sm leading-[22px] whitespace-pre-line text-foreground max-sm:px-3',
            EDGE[tone],
          )}
        >
          {quote}
        </blockquote>
      ) : null}
      {extra.length > 0 || claim ? (
        <div
          role="status"
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-card px-3.5 py-2.5 max-sm:px-3',
            EDGE[tone],
          )}
        >
          <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-0.5 text-[0.8125rem] text-text-1">
            {extra.map((words) => (
              <p key={words}>{words}</p>
            ))}
          </div>
          {claim ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                onClaim(claim === 'release')
              }}
            >
              {intl.formatMessage(claim === 'release' ? rvm.release : rvm.claim)}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
