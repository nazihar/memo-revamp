import { CircleCheck, CircleMinus, CircleX, Undo2, type LucideIcon } from 'lucide-react'
import { useIntl, type IntlShape } from 'react-intl'
import type { MemoClosingView, MemoView } from '@/api/generated/types.gen'
import { Alert } from '@/components/ui/alert'
import { cn } from '@/lib/utils'
import type { OutcomeModel } from '../page/memo-page-state'
import type { Ending, OutcomeFacts } from './outcome-facts'
import { om } from './overview-messages'

const TONES: Record<OutcomeModel['tone'], { className: string; icon: LucideIcon }> = {
  ok: { className: 'border-status-ok-border bg-status-ok-bg text-status-ok-fg', icon: CircleCheck },
  danger: { className: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg', icon: CircleX },
  warn: { className: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg', icon: Undo2 },
  neutral: { className: 'border-border bg-status-neutral-bg text-status-neutral-fg', icon: CircleMinus },
}

const DAY_MS = 86_400_000

function when(intl: IntlShape, at: string | null | undefined): string {
  return at ? intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' }) : ''
}

/** "Name, Position", "you, Name" or "Name, administrator", as the boards name who ended the memo. */
function whoOf(intl: IntlShape, ending: Ending, me: string | undefined, administrator = false): string {
  const { actor } = ending.action
  if (me && actor.id === me) return intl.formatMessage(om.whoYou, { name: actor.name })
  if (administrator) return intl.formatMessage(om.whoAdministrator, { name: actor.name })
  return ending.position
    ? intl.formatMessage(om.whoPosition, { name: actor.name, position: ending.position })
    : actor.name
}

/** "Closed by {who}" ("you, {name}" for the reader), or "Closed automatically" when no person closed it (E11 T6). */
function closerOf(intl: IntlShape, closing: MemoClosingView, me: string | undefined): string {
  const by = closing.automatic ? undefined : closing.by
  if (!by) return intl.formatMessage(om.closedAutomatically)
  const who = me && by.id === me ? intl.formatMessage(om.whoYou, { name: by.name }) : by.name
  return intl.formatMessage(om.closedBy, { who })
}

/** "by {who}", with "at step {n} of {m}" (or "while it waited at …") when the step is known. */
function byLine(intl: IntlShape, ending: Ending | undefined, who: string, waiting = false): string | undefined {
  if (!ending) return undefined
  const step = ending.step
  if (!step) return intl.formatMessage(om.by, { who })
  return intl.formatMessage(waiting ? om.byWhileWaiting : om.byAtStep, { who, step: step.ordinal, steps: step.of })
}

/**
 * The parts of the bar: the sentence with the date, who closed it (a closed memo: "Closed by {who}" or "Closed
 * automatically", redesign E11 T6), the "by …" line, and the second sentence (§3).
 */
function outcomeLines(
  intl: IntlShape,
  view: MemoView,
  model: OutcomeModel,
  facts: OutcomeFacts | undefined,
  me: string | undefined,
): { title: string; closer?: string; by?: string; next?: string } | null {
  const ending = facts?.ending
  const at = ending?.action.occurredAt ?? view.endedAt ?? view.updatedAt
  const date = when(intl, at)
  switch (view.status) {
    case 'RETURNED':
      return {
        title: intl.formatMessage(model.toYou ? om.returnedToYou : om.returnedToAuthor, { date }),
        by: ending ? byLine(intl, ending, whoOf(intl, ending, me)) : undefined,
        next: model.toYou ? intl.formatMessage(om.returnedNext) : undefined,
      }
    case 'APPROVED': {
      const approval = facts?.finalApproval ?? ending
      const done = view.progress.filter((p) => p.state === 'DONE').length
      const steps = view.progress[0]?.of ?? view.progress.length
      const days =
        view.submittedAt && view.endedAt
          ? Math.max(0, Math.floor((Date.parse(view.endedAt) - Date.parse(view.submittedAt)) / DAY_MS))
          : undefined
      const rounds = Math.max(1, view.round)
      return {
        title: intl.formatMessage(om.approvedOn, { date: when(intl, view.endedAt ?? at) }),
        by: approval ? intl.formatMessage(om.approvedBy, { who: whoOf(intl, approval, me) }) : undefined,
        next:
          steps > 0
            ? days === undefined
              ? intl.formatMessage(om.approvedFactsNoDays, { done, steps, rounds })
              : intl.formatMessage(om.approvedFacts, { done, steps, rounds, days })
            : undefined,
      }
    }
    case 'CLOSED': {
      const approval = facts?.finalApproval
      const closing = view.closing
      return {
        title: intl.formatMessage(om.closedOn, {
          date: when(intl, closing?.at ?? view.closedAt ?? view.endedAt ?? at),
        }),
        closer: closing ? closerOf(intl, closing, me) : undefined,
        by: approval
          ? intl.formatMessage(om.closedApproved, {
              date: when(intl, approval.action.occurredAt),
              who: whoOf(intl, approval, me),
            })
          : undefined,
        next: intl.formatMessage(om.closedNext),
      }
    }
    case 'REJECTED':
      return {
        title: intl.formatMessage(om.rejectedOn, { date }),
        by: ending ? byLine(intl, ending, whoOf(intl, ending, me)) : undefined,
        next: intl.formatMessage(om.endedNext),
      }
    case 'WITHDRAWN':
      return {
        title: intl.formatMessage(om.withdrawnOn, { date }),
        by: ending ? byLine(intl, ending, whoOf(intl, { ...ending, position: undefined }, me), true) : undefined,
        next: intl.formatMessage(om.withdrawnNext),
      }
    case 'CANCELLED':
      return {
        title: intl.formatMessage(om.cancelledOn, { date }),
        by: ending ? byLine(intl, ending, whoOf(intl, ending, me, true), true) : undefined,
        next: intl.formatMessage(om.endedNext),
      }
    case 'DISCARDED': {
      // Only the initiator discards a draft, and only they see it afterwards.
      const name = view.initiator?.name
      const who =
        name && me && view.initiator?.id === me
          ? intl.formatMessage(om.whoYou, { name })
          : (name ?? intl.formatMessage(om.you))
      return {
        title: intl.formatMessage(om.discardedOn, { date: when(intl, view.endedAt ?? view.updatedAt) }),
        by: intl.formatMessage(om.by, { who }),
        next: intl.formatMessage(om.discardedNext),
      }
    }
    default:
      return null
  }
}

/**
 * The outcome bar (redesign E05 T12, design §4.2): under the header of a memo that has ended, or that is back with its
 * author. The tone of §3 (green approved, red rejected, amber returned, grey for the rest), and always words: the
 * sentence with the date, who and at which step ("at step {n} of {m}", from `progress`), and what it means now.
 */
export function OutcomeBar({
  view,
  model,
  facts,
  me,
}: {
  view: MemoView
  model: OutcomeModel
  facts: OutcomeFacts | undefined
  me: string | undefined
}) {
  const intl = useIntl()
  const lines = outcomeLines(intl, view, model, facts, me)
  if (!lines) return null
  const tone = TONES[model.tone]
  const Icon = tone.icon
  return (
    <Alert
      role="status"
      data-outcome={model.tone}
      className={cn('mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[0.8125rem]', tone.className)}
    >
      <span className="inline-flex items-center gap-2 font-semibold">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {lines.title}
      </span>
      {lines.closer ? <span>{lines.closer}</span> : null}
      {lines.by ? <span>{lines.by}</span> : null}
      {lines.next ? <span>{lines.next}</span> : null}
    </Alert>
  )
}
