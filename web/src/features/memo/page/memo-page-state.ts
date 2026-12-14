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
export type OverviewLead = 'whatToChange'

/** The first card of the right column (§6); the approvers follow it, and come first when there is none. */
export type FirstCard = 'decision' | 'opinion' | 'answer' | 'backWithYou' | 'legacyHistory'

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
  firstCard: FirstCard | null
  /**
   * The initiator's or a co-author's page while the memo is in review (the `Sent` board, 2026-12-13): where it is now
   * and one progress timeline lead the main column, the document, details and people make the right column, Recall and
   * Withdraw are in the memo's menu, and the timeline replaces the History tab.
   */
  progress: boolean
  /**
   * The initiator's or a co-author's page while the memo is back with them (the `Returned` board, 2026-12-13): why it
   * came back leads the page, the Overview holds what can change (each marked Changed or Not changed) and the round's
   * timeline, Back with you holds Resubmit, Withdraw is in the memo's menu, and the timeline replaces the History tab.
   */
  returned: boolean
  /**
   * Every reader's page once the memo has ended (the `Approved`, `Closed`, `Rejected`, `Withdrawn`, `Cancelled` and
   * `Discarded` boards, 2026-12-13): how it ended leads the page in [outcome]'s tone, the Overview holds the document,
   * details, attachments and the round as it went (stamped), the right column what can be done next, and the timeline
   * replaces the History tab.
   */
  ended: boolean
  /**
   * The page of anyone but its authors while the memo is in review (the `Memo` board, 2026-12-14): a banner says what is
   * asked of the reader (Waiting for your decision, the question asked of them) or where it is now, the Overview holds
   * since you last looked, the document, details, attachments, a plain latest note and the approvals so far, the task's
   * card says what deciding does next, and the approvals replace the right column's Approvers and the History tab.
   */
  reviewing: boolean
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

/** The colour of how it ended: green approved, red rejected, grey for the rest (§3). */
const ENDED_TONE: Partial<Record<MemoView['status'], OutcomeModel['tone']>> = { APPROVED: 'ok', REJECTED: 'danger' }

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
    firstCard: null,
    progress: false,
    returned: false,
    ended: false,
    reviewing: false,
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
      if (reader === 'author' && !copy) {
        return {
          ...base,
          kind: 'read',
          progress: true,
          tabs: MEMO_TABS.filter((t) => t !== 'history'),
          phone: 'pills',
        }
      }
      return {
        ...base,
        kind: 'read',
        firstCard: reader === 'other' || reader === 'author' ? null : TASK_CARD[reader],
        reviewing: true,
        tabs: MEMO_TABS.filter((t) => t !== 'history'),
        phone: 'pills',
      }
    case 'RETURNED': {
      const author = isAuthor(view, me)
      if (author && !copy) {
        return {
          ...base,
          kind: 'read',
          returned: true,
          firstCard: 'backWithYou',
          tabs: MEMO_TABS.filter((t) => t !== 'history'),
          phone: 'pills',
        }
      }
      return {
        ...base,
        kind: 'read',
        outcome: { tone: 'warn', toYou: author },
        lead: ['whatToChange'],
        firstCard: author ? 'backWithYou' : null,
      }
    }
    case 'APPROVED':
    case 'CLOSED':
    case 'REJECTED':
    case 'WITHDRAWN':
    case 'CANCELLED':
    case 'DISCARDED':
      return {
        ...base,
        kind: 'read',
        outcome: { tone: ENDED_TONE[view.status] ?? 'neutral' },
        ended: true,
        tabs: MEMO_TABS.filter((t) => t !== 'history'),
        phone: 'pills',
      }
  }
}

/** A tab from the address, or the Overview when it names none this page has. */
export function tabOf(model: PageModel, tab: string | undefined): MemoTab {
  return model.tabs.find((t) => t === tab) ?? 'overview'
}
