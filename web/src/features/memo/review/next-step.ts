import type { IntlShape } from 'react-intl'
import type { MemoView, StepProgressView } from '@/api/generated/types.gen'
import { currentStep } from '../aside/steps'
import { rvm, rvmv } from './review-messages'

/**
 * The step a decision on [me]'s step sends the memo to: the first step still to come after it. `null` when nothing
 * comes after it and no other step of the round is still open, so [me] is the last approver; undefined when the route
 * does not place the reader.
 */
export function nextStepOf(
  view: Pick<MemoView, 'progress'>,
  me: string | undefined,
): StepProgressView | null | undefined {
  const mine = currentStep(view, me)
  if (!mine || !me || !mine.who.some((w) => w.id === me)) return undefined
  const next = view.progress
    .filter((s) => s.state === 'UPCOMING' && s.ordinal > mine.ordinal)
    .sort((a, b) => a.ordinal - b.ordinal)[0]
  if (next) return next
  const othersOpen = view.progress.some((s) => s !== mine && s.state === 'CURRENT')
  return othersOpen ? undefined : null
}

/** Who has a step: its committee, its one person with their position, or its position or group by name. */
function whoOf(intl: IntlShape, step: StepProgressView): string {
  if (step.forum) return step.forum.name
  const only = step.who.length === 1 ? step.who[0] : undefined
  if (only && only.name !== step.title)
    return intl.formatMessage(rvmv.person, { name: only.name, position: step.title })
  return step.title
}

/**
 * What the reader's decision does next (the `Memo` board's line under the decisions): "Approving sends it to Imran
 * Hossain, Chief Risk Officer (step 4). Returning sends it back to Tanvir Ahmed to change.", or that the reader is the
 * last approver. [short] is the phone bar's line above the buttons. Undefined when the reader has no approval or
 * recommendation to give, or the route does not say.
 */
export function nextWords(
  intl: IntlShape,
  view: MemoView,
  me: string | undefined,
): { long: string; short: string } | undefined {
  const allowed = view.allowedActions
  const kind = allowed.includes('RECOMMEND') ? 'RECOMMEND' : allowed.includes('APPROVE') ? 'APPROVE' : undefined
  if (!kind) return undefined
  const next = nextStepOf(view, me)
  if (next === undefined) return undefined
  const returns =
    allowed.includes('RETURN') && view.initiator
      ? intl.formatMessage(rvmv.returnsTo, { name: view.initiator.name })
      : undefined
  if (next === null) {
    if (kind !== 'APPROVE') return undefined
    return {
      long: [intl.formatMessage(rvm.lastApprover), returns].filter(Boolean).join(' '),
      short: intl.formatMessage(rvm.lastApproverShort),
    }
  }
  const who = whoOf(intl, next)
  return {
    long: [intl.formatMessage(rvmv.sendsTo, { kind, who, n: next.ordinal }), returns].filter(Boolean).join(' '),
    short: intl.formatMessage(rvmv.sendsToShort, { kind, who }),
  }
}
