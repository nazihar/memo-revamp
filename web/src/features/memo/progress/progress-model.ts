import type { HistoryAction, HistoryReminder, MemoView, Named, StepProgressView } from '@/api/generated/types.gen'
import { actionsOf, type RoundAction } from '../overview/outcome-facts'

/*
 * The progress timeline of the initiator's page while the memo is in review (the `Sent` board, 2026-12-13), as a pure
 * function of the memo and its history, so each case is tested without rendering.
 */

/** The actions that decide a step; their remark is shown under it. */
const DECIDING: ReadonlySet<HistoryAction['kind']> = new Set([
  'APPROVE',
  'RECOMMEND',
  'RETURN',
  'REJECT',
  'FORUM_DECIDED',
  'FORUM_DECLINED',
])

/** What an earlier round shows when unfolded: who submitted, who decided, and what ended it. */
const EARLIER: ReadonlySet<HistoryAction['kind']> = new Set([
  'SUBMIT',
  'RESUBMIT',
  'APPROVE',
  'RECOMMEND',
  'RETURN',
  'REJECT',
  'RECALL',
  'SEND_BACK',
  'FORUM_DECIDED',
  'FORUM_DECLINED',
])

/** The actions that end a round and send it back to its author. */
const ENDS_ROUND: ReadonlySet<HistoryAction['kind']> = new Set(['RETURN', 'RECALL'])

/** The round's start: who submitted it (or resubmitted it), when, and with what remark. */
export interface TimelineStart {
  actor: Named
  again: boolean
  at: string
  remark?: string
}

/** A step of the current round, with the remark of the action that decided it. */
export interface TimelineStep {
  step: StepProgressView
  remark?: string
  /** The author's reminders sent while the memo waited at this step (owner's update 25), oldest first. */
  reminders: HistoryReminder[]
  /** Decided after the reader's previous visit, by someone else. */
  isNew: boolean
}

/** An earlier round, folded under the timeline. */
export interface EarlierRound {
  round: number
  /** The return or recall that ended it. */
  endedBy?: RoundAction
  actions: RoundAction[]
  reminders: HistoryReminder[]
}

export interface Timeline {
  start?: TimelineStart
  steps: TimelineStep[]
  earlier: EarlierRound[]
  newCount: number
}

/** The action that decided [step]: by its decider, the one nearest the step's time. */
function decisionOf(step: StepProgressView, actions: RoundAction[]): RoundAction | undefined {
  if (!step.actedAt) return undefined
  const at = new Date(step.actedAt).getTime()
  const by = step.actedBy?.id
  return actions
    .filter((a) => DECIDING.has(a.kind) && (by === undefined || a.actor.id === by || a.actingFor?.id === by))
    .sort(
      (a, b) => Math.abs(new Date(a.occurredAt).getTime() - at) - Math.abs(new Date(b.occurredAt).getTime() - at),
    )[0]
}

/** Each reminder under the step the memo waited at when it was sent: the first one not yet decided at that time. */
function remindersByStep(steps: StepProgressView[], reminders: readonly HistoryReminder[]): HistoryReminder[][] {
  const byStep = steps.map((): HistoryReminder[] => [])
  for (const r of [...reminders].sort((a, b) => a.at.localeCompare(b.at))) {
    const at = new Date(r.at).getTime()
    byStep[steps.findIndex((s) => !s.actedAt || new Date(s.actedAt).getTime() >= at)]?.push(r)
  }
  return byStep
}

/**
 * The timeline of [view] for the reader [me]: the round's start, its steps (from `progress`) each with its remark, the
 * steps decided since [newSince] by someone else marked new, and the earlier rounds, newest first.
 */
export function timelineOf(
  view: Pick<MemoView, 'round' | 'progress'>,
  rounds: readonly { round: number; actions: HistoryAction[]; reminders?: HistoryReminder[] }[] | undefined,
  me: string | undefined,
  newSince: string | undefined,
): Timeline {
  const actions = actionsOf(rounds ?? [])
  const inRound = actions.filter((a) => a.round === view.round)
  const started = inRound.filter((a) => a.kind === 'SUBMIT' || a.kind === 'RESUBMIT').at(-1)
  const ofRound = view.progress.filter((s) => s.round === view.round)
  const since = newSince ? new Date(newSince).getTime() : undefined
  const shownSteps = ofRound.length > 0 ? ofRound : view.progress
  const remindersOf = (round: number) => (rounds ?? []).find((r) => r.round === round)?.reminders ?? []
  const reminded = remindersByStep(shownSteps, remindersOf(view.round))
  const steps = shownSteps.map((step, i): TimelineStep => {
    const decision = decisionOf(step, inRound)
    const by = step.actedBy?.id ?? decision?.actor.id
    const isNew =
      since !== undefined && step.actedAt !== undefined && step.actedAt !== null && by !== me
        ? new Date(step.actedAt).getTime() > since
        : false
    return { step, remark: decision?.remark ?? undefined, reminders: reminded[i] ?? [], isNew }
  })
  const earlier = [...new Set(actions.map((a) => a.round))]
    .filter((r) => r < view.round)
    .sort((a, b) => b - a)
    .map((round): EarlierRound => {
      const shown = actions.filter((a) => a.round === round && EARLIER.has(a.kind))
      return {
        round,
        endedBy: shown.filter((a) => ENDS_ROUND.has(a.kind)).at(-1),
        actions: shown,
        reminders: remindersOf(round),
      }
    })
  return {
    start: started
      ? {
          actor: started.actor,
          again: started.kind === 'RESUBMIT',
          at: started.occurredAt,
          remark: started.remark ?? undefined,
        }
      : undefined,
    steps,
    earlier,
    newCount: steps.filter((s) => s.isNew).length,
  }
}
