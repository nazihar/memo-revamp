import { useQuery } from '@tanstack/react-query'
import { getMemoHistoryOptions, listMemoApprovalsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { IntlShape } from 'react-intl'
import type { HistoryAction, MemoView, StampView, StepProgressView } from '@/api/generated/types.gen'
import { om } from './overview-messages'

/** A history action with the round it belongs to. */
export type RoundAction = HistoryAction & { round: number }

/** Who took the action that ended the memo (or returned it), as the outcome bar and the lead card name them. */
export interface Ending {
  action: RoundAction
  /** The position they held when deciding, from the decision's stamp; the step's name otherwise. */
  position?: string
  /** The step it ended at ("at step {n} of {m}"), from `progress`. */
  step?: { ordinal: number; of: number }
}

/** The facts the Overview's outcome bar and lead cards read (redesign E05 design §3, §5): all from loaded queries. */
export interface OutcomeFacts {
  /** The action that returned, rejected, withdrew or cancelled the memo, or its final approval. */
  ending?: Ending
  /** The last approval, for an approved or closed memo's Final decision. */
  finalApproval?: Ending
  /** The question an OPINION or CLARIFY task answers: the latest Ask or Ask for opinions that named the reader. */
  question?: RoundAction
  /** The document version the memo was returned on (Back with you, Compare with version {n}). */
  returnedVersion?: number
}

const ENDING_KIND: Partial<Record<MemoView['status'], readonly HistoryAction['kind'][]>> = {
  RETURNED: ['RETURN'],
  REJECTED: ['REJECT', 'FORUM_DECLINED'],
  WITHDRAWN: ['WITHDRAW'],
  CANCELLED: ['CANCEL'],
  APPROVED: ['APPROVE', 'FORUM_DECIDED'],
  CLOSED: ['APPROVE', 'FORUM_DECIDED'],
}

/** The `progress` state of the step the memo stopped at, per status. */
const STOPPED_AT: Partial<Record<MemoView['status'], StepProgressView['state']>> = {
  RETURNED: 'RETURNED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'STOPPED',
  CANCELLED: 'STOPPED',
}

/** Every action of [rounds], oldest first, each with its round. */
export function actionsOf(rounds: readonly { round: number; actions: HistoryAction[] }[]): RoundAction[] {
  return rounds.flatMap((r) => r.actions.map((a) => ({ ...a, round: r.round }))).sort((a, b) => a.seq - b.seq)
}

function stampFor(stamps: readonly StampView[], action: RoundAction): StampView | undefined {
  return stamps
    .filter((s) => s.decision === action.kind && s.person.id === action.actor.id && s.round === action.round)
    .at(-1)
}

function endingOf(view: MemoView, actions: RoundAction[], stamps: readonly StampView[], kinds: readonly string[]) {
  const action = actions.filter((a) => kinds.includes(a.kind)).at(-1)
  if (!action) return undefined
  const stoppedAt = STOPPED_AT[view.status]
  const step = stoppedAt ? view.progress.find((p) => p.state === stoppedAt) : undefined
  // Without a stamp's position, the title of the step they decided (`action.step` is the route's key, not a title);
  // not when the step is named after them.
  const decided = view.progress.filter((p) => p.actedBy?.id === action.actor.id).at(-1)
  const title = decided?.title
  return {
    action,
    position: stampFor(stamps, action)?.position ?? (title && title !== action.actor.name ? title : undefined),
    step: step ? { ordinal: step.ordinal, of: step.of } : undefined,
  } satisfies Ending
}

/** [OutcomeFacts] from the memo's history and stamps, for the reader [me]. Pure, so the table of §3 is tested. */
export function outcomeFacts(
  view: MemoView,
  rounds: readonly { round: number; current?: boolean; actions: HistoryAction[] }[],
  stamps: readonly StampView[],
  me: string | undefined,
): OutcomeFacts {
  const actions = actionsOf(rounds)
  const kinds = ENDING_KIND[view.status]
  const ending = kinds ? endingOf(view, actions, stamps, kinds) : undefined
  const finalApproval =
    view.status === 'APPROVED' || view.status === 'CLOSED' ? endingOf(view, actions, stamps, ['APPROVE']) : undefined
  const role = view.readingAs === 'COPY' ? undefined : view.myTask?.role
  const wanted = role === 'CLARIFY' ? 'ASK' : role === 'OPINION' ? 'REFER' : undefined
  const current = rounds.find((r) => r.current)?.round
  const question = wanted
    ? actions
        .filter(
          (a) =>
            a.kind === wanted &&
            (current === undefined || a.round === current) &&
            (!me || a.to.length === 0 || a.to.some((t) => t.id === me)),
        )
        .at(-1)
    : undefined
  // The version it was returned on: while it is back with its author, and once resubmitted (the `Memo` board's
  // "Changed since return" for its approvers).
  const returned =
    view.status === 'RETURNED'
      ? ending?.action.documentNumber
      : view.status === 'IN_REVIEW'
        ? actions.filter((a) => a.kind === 'RETURN').at(-1)?.documentNumber
        : undefined
  return { ending, finalApproval, question, returnedVersion: returned ?? undefined }
}

/**
 * The [OutcomeFacts] of [view]: the history and the stamps, which the note sheet and the dialogs read too, so the page
 * asks for each once. Undefined facts while they load, or when a read fails (the part then shows less, never an error).
 */
export function useOutcomeFacts(view: MemoView, me: string | undefined): OutcomeFacts | undefined {
  const history = useQuery(getMemoHistoryOptions({ path: { id: view.id } }))
  const stamps = useQuery(listMemoApprovalsOptions({ path: { id: view.id } }))
  if (!history.data) return undefined
  return outcomeFacts(view, history.data, stamps.data ?? [], me)
}

/** "Name, Position", "you, Name" or "Name, administrator", as the boards name who ended the memo. */
export function whoOf(intl: IntlShape, ending: Ending, me: string | undefined, administrator = false): string {
  const { actor } = ending.action
  if (me && actor.id === me) return intl.formatMessage(om.whoYou, { name: actor.name })
  if (administrator) return intl.formatMessage(om.whoAdministrator, { name: actor.name })
  return ending.position
    ? intl.formatMessage(om.whoPosition, { name: actor.name, position: ending.position })
    : actor.name
}
