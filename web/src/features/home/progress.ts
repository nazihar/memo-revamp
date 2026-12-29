import { useQuery } from '@tanstack/react-query'
import type { IntlShape } from 'react-intl'
import { listMyMemosOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { BoxItem } from '@/api/generated/types.gen'
import { inboxSearch } from '@/features/inbox/inbox-params'
import { useInboxSummary } from '@/features/inbox/summary'
import { daysBetween } from '@/lib/due'
import { hm, hmv } from './home-messages'

const MOST = 100

const inReviewQuery = listMyMemosOptions({ query: { box: 'sent', status: 'IN_REVIEW', limit: MOST } })

/** Memos' Ongoing list, narrowed to the person's own in review: the figure's and the section's link. */
export const IN_PROGRESS_LINK = {
  to: '/inbox',
  search: inboxSearch('progress', { part: 'wrote', status: 'review' }),
} as const

/** Whole days since [memo] went to whoever has it now. */
export function daysWaiting(memo: BoxItem, now = new Date()): number {
  return Math.max(0, daysBetween(new Date(memo.waitingSince ?? memo.updatedAt), now))
}

/** The person's memos in review, the longest wait first, and how many there are. */
export function useInProgress() {
  const query = useQuery(inReviewQuery)
  const summary = useInboxSummary()
  const since = (memo: BoxItem) => Date.parse(memo.waitingSince ?? memo.updatedAt)
  const memos = [...(query.data?.items ?? [])].sort((a, b) => since(a) - since(b))
  // The summary counts them all, for someone with more than one page of them.
  const total = memos.length < MOST ? memos.length : Math.max(memos.length, summary.data?.inReview ?? 0)
  return { query, memos, total }
}

/** "With Demo Director for 2 days", "With the Management Credit Committee for 6 days". */
export function whoseWords(intl: IntlShape, memo: BoxItem): string {
  const who = memo.withForum
    ? intl.formatMessage(hmv.committee, { name: memo.withForum })
    : intl.formatList(memo.holders.map((h) => h.name))
  return who ? intl.formatMessage(hmv.withFor, { who, days: daysWaiting(memo) }) : intl.formatMessage(hm.inReview)
}
