/**
 * The Inbox's address (redesign E04 design §4.1), every parameter defined here once: the tab tasks read it and add
 * nothing. A reload, a link and back/forward land on the same list; the Dashboard links to `?tab=tasks&sort=due` and
 * `?tab=team&unit=…&status=overdue`. Each parameter belongs to one tab; another tab's are dropped. The words that filter
 * a tab are never in the query string: they are in the fragment (`#q=…`, research Q3), which no server sees.
 */
export { wordsHash, wordsOf } from '@/lib/list-words'
/**
 * The tabs, in the board's order (2026-12-14): Waiting for you, Drafts, Ongoing, Ended, Team (only with
 * team access). Committee actions left for its own page, `/actions` (feature updates, item 5; the route sends its
 * old address there). The old Sent, Closed and Watching addresses open Ongoing, Ended and Ongoing.
 */
export type InboxTab = 'tasks' | 'drafts' | 'progress' | 'done' | 'team'

export const INBOX_TABS: readonly InboxTab[] = ['tasks', 'drafts', 'progress', 'done', 'team']

/** Addresses of tabs that are gone, and the tab each now opens. */
const MOVED: Record<string, InboxTab> = { sent: 'progress', closed: 'done', watching: 'progress' }

/** My tasks' order: due first (the default), newest or oldest assignment first. */
export type TaskSort = 'due' | 'newest' | 'oldest'
export const TASK_SORTS: readonly TaskSort[] = ['due', 'newest', 'oldest']
export const DEFAULT_TASK_SORT: TaskSort = 'due'

/** My tasks' Due filter (and the Team tab's). */
export type DueFilter = 'overdue' | 'soon' | 'later' | 'none'
export const DUE_FILTERS: readonly DueFilter[] = ['overdue', 'soon', 'later', 'none']

/** Waiting for you's "Asks you to": a task's action, or (resubmit) the memos sent back to their author. */
export type AskFilter = 'approve' | 'recommend' | 'opinion' | 'answer' | 'resubmit'
export const ASK_FILTERS: readonly AskFilter[] = ['approve', 'recommend', 'opinion', 'answer', 'resubmit']

/** Drafts' "Started by": the reader, or someone else whose draft they co-write. */
export type DraftsBy = 'me' | 'others'
export const DRAFTS_BY: readonly DraftsBy[] = ['me', 'others']

/** Ongoing's and Ended's "Your part" (All when absent). */
export type PartFilter = 'wrote' | 'decided' | 'opinion' | 'copy' | 'mentioned' | 'committee'
export const PART_FILTERS: readonly PartFilter[] = ['wrote', 'decided', 'opinion', 'copy', 'mentioned', 'committee']

/** Ongoing's Status (both when absent). */
export type OngoingStatus = 'review' | 'returned'
export const ONGOING_STATUSES: readonly OngoingStatus[] = ['review', 'returned']

/** Ended's Outcome, any of them (all when absent). */
export type Outcome = 'approved' | 'rejected' | 'withdrawn' | 'cancelled' | 'closed'
export const OUTCOMES: readonly Outcome[] = ['approved', 'rejected', 'withdrawn', 'cancelled', 'closed']

/** Ongoing's Updates: the memos whose updates the reader gets, or those they do not. */
export type UpdatesFilter = 'on' | 'off'
export const UPDATES_FILTERS: readonly UpdatesFilter[] = ['on', 'off']

/** Ended's "Ended": within the last so many days. */
export type EndedWithin = '30' | '90' | '365'
export const ENDED_WITHIN: readonly EndedWithin[] = ['30', '90', '365']

/** The Team tab's status filter (Pending when absent). */
export type TeamStatus = 'pending' | 'overdue'
export const TEAM_STATUSES: readonly TeamStatus[] = ['pending', 'overdue']

/** At most this many memo types in a filter (the queries' `types`, ≤ 10). */
export const MAX_TYPES = 10

/** What the Inbox's address keeps. Defaults are left out. */
export interface InboxSearch {
  tab?: InboxTab
  /** Waiting for you: the order (the old `assigned` reads as `newest`). */
  sort?: TaskSort
  /** Waiting for you, Drafts, Ongoing, Ended: memo type ids, comma-separated in the address (see [typesOf]). */
  type?: string
  /** Waiting for you: the Due filter. */
  due?: DueFilter
  /** Waiting for you: the task shown in the reading pane (T13). */
  task?: string
  /** Waiting for you: "Asks you to", comma-separated (see [asksOf]). */
  ask?: string
  /** Waiting for you: who handed the task on. */
  from?: string
  /** Drafts: who started it. */
  by?: DraftsBy
  /** Drafts: the discarded ones instead (owner's update 29). */
  show?: 'discarded'
  /** Ongoing, Ended: your part. */
  part?: PartFilter
  /** Ongoing: `review` or `returned`; Team: `pending` or `overdue` (see [ongoingStatusOf], [teamStatusOf]). */
  status?: OngoingStatus | TeamStatus
  /** Ongoing: whether the reader gets the memo's updates. */
  updates?: UpdatesFilter
  /** Ended: the outcomes, comma-separated (see [outcomesOf]). */
  outcome?: string
  /** Ended: within the last so many days. */
  ended?: EndedWithin
  /** Team: the unit. */
  unit?: string
  /** Team: the person. */
  person?: string
}

/** The ids the address may carry (a UUID or a demo id), as before. */
const ID = /^[\w-]{1,64}$/

function id(value: unknown): string | undefined {
  // The router parses values as JSON, so an id such as 42 may arrive as a number.
  const text = typeof value === 'number' ? String(value) : value
  return typeof text === 'string' && ID.test(text) ? text : undefined
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return values.find((v) => v === value)
}

/** The memo type ids from the address: `a,b` (or a list), well formed, without repeats, at most [MAX_TYPES]. */
function types(value: unknown): string[] {
  const raw: unknown[] = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value]
  const ids = raw.map((v) => id(typeof v === 'string' ? v.trim() : v)).filter((v): v is string => v !== undefined)
  return [...new Set(ids)].slice(0, MAX_TYPES)
}

/** Drops keys whose value is undefined, so the address carries only what is set. */
function compact(search: InboxSearch): InboxSearch {
  return Object.fromEntries(Object.entries(search).filter(([, v]) => v !== undefined))
}

/** Values of [values] from a comma-separated list (or a list), without repeats, in their own order. */
function many(values: readonly string[], value: unknown): string | undefined {
  const raw: unknown[] = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value]
  const picked = values.filter((v) => raw.some((r) => (typeof r === 'string' ? r.trim() : r) === v))
  return picked.length > 0 ? picked.join(',') : undefined
}

/** The `type` parameter from the address. */
function typeParamOf(value: unknown): string | undefined {
  const picked = types(value)
  return picked.length > 0 ? picked.join(',') : undefined
}

/** `validateSearch` of `/inbox`: keeps what is well formed for the tab and drops the rest. */
export function parseInboxSearch(search: Record<string, unknown>): InboxSearch {
  const moved = typeof search.tab === 'string' ? MOVED[search.tab] : undefined
  const tab = moved ?? oneOf(INBOX_TABS, search.tab)
  switch (tab ?? 'tasks') {
    case 'tasks':
      return compact({
        tab,
        sort: search.sort === 'assigned' ? 'newest' : oneOf(TASK_SORTS, search.sort),
        type: typeParamOf(search.type),
        due: oneOf(DUE_FILTERS, search.due),
        task: id(search.task),
        ask: many(ASK_FILTERS, search.ask),
        from: id(search.from),
      })
    case 'drafts':
      return compact({
        tab,
        show: oneOf(['discarded'], search.show),
        by: oneOf(DRAFTS_BY, search.by),
        type: typeParamOf(search.type),
      })
    case 'progress':
      return compact({
        tab,
        part: oneOf(PART_FILTERS, search.part),
        // The old Sent's `RETURNED` and `IN_REVIEW`.
        status:
          search.status === 'RETURNED'
            ? 'returned'
            : search.status === 'IN_REVIEW'
              ? 'review'
              : oneOf(ONGOING_STATUSES, search.status),
        type: typeParamOf(search.type),
        updates: oneOf(UPDATES_FILTERS, search.updates),
      })
    case 'done':
      return compact({
        tab,
        part: oneOf(PART_FILTERS, search.part),
        outcome: many(OUTCOMES, search.outcome),
        type: typeParamOf(search.type),
        ended: oneOf(ENDED_WITHIN, typeof search.ended === 'number' ? String(search.ended) : search.ended),
      })
    case 'team':
      return compact({
        tab,
        status: oneOf(TEAM_STATUSES, search.status),
        unit: id(search.unit),
        person: id(search.person),
      })
  }
}

/** The address of [tab] with [params]: that tab's own parameters only, well formed. */
export function inboxSearch(tab: InboxTab, params: Omit<InboxSearch, 'tab'> = {}): InboxSearch {
  return parseInboxSearch({ ...params, tab })
}

/** The tab an address shows: My tasks when absent. */
export function tabOf(search: InboxSearch): InboxTab {
  return search.tab ?? 'tasks'
}

/** My tasks' memo type ids. */
export function typesOf(search: InboxSearch): string[] {
  return search.type ? types(search.type) : []
}

/** The `type` parameter for [ids] (none when empty). */
export function typeParam(ids: readonly string[]): string | undefined {
  const picked = types([...ids])
  return picked.length > 0 ? picked.join(',') : undefined
}

/** Waiting for you's "Asks you to". */
export function asksOf(search: InboxSearch): AskFilter[] {
  return (many(ASK_FILTERS, search.ask)?.split(',') ?? []) as AskFilter[]
}

/** Ended's outcomes. */
export function outcomesOf(search: InboxSearch): Outcome[] {
  return (many(OUTCOMES, search.outcome)?.split(',') ?? []) as Outcome[]
}

/** A comma-separated parameter for [values] (none when empty). */
export function listParam(values: readonly string[]): string | undefined {
  return values.length > 0 ? values.join(',') : undefined
}

/** Ongoing's status filter, or undefined for both. */
export function ongoingStatusOf(search: InboxSearch): OngoingStatus | undefined {
  return tabOf(search) === 'progress' ? oneOf(ONGOING_STATUSES, search.status) : undefined
}

/** The Team tab's status: Pending when absent. */
export function teamStatusOf(search: InboxSearch): TeamStatus {
  return (tabOf(search) === 'team' ? oneOf(TEAM_STATUSES, search.status) : undefined) ?? 'pending'
}
