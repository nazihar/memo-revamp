import { useQuery } from '@tanstack/react-query'
import { Check, Minus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listMemoForumSubmissionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, StepProgressView, SubmissionResponse } from '@/api/generated/types.gen'
import { isOpen } from '@/features/forums/papers'
import { cn } from '@/lib/utils'
import { isOverdue } from '../due'
import { actionLabels } from '../memo-messages'
import { cm, cmv } from './aside-messages'
import { CardFrame } from './state-card'
import { askedWords, dueWords, heldBy, stepDay, stepTime } from './steps'

/** The steps whose state ends the route: the header says where it stopped. */
const STOPPED_AT = new Set<StepProgressView['state']>(['REJECTED', 'STOPPED', 'RETURNED'])

/**
 * **Approvers** (redesign E05 design §6): the route's progress (`MemoView.progress`, X4) as numbered markers joined by a
 * line, each step with its title, who holds it and where it stands: done with whom and when, waiting for the reader or
 * someone else with the due words, a committee step with its meeting's date (from the committee submissions, research
 * Q1), returned, rejected, stopped, not reached or planned. The current step is said in words too, never by colour alone.
 *
 * The header says "In order · round {n}" in review, "Stopped at step {n}" once ended, "Never submitted" for a discarded
 * draft ("Planned approvers"); [end] replaces it (Edit on a returned memo). A returned memo's results are "shown for
 * reference" under the steps. [children] go last (Who approves this?).
 */
export function RouteProgress({
  view,
  me,
  end,
  children,
}: {
  view: MemoView
  me: string | undefined
  end?: ReactNode
  children?: ReactNode
}) {
  const intl = useIntl()
  const committees = view.progress.some((s) => s.forum)
  const papers = useQuery({ ...listMemoForumSubmissionsOptions({ path: { memoId: view.id } }), enabled: committees })
  if (view.progress.length === 0 && !end && !children) return null
  const discarded = view.status === 'DISCARDED'
  const stopped = view.progress.find((s) => STOPPED_AT.has(s.state))
  let header: ReactNode = end
  if (header === undefined) {
    const words =
      view.status === 'IN_REVIEW'
        ? intl.formatMessage(cmv.inOrder, { round: view.round })
        : discarded
          ? intl.formatMessage(cm.neverSubmitted)
          : stopped && view.status !== 'RETURNED'
            ? intl.formatMessage(cmv.stoppedAt, { n: stopped.ordinal })
            : undefined
    header = words ? <span className="text-xs text-muted-foreground">{words}</span> : undefined
  }
  return (
    <CardFrame id="memo-route" title={intl.formatMessage(discarded ? cm.plannedApprovers : cm.approvers)} end={header}>
      {view.progress.length > 0 ? (
        <ol aria-label={intl.formatMessage(cm.stepsLabel)} className="flex flex-col">
          {view.progress.map((step, i) => (
            <Step
              key={`${String(step.round)}-${String(step.ordinal)}-${step.title}`}
              step={step}
              last={i === view.progress.length - 1}
              me={me}
              status={view.status}
              meeting={meetingOf(step, papers.data)}
              held={heldBy(view.progress[i - 1], step)}
            />
          ))}
        </ol>
      ) : null}
      {view.status === 'RETURNED' && view.progress.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {intl.formatMessage(cmv.returnedRound, { round: view.round, next: view.round + 1 })}
        </p>
      ) : null}
      {children}
    </CardFrame>
  )
}

/** The date of the meeting a committee step's paper is placed on, while the paper is open. */
function meetingOf(step: StepProgressView, papers: SubmissionResponse[] | undefined): string | undefined {
  const forum = step.forum
  if (!forum || !papers) return undefined
  const paper = papers.find(
    (p) => (forum.id ? p.forumId === forum.id : p.forumName === forum.name) && isOpen(p) && p.meetingDate,
  )
  return paper?.meetingDate ?? undefined
}

/** "18 Nov" for a meeting's day (a date without a time, so read as such). */
function meetingDay(intl: IntlShape, date: string): string {
  return intl.formatDate(`${date.slice(0, 10)}T00:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function Step({
  step,
  last,
  me,
  status,
  meeting,
  held,
}: {
  step: StepProgressView
  last: boolean
  me: string | undefined
  status: MemoView['status']
  meeting: string | undefined
  held: boolean
}) {
  const intl = useIntl()
  const mine = me !== undefined && step.who.some((w) => w.id === me)
  const who = step.askedBy
    ? askedWords(intl, step, step.askedBy.name)
    : step.forum
      ? step.forum.waits
        ? intl.formatMessage(cm.waitsForCommittee)
        : undefined
      : step.who.length > 0
        ? step.who.map((w) => (w.id === me ? intl.formatMessage(cmv.you, { name: w.name }) : w.name)).join(', ')
        : intl.formatMessage(cm.positionHolder)
  const line = held ? intl.formatMessage(cm.afterCommittee) : stateLine(intl, step, { mine, status, meeting })
  const overdueForMe = step.state === 'CURRENT' && mine && isOverdue(step.dueAt)
  return (
    <li className="flex gap-2.5">
      <div aria-hidden="true" className="flex w-5 shrink-0 flex-col items-center">
        <Marker step={step} />
        {last ? null : (
          <span className={cn('my-0.5 min-h-4 w-0.5 flex-1', step.state === 'DONE' ? 'bg-primary' : 'bg-border')} />
        )}
      </div>
      <div className={cn('flex min-w-0 flex-col gap-px', last ? 'pb-0' : 'pb-3.5')}>
        <span
          className={cn(
            'text-sm font-medium',
            (step.state === 'NOT_REACHED' || step.state === 'PLANNED') && 'text-muted-foreground',
          )}
        >
          {step.title}
          {step.state === 'CURRENT' ? <span className="sr-only"> {intl.formatMessage(cm.currentStep)}</span> : null}
        </span>
        {who ? <span className="text-xs text-muted-foreground">{who}</span> : null}
        {line ? (
          <span
            className={cn(
              'mt-0.5 text-xs',
              overdueForMe
                ? 'font-medium text-status-danger-fg'
                : step.state === 'RETURNED'
                  ? 'font-medium text-status-warn-fg'
                  : step.state === 'CURRENT' || step.state === 'STOPPED'
                    ? 'font-medium text-foreground'
                    : 'text-muted-foreground',
            )}
          >
            {line}
          </span>
        ) : null}
      </div>
    </li>
  )
}

/** The step's state line (design §6's table). */
function stateLine(
  intl: IntlShape,
  step: StepProgressView,
  { mine, status, meeting }: { mine: boolean; status: MemoView['status']; meeting: string | undefined },
): string | undefined {
  const at = step.actedAt ? stepTime(intl, step.actedAt) : undefined
  switch (step.state) {
    case 'DONE': {
      const outcome = intl.formatMessage(
        step.outcome === 'APPROVED'
          ? actionLabels.APPROVE
          : step.outcome === 'RETURNED'
            ? actionLabels.RETURN
            : actionLabels.RECOMMEND,
      )
      if (!at) return outcome
      // A group decided by one of several: say who.
      return step.actedBy && step.who.length > 1
        ? intl.formatMessage(cmv.outcomeBy, { outcome, name: step.actedBy.name, time: at })
        : intl.formatMessage(cmv.outcomeAt, { outcome, time: at })
    }
    case 'CURRENT': {
      if (step.forum) {
        return meeting
          ? intl.formatMessage(cmv.meetingOf, { date: meetingDay(intl, meeting) })
          : step.since
            ? intl.formatMessage(cmv.hasItSince, { time: stepTime(intl, step.since) })
            : undefined
      }
      const due = step.dueAt ? dueWords(intl, step.dueAt) : undefined
      if (mine) return due ? intl.formatMessage(cmv.waitingForYouDue, { due }) : intl.formatMessage(cm.waitingForYou)
      if (due) return intl.formatMessage(cmv.hasItDue, { due })
      return step.since ? intl.formatMessage(cmv.hasItSince, { time: stepTime(intl, step.since) }) : undefined
    }
    case 'UPCOMING':
      return step.forum && meeting
        ? intl.formatMessage(cmv.notYetMeeting, { date: meetingDay(intl, meeting) })
        : intl.formatMessage(cm.notYet)
    case 'RETURNED':
      return step.actedAt ? intl.formatMessage(cmv.returnedIt, { date: stepDay(intl, step.actedAt) }) : undefined
    case 'REJECTED':
      return at ? intl.formatMessage(cmv.rejectedAt, { time: at }) : undefined
    case 'STOPPED':
      return at
        ? intl.formatMessage(status === 'CANCELLED' ? cmv.stoppedCancelled : cmv.stoppedWithdrawn, { time: at })
        : undefined
    case 'NOT_REACHED':
      return intl.formatMessage(cm.notReached)
    case 'PLANNED':
      return intl.formatMessage(cm.planned)
  }
}

/** The step's marker: a tick when done, a ring with a dot for the current step, a cross, a dash, or its number. */
function Marker({ step }: { step: StepProgressView }) {
  const ring = 'flex size-5 items-center justify-center rounded-full'
  switch (step.state) {
    case 'DONE':
      return (
        <span className={cn(ring, 'bg-primary text-primary-foreground')}>
          <Check className="size-3" strokeWidth={3} />
        </span>
      )
    case 'CURRENT':
      return (
        <span className={cn(ring, 'border-2 border-primary bg-background')}>
          <span className="size-2 rounded-full bg-primary" />
        </span>
      )
    case 'REJECTED':
      return (
        <span className={cn(ring, 'bg-destructive text-destructive-foreground')}>
          <X className="size-3" strokeWidth={3} />
        </span>
      )
    case 'STOPPED':
      return (
        <span className={cn(ring, 'border-[1.5px] border-text-3 text-text-3')}>
          <Minus className="size-2.5" strokeWidth={4} />
        </span>
      )
    case 'RETURNED':
      return (
        <span
          className={cn(
            ring,
            'border-[1.5px] border-status-warn-border bg-status-warn-bg text-xs font-semibold text-status-warn-fg',
          )}
        >
          {step.ordinal}
        </span>
      )
    case 'NOT_REACHED':
    case 'PLANNED':
      return <span className={cn(ring, 'border-[1.5px] border-dashed border-border-strong')} />
    case 'UPCOMING':
      return (
        <span className={cn(ring, 'border-[1.5px] border-border-strong text-xs font-semibold text-text-3')}>
          {step.ordinal}
        </span>
      )
  }
}
