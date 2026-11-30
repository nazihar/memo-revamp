import type { MemoView } from '@/api/generated/types.gen'
import type { Tone } from '@/components/ui/badge'

/*
 * The page model (redesign E05 design §3): what a memo page shows for a memo and the person reading it. A pure
 * function, so the table of §3 is tested row by row (`memo-page-state.test.ts`). The buttons themselves still come from
 * `allowedActions` (Rules §1, "the server is the truth"); the model only chooses the page, its parts and their order.
 */

/** The memo page's tabs, in the order Rules §5 gives them; the first is the default and is left out of the address. */
export const MEMO_TABS = ['overview', 'notes', 'attachments', 'links', 'history'] as const
export type MemoTab = (typeof MEMO_TABS)[number]

/** Which page draws the memo: the read page (every status after submission), the draft page, or the imported memo. */
export type MemoPageKind = 'read' | 'draft' | 'imported'

/** Who reads the memo, as far as the page cares (§3's "Who reads" column). */
export type MemoReader =
  /** Holds a DECIDE task. */
  | 'decider'
  /** Holds an OPINION task. */
  | 'opinion'
  /** Holds a CLARIFY task (a question asked of them). */
  | 'answerer'
  /** The initiator or a co-author. */
  | 'author'
  /** Anyone else: a later approver, a copy, a share, a committee or unit reader. */
  | 'other'

/** The bar under the header once the memo has ended, or while it is back with its author (§4.2). */
export interface OutcomeModel {
  tone: Extract<Tone, 'ok' | 'danger' | 'warn' | 'neutral'>
  /** RETURNED to its author or co-author ("Returned to you…") or to someone else ("Returned to its author…"). */
  toYou?: boolean
}

/** The card that leads the Overview (§5.3); `since` comes before it whenever there is news (T14). */
export type OverviewLead =
  | 'question'
  | 'whatToChange'
  | 'reasonRejected'
  | 'reasonWithdrawn'
  | 'reasonCancelled'
  /** "Trying again": a follow-up memo (rejected, withdrawn). */
  | 'tryAgain'
  /** "If the request still stands" (cancelled). */
  | 'stillStands'
  | 'closingRemark'
  | 'finalDecision'
  | 'ifStillNeeded'

/** The first card of the right column (§6); the approvers follow it, and come first when there is none. */
export type FirstCard =
  'decision' | 'opinion' | 'answer' | 'waiting' | 'backWithYou' | 'approvals' | 'stopped' | 'planned' | 'legacyHistory'

/** On phones (§4.5): pill tabs and the decision bar while in review, rows that open each part otherwise. */
export type PhoneLayout = 'pills' | 'rows'

export interface PageModel {
  kind: MemoPageKind
  reader: MemoReader
  /** Read as a copy: the Overview starts with "You received a copy…" and no task card shows. */
  copy: boolean
  outcome: OutcomeModel | null
  /** The Overview's lead cards, in order (§3's "Overview starts with", after Since you last looked). */
  lead: OverviewLead[]
  /** The final record leads the Overview of approved and closed memos (§4.4). */
  finalRecord: boolean
  firstCard: FirstCard | null
  tabs: readonly MemoTab[]
  phone: PhoneLayout
}

/** The statuses after which nobody acts on the memo again. */
export const ENDED: ReadonlySet<MemoView['status']> = new Set([
  'APPROVED',
  'CLOSED',
  'REJECTED',
  'WITHDRAWN',
  'CANCELLED',
  'DISCARDED',
])

/** The initiator or a co-author, by the server's `readingAs` or, failing that, by [me]'s id. */
export function isAuthor(view: MemoView, me: string | undefined): boolean {
  if (view.readingAs === 'INITIATOR' || view.readingAs === 'COAUTHOR') return true
  if (!me) return false
  return view.initiator?.id === me || view.coauthors.some((c) => c.id === me)
}

function readerOf(view: MemoView, me: string | undefined): MemoReader {
  // A copy never sees task cards (§3), whatever else is true.
  if (view.readingAs !== 'COPY' && view.myTask) {
    if (view.myTask.role === 'OPINION') return 'opinion'
    if (view.myTask.role === 'CLARIFY') return 'answerer'
    return 'decider'
  }
  return isAuthor(view, me) ? 'author' : 'other'
}

const TASK_CARD: Record<Exclude<MemoReader, 'author' | 'other'>, FirstCard> = {
  decider: 'decision',
  opinion: 'opinion',
  answerer: 'answer',
}

/** The page for [view] as [me] (the signed-in person's id) reads it: design §3's table. */
export function pageModel(view: MemoView, me: string | undefined): PageModel {
  const reader = readerOf(view, me)
  const copy = view.readingAs === 'COPY'
  const base = {
    reader,
    copy,
    outcome: null,
    lead: [],
    finalRecord: false,
    firstCard: null,
    tabs: MEMO_TABS,
    phone: 'rows',
  } satisfies Omit<PageModel, 'kind'>

  if (view.origin === 'IMPORTED') {
    return {
      ...base,
      kind: 'imported',
      outcome: { tone: 'neutral' },
      firstCard: 'legacyHistory',
      // The imported memo's own four (§4.3, §11): T19 names its "Original documents" in place of the attachments.
      tabs: ['overview', 'attachments', 'links', 'history'],
    }
  }

  switch (view.status) {
    case 'DRAFT':
      return { ...base, kind: 'draft', phone: 'pills' }
    case 'IN_REVIEW':
      return {
        ...base,
        kind: 'read',
        lead: reader === 'opinion' || reader === 'answerer' ? ['question'] : [],
        firstCard: reader === 'author' ? 'waiting' : reader === 'other' ? null : TASK_CARD[reader],
        phone: 'pills',
      }
    case 'RETURNED': {
      const author = isAuthor(view, me)
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'warn', toYou: author },
        lead: ['whatToChange'],
        firstCard: author ? 'backWithYou' : null,
      }
    }
    case 'APPROVED':
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'ok' },
        lead: ['finalDecision'],
        finalRecord: true,
        firstCard: 'approvals',
      }
    case 'CLOSED':
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'neutral' },
        lead: ['closingRemark', 'finalDecision'],
        finalRecord: true,
        firstCard: 'approvals',
      }
    case 'REJECTED':
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'danger' },
        lead: ['reasonRejected', 'tryAgain'],
        firstCard: 'stopped',
      }
    case 'WITHDRAWN':
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'neutral' },
        lead: ['reasonWithdrawn', 'tryAgain'],
        firstCard: 'stopped',
      }
    case 'CANCELLED':
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'neutral' },
        lead: ['reasonCancelled', 'stillStands'],
        firstCard: 'stopped',
      }
    case 'DISCARDED':
      return { ...base, kind: 'read', outcome: { tone: 'neutral' }, lead: ['ifStillNeeded'], firstCard: 'planned' }
  }
}

/** A tab from the address, or the Overview when it names none this page has. */
export function tabOf(model: PageModel, tab: string | undefined): MemoTab {
  return model.tabs.find((t) => t === tab) ?? 'overview'
}
