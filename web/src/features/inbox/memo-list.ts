import type { QueryKey } from '@tanstack/react-query'
import { queryMyMemos } from '@/api/generated/sdk.gen'
import type { MemoListQuery } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import {
  ongoingStatusOf,
  outcomesOf,
  typesOf,
  wordsOf,
  type InboxSearch,
  type Outcome,
  type PartFilter,
} from './inbox-params'

/** The memo lists of the Inbox (2026-12-14): Drafts, Ongoing and Ended, and the memos sent back in Waiting for you. */
export type MemoListView = MemoListQuery['view']

const PART = {
  wrote: 'WROTE',
  decided: 'DECIDED',
  opinion: 'OPINION',
  copy: 'COPY',
  mentioned: 'MENTIONED',
  committee: 'COMMITTEE',
} as const satisfies Record<PartFilter, NonNullable<MemoListQuery['parts']>[number]>

const OUTCOME = {
  approved: 'APPROVED',
  rejected: 'REJECTED',
  withdrawn: 'WITHDRAWN',
  cancelled: 'CANCELLED',
  closed: 'CLOSED',
} as const satisfies Record<Outcome, NonNullable<MemoListQuery['statuses']>[number]>

/**
 * `POST /inbox/memos/query`'s body for the tab [view] shows at the address ([search], and the words from [hash]), [limit]
 * rows a batch (the cursor is added per page). The words go in the body, never in a URL (AGENTS.md §3.4).
 */
export function memoListBody(view: MemoListView, search: InboxSearch, hash: string, limit: number): MemoListQuery {
  const q = wordsOf(hash)
  const types = typesOf(search)
  const body: MemoListQuery = { view, limit, ...(q ? { q } : {}), ...(types.length > 0 ? { types } : {}) }
  switch (view) {
    case 'DRAFTS':
    case 'DISCARDED':
      if (search.by) body.parts = [search.by === 'me' ? 'STARTED' : 'COAUTHORED']
      return body
    case 'ONGOING': {
      if (search.part) body.parts = [PART[search.part]]
      const status = ongoingStatusOf(search)
      if (status) body.statuses = [status === 'review' ? 'IN_REVIEW' : 'RETURNED']
      if (search.updates) body.watching = search.updates === 'on'
      return body
    }
    case 'ENDED': {
      if (search.part) body.parts = [PART[search.part]]
      const outcomes = outcomesOf(search)
      if (outcomes.length > 0) body.statuses = outcomes.map((o) => OUTCOME[o])
      if (search.ended) body.endedWithinDays = Number(search.ended)
      return body
    }
    case 'RETURNED':
      return body
  }
}

/**
 * How many memos of [view] the reader has a part in (the discarded drafts, for the link on Drafts; the drafts, for Home's
 * link); under the lists' key, so it follows them.
 */
export function memoCountOptions(view: MemoListView) {
  const body: MemoListQuery = { view, limit: 1 }
  return {
    queryKey: [{ _id: 'queryMyMemos', body }] as const satisfies QueryKey,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const { data } = await queryMyMemos({ body, signal, throwOnError: true })
      return data.total ?? data.items.length
    },
    retry: false,
  }
}

/** The key part that matches every memo list, whatever its body. */
export const MY_MEMOS_KEY = [{ _id: 'queryMyMemos' }] as const

/** A memo list's query key, the shape of the generated keys. */
export function myMemosQueryKey(body: MemoListQuery) {
  return [{ _id: 'queryMyMemos', _infinite: true, body }] as const satisfies QueryKey
}

/**
 * The infinite query behind a memo list (without the paging, which `useShowMore` adds). `queryMyMemos` is a POST, so
 * only a mutation is generated for it, hence this hand-made query.
 */
export function myMemosOptions(body: MemoListQuery) {
  return {
    queryKey: myMemosQueryKey(body),
    queryFn: async ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await queryMyMemos({ body: page, signal, throwOnError: true })
      return data
    },
    // Refusals (the filter's rate limit, a bad body) would only repeat; a lost connection may not.
    retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
  }
}
