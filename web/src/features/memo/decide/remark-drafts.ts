import type { MemoView } from '@/api/generated/types.gen'
import type { NoteDoc } from '../notes/note-doc'
import { DECISION_RULES, type DecisionKind, type DecisionValues } from './decision-kinds'

/** What was typed in a decision's dialog: its values, and a rich remark's note. */
export interface RemarkDraft {
  values: DecisionValues
  doc: NoteDoc | null
}

/**
 * The remarks typed and not sent yet (feature updates, item 16): closing a decision's dialog, by Cancel, Escape or going
 * to another page, keeps its words, and they are there when it opens again. In memory only, never in Web Storage (a remark
 * is confidential), for this person on this memo and task; gone once the decision is sent.
 */
const drafts = new Map<string, RemarkDraft>()

const memoKey = (person: string | undefined, memoId: string) => `${person ?? ''}|${memoId}|`
const keyOf = (person: string | undefined, memo: MemoView, kind: DecisionKind) =>
  `${memoKey(person, memo.id)}${memo.myTask?.id ?? ''}|${kind}`

export function keptRemark(person: string | undefined, memo: MemoView, kind: DecisionKind): RemarkDraft | undefined {
  return drafts.get(keyOf(person, memo, kind))
}

/** Keeps [draft] for the next time the dialog opens, or forgets it once its text is gone. */
export function keepRemark(person: string | undefined, memo: MemoView, kind: DecisionKind, draft: RemarkDraft): void {
  const key = keyOf(person, memo, kind)
  if (draft.values.remark.trim()) drafts.set(key, draft)
  else drafts.delete(key)
  watchUnload()
}

/** The decision was sent: its words go, and with the task gone so do those typed in its other dialogs. */
export function forgetRemarks(person: string | undefined, memo: MemoView, kind: DecisionKind): void {
  drafts.delete(keyOf(person, memo, kind))
  if (DECISION_RULES[kind].leavesTask) {
    const prefix = memoKey(person, memo.id)
    for (const key of [...drafts.keys()]) if (key.startsWith(prefix)) drafts.delete(key)
  }
  watchUnload()
}

/** Closing or reloading the tab would lose them, so the browser asks first while there are any. */
const ask = (event: BeforeUnloadEvent) => {
  event.preventDefault()
}
function watchUnload() {
  window.removeEventListener('beforeunload', ask)
  if (drafts.size > 0) window.addEventListener('beforeunload', ask)
}
