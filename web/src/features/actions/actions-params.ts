/**
 * The address of Actions (`/actions`; feature updates, items 5 and 31), apart from the page so the route reads it without
 * the page's code. The words that filter the list are in the fragment (`#q=…`), which no server sees (`lib/list-words`).
 * The list was the Inbox's "Committee actions" tab: `/inbox?tab=actions` with the same parameters opens this page.
 */

/**
 * Your part (2026-12-15, one table): the actions given to you, those you verify, those you are named on. In the address
 * as `list`, comma-separated: absent for the two that need you (given to you, to verify), `all` for no narrowing.
 */
export type ActionList = 'mine' | 'verify' | 'involved'
export const ACTION_LISTS: readonly ActionList[] = ['mine', 'verify', 'involved']
const DEFAULT_ACTION_LISTS: readonly ActionList[] = ['mine', 'verify']
const ALL_ACTIONS = 'all'

/** The Status filter: the word each action shows. */
export type RagFilter = 'overdue' | 'due_soon' | 'at_risk' | 'on_track' | 'to_verify'
const RAG_FILTERS: readonly RagFilter[] = ['overdue', 'due_soon', 'at_risk', 'on_track', 'to_verify']

/** What the address holds; defaults are left out. */
export interface ActionsSearch {
  /** Your part, comma-separated, or `all` (see [actionListsOf]). */
  list?: string
  /** The latest update first; due first when absent. */
  sort?: 'changed'
  /** Where from: a committee's id, or `meeting` or `memo` for the actions without a committee. */
  forum?: string
  /** The words shown, comma-separated (see [ragsOf]). */
  rag?: string
}

const ID = /^[\w-]{1,64}$/

/** Values of [values] from a comma-separated list (or a list), without repeats, in their own order. */
function many<T extends string>(values: readonly T[], value: unknown): T[] {
  const raw: unknown[] = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value]
  return values.filter((v) => raw.some((r) => (typeof r === 'string' ? r.trim() : r) === v))
}

/** `validateSearch` of `/actions`: keeps what is well formed and drops the rest. */
export function parseActionsSearch(search: Record<string, unknown>): ActionsSearch {
  const picked = many(ACTION_LISTS, search.list)
  const list = search.list === ALL_ACTIONS ? ALL_ACTIONS : picked.length > 0 ? actionListParam(picked) : undefined
  const forum = typeof search.forum === 'number' ? String(search.forum) : search.forum
  const rag = many(RAG_FILTERS, search.rag).join(',')
  return {
    ...(list ? { list } : {}),
    ...(search.sort === 'changed' ? { sort: 'changed' as const } : {}),
    ...(typeof forum === 'string' && ID.test(forum) ? { forum } : {}),
    ...(rag ? { rag } : {}),
  }
}

/** Your part: the parts listed, none for every part. */
export function actionListsOf(search: ActionsSearch): ActionList[] {
  if (search.list === ALL_ACTIONS) return []
  const picked = many(ACTION_LISTS, search.list)
  return picked.length > 0 ? picked : [...DEFAULT_ACTION_LISTS]
}

/** The `list` parameter for [lists]: none for the default two, `all` for none chosen. */
export function actionListParam(lists: readonly string[]): string | undefined {
  const picked = ACTION_LISTS.filter((l) => lists.includes(l))
  if (picked.length === 0) return ALL_ACTIONS
  return picked.join(',') === DEFAULT_ACTION_LISTS.join(',') ? undefined : picked.join(',')
}

/** The Status filter's words. */
export function ragsOf(search: ActionsSearch): RagFilter[] {
  return many(RAG_FILTERS, search.rag)
}
