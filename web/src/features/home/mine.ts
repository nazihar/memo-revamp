import type { IntlShape } from 'react-intl'
import { listMyMemosOptions } from '@/api/generated/@tanstack/react-query.gen'

/** How many memos Your memos shows (the Home board). */
export const MINE_SHOWN = 4

/** The person's memos returned to them: Your memos' first rows, and At a glance's Returned tile's link when one. */
export const returnedQuery = listMyMemosOptions({ query: { box: 'sent', status: 'RETURNED', limit: MINE_SHOWN } })

/** Then the memos in review, then two drafts. */
export const inReviewQuery = listMyMemosOptions({ query: { box: 'sent', status: 'IN_REVIEW', limit: MINE_SHOWN } })
export const draftsQuery = listMyMemosOptions({ query: { box: 'drafts', limit: 2 } })

const DAY = 86_400_000

/** When something happened, as the board writes it: "09:30" today, "yesterday", then "5 Nov". */
export function sinceWords(intl: IntlShape, iso: string, now: Date = new Date()): string {
  const at = new Date(iso)
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((start(now) - start(at)) / DAY)
  if (days <= 0) return intl.formatTime(at, { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return intl.formatRelativeTime(-1, 'day', { numeric: 'auto' })
  return intl.formatDate(at, { day: 'numeric', month: 'short' })
}
