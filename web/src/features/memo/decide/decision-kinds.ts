import type { MemoView } from '@/api/generated/types.gen'
import type { Picked } from '@/features/org/PeoplePicker'

/** The eighteen decisions and lifecycle actions a memo page opens a dialog for (E05 design §7). */
export type DecisionKind =
  | 'approve'
  | 'recommend'
  | 'return'
  | 'reject'
  | 'sendBack'
  | 'forward'
  | 'delegate'
  | 'ask'
  | 'refer'
  | 'answer'
  | 'opinion'
  | 'recuse'
  | 'submit'
  | 'resubmit'
  | 'withdraw'
  | 'recall'
  | 'discard'
  | 'close'

export interface DecisionRule {
  /** Whether the dialog asks for a remark, and whether it may be left empty. */
  remark: 'required' | 'optional' | 'none'
  /**
   * The remark is a note on the note sheet (ADR-0049): written with the note editor and sent as `remarkBody`; the
   * workflow keeps its plain text.
   */
  rich: boolean
  /** Whom or where the action needs besides the remark: one person, several, or an earlier step. */
  target?: 'person' | 'people' | 'step'
  /** After it the task is no longer the person's (design §7, "Leaves the task"; next task, §8). */
  leavesTask: boolean
  /** The person may send comments from the document with it (feature updates, item 2). */
  comments?: true
  /** The primary button in red: the action ends something. */
  destructive: boolean
}

/** Design §7's table, one row per kind. Approve goes through step-up when the server asks for it. */
export const DECISION_RULES: Record<DecisionKind, DecisionRule> = {
  approve: { remark: 'optional', rich: true, comments: true, leavesTask: true, destructive: false },
  recommend: { remark: 'optional', rich: true, comments: true, leavesTask: true, destructive: false },
  return: { remark: 'required', rich: true, comments: true, leavesTask: true, destructive: false },
  reject: { remark: 'required', rich: true, comments: true, leavesTask: true, destructive: true },
  sendBack: { remark: 'required', rich: false, target: 'step', leavesTask: true, destructive: false },
  forward: { remark: 'required', rich: false, target: 'person', leavesTask: true, destructive: false },
  delegate: { remark: 'optional', rich: false, target: 'person', leavesTask: false, destructive: false },
  ask: { remark: 'required', rich: false, target: 'person', leavesTask: false, destructive: false },
  refer: { remark: 'required', rich: false, target: 'people', leavesTask: false, destructive: false },
  answer: { remark: 'required', rich: false, leavesTask: true, destructive: false },
  opinion: { remark: 'required', rich: false, leavesTask: true, destructive: false },
  recuse: { remark: 'required', rich: false, leavesTask: true, destructive: false },
  submit: { remark: 'optional', rich: true, leavesTask: false, destructive: false },
  resubmit: { remark: 'optional', rich: true, leavesTask: false, destructive: false },
  withdraw: { remark: 'optional', rich: true, leavesTask: false, destructive: false },
  recall: { remark: 'optional', rich: false, leavesTask: false, destructive: false },
  discard: { remark: 'none', rich: false, leavesTask: false, destructive: true },
  close: { remark: 'optional', rich: false, leavesTask: false, destructive: false },
}

/** The most people Ask for opinions takes. */
export const REFER_MAX = 10

/** The longest remark the server keeps, in characters of plain text. */
export const REMARK_MAX = 4000

/** Which dialog each allowed action opens; the page's other actions (EDIT, UPLOAD_DOCUMENT, CLAIM…) have none. */
export const KIND_OF_ACTION: Partial<Record<MemoView['allowedActions'][number], DecisionKind>> = {
  APPROVE: 'approve',
  RECOMMEND: 'recommend',
  RETURN: 'return',
  REJECT: 'reject',
  SEND_BACK: 'sendBack',
  FORWARD: 'forward',
  DELEGATE: 'delegate',
  ASK: 'ask',
  REFER: 'refer',
  ANSWER: 'answer',
  OPINION: 'opinion',
  RECUSE: 'recuse',
  SUBMIT: 'submit',
  RESUBMIT: 'resubmit',
  WITHDRAW: 'withdraw',
  RECALL: 'recall',
  DISCARD: 'discard',
  CLOSE: 'close',
}

/** The kinds the memo allows its reader now, in the order of `allowedActions` (the server is the truth, Rules §1). */
export function allowedKinds(view: Pick<MemoView, 'allowedActions'>): DecisionKind[] {
  return view.allowedActions.flatMap((a) => {
    const kind = KIND_OF_ACTION[a]
    return kind ? [kind] : []
  })
}

/**
 * A decision dialog's values (TanStack Form): the remark, and whichever target the kind needs. A rich remark's note
 * (`noteDoc/v1`) is kept beside the form, not in it: its nested type is too deep for the form's field names.
 */
export interface DecisionValues {
  /** The remark's plain text: what the rules check, and what a plain remark sends. */
  remark: string
  person: Picked | null
  people: Picked[]
  /** The step Send back returns to (`sendBackTargets`); the first one to start with. */
  step: string
}

export function decisionDefaults(view: Pick<MemoView, 'sendBackTargets'>): DecisionValues {
  return { remark: '', person: null, people: [], step: view.sendBackTargets[0]?.stepId ?? '' }
}
