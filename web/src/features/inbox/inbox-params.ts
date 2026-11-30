/**
 * The Inbox's address (redesign E04 design §4.1), every parameter defined here once: the tab tasks read it and add
 * nothing. A reload, a link and back/forward land on the same list; the Dashboard links to `?tab=tasks&sort=due` and
 * `?tab=team&unit=…&status=overdue`. Each parameter belongs to one tab; another tab's are dropped. The words that filter
 * My tasks are never in the query string: they are in the fragment (`#q=…`, research Q3), which no server sees.
 */

/** The tabs, in the board's order. Team shows only with team access, My actions only to people with actions. */
export type InboxTab = 'tasks' | 'actions' | 'drafts' | 'sent' | 'closed' | 'watching' | 'team'

export const INBOX_TABS: readonly InboxTab[] = ['tasks', 'actions', 'drafts', 'sent', 'closed', 'watching', 'team']

/** My tasks' order: due first (the default), newest or oldest assignment first. */
export type TaskSort = 'due' | 'newest' | 'oldest'
export const TASK_SORTS: readonly TaskSort[] = ['due', 'newest', 'oldest']
export const DEFAULT_TASK_SORT: TaskSort = 'due'

/** My tasks' Due filter. */
export type DueFilter = 'overdue' | 'soon' | 'later' | 'none'
export const DUE_FILTERS: readonly DueFilter[] = ['overdue', 'soon', 'later', 'none']

/** Sent's status filter (All when absent). */
export type SentStatus = 'RETURNED' | 'IN_REVIEW'
export const SENT_STATUSES: readonly SentStatus[] = ['RETURNED', 'IN_REVIEW']

/** The Team tab's status filter (Pending when absent). */
export type TeamStatus = 'pending' | 'overdue'
export const TEAM_STATUSES: readonly TeamStatus[] = ['pending', 'overdue']

/** My actions' lists: To verify or I'm involved; To do when absent. */
export type ActionList = 'verify' | 'involved'
export const ACTION_LISTS: readonly ActionList[] = ['verify', 'involved']

/** At most this many memo types in My tasks' filter (the query's `types`, ≤ 10). */
export const MAX_TYPES = 10

/** The filter words' longest form (the query's `q`, 1–200). */
export const MAX_WORDS = 200

/** What the Inbox's address keeps. Defaults are left out. */
export interface InboxSearch {
  tab?: InboxTab
  /** My tasks: the order. The old `assigned` reads as `newest`. */
  sort?: TaskSort
  /** My tasks: memo type ids, comma-separated in the address (see [typesOf]). */
  type?: string
  /** My tasks: the Due filter. */
  due?: DueFilter
  /** My tasks: the task shown in the reading pane (T13). */
  task?: string
  /** Sent: `RETURNED` or `IN_REVIEW`; Team: `pending` or `overdue` (see [sentStatusOf], [teamStatusOf]). */
  status?: SentStatus | TeamStatus
  /** Team: the unit. */
  unit?: string
  /** Team: the person. */
  person?: string
  /** My actions: the list. */
  list?: ActionList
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

/** `validateSearch` of `/inbox`: keeps what is well formed for the tab and drops the rest. */
export function parseInboxSearch(search: Record<string, unknown>): InboxSearch {
  const tab = oneOf(INBOX_TABS, search.tab)
  switch (tab ?? 'tasks') {
    case 'tasks': {
      const picked = types(search.type)
      return compact({
        tab,
        sort: search.sort === 'assigned' ? 'newest' : oneOf(TASK_SORTS, search.sort),
        type: picked.length > 0 ? picked.join(',') : undefined,
        due: oneOf(DUE_FILTERS, search.due),
        task: id(search.task),
      })
    }
    case 'sent':
      return compact({ tab, status: oneOf(SENT_STATUSES, search.status) })
    case 'team':
      return compact({
        tab,
        status: oneOf(TEAM_STATUSES, search.status),
        unit: id(search.unit),
        person: id(search.person),
      })
    case 'actions':
      return compact({ tab, list: oneOf(ACTION_LISTS, search.list) })
    default:
      return compact({ tab })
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

/** Sent's status filter, or undefined for All. */
export function sentStatusOf(search: InboxSearch): SentStatus | undefined {
  return tabOf(search) === 'sent' ? oneOf(SENT_STATUSES, search.status) : undefined
}

/** The Team tab's status: Pending when absent. */
export function teamStatusOf(search: InboxSearch): TeamStatus {
  return (tabOf(search) === 'team' ? oneOf(TEAM_STATUSES, search.status) : undefined) ?? 'pending'
}

/**
 * My tasks' filter words, from the fragment (`#q=Meghna`). The fragment is never sent to a server, so the words stay
 * out of access logs (AGENTS.md §3.4), while reload, back/forward and links still work.
 */
export function wordsOf(hash: string): string | undefined {
  const q = new URLSearchParams(hash.replace(/^#/, '')).get('q')?.trim().slice(0, MAX_WORDS).trim()
  return q === '' ? undefined : q
}

/** The fragment (without "#") that holds the words [q]; empty when there are none. */
export function wordsHash(q: string | undefined): string {
  const clean = q?.trim().slice(0, MAX_WORDS).trim()
  return clean ? `q=${encodeURIComponent(clean)}` : ''
}
