import type { InboxTab } from '@/features/inbox/inbox-params'
import { MEMO_TABS, type MemoTab } from './memo-page-state'

/*
 * What the memo page's address keeps (redesign E05 design §4.1, §4.3): the tab (`?tab=notes`) and where the reader came
 * from (`?from=search`), for the back link. Both are fixed words or an id, never a subject or a search's words (threat
 * model: nothing sensitive in URLs); anything else is dropped.
 */

/** The Inbox tabs a memo can be opened from; "Back to Inbox" returns to that tab. */
const INBOX_FROM = ['tasks', 'drafts', 'progress', 'done', 'team', 'actions'] as const satisfies InboxTab[]

/** The tabs that are gone (2026-12-14), for links written before: Back goes to the tab that took their place. */
const MOVED_FROM: Record<string, InboxTab> = { sent: 'progress', closed: 'done', watching: 'progress' }

const OTHER_FROM = ['search', 'home', 'notifications'] as const

/** `committee:{forumId}`: "Back to {committee}". */
const COMMITTEE = /^committee:([\w-]{1,64})$/

export type MemoFrom = (typeof INBOX_FROM)[number] | (typeof OTHER_FROM)[number] | `committee:${string}`

export interface MemoSearch {
  /** Left out for the Overview. */
  tab?: Exclude<MemoTab, 'overview'>
  from?: MemoFrom
}

function fromOf(value: unknown): MemoFrom | undefined {
  if (typeof value !== 'string') return undefined
  const known = [...INBOX_FROM, ...OTHER_FROM].find((f) => f === value)
  if (known) return known
  const moved = MOVED_FROM[value]
  if (moved) return moved
  return COMMITTEE.test(value) ? (value as `committee:${string}`) : undefined
}

export function parseMemoSearch(search: Record<string, unknown>): MemoSearch {
  const tab = MEMO_TABS.find((t) => t !== 'overview' && t === search.tab) as MemoSearch['tab'] | undefined
  const from = fromOf(search.from)
  return { ...(tab ? { tab } : {}), ...(from ? { from } : {}) }
}

/** Where "Back to …" leads (§4.1). */
export type BackTarget =
  | { kind: 'inbox'; tab?: InboxTab }
  | { kind: 'search' }
  | { kind: 'home' }
  | { kind: 'notifications' }
  | { kind: 'committee'; forumId: string }

export function backTargetOf(from: MemoFrom | undefined): BackTarget {
  if (from === 'search' || from === 'home' || from === 'notifications') return { kind: from }
  const committee = from ? COMMITTEE.exec(from) : null
  if (committee?.[1]) return { kind: 'committee', forumId: committee[1] }
  const tab = INBOX_FROM.find((f) => f === from)
  return tab ? { kind: 'inbox', tab } : { kind: 'inbox' }
}
