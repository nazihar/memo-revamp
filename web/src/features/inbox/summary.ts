import { useQuery } from '@tanstack/react-query'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import { inboxSummaryOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MenuBadge } from '@/components/shell/AppSidebar'
import { useLiveInterval } from '@/lib/live/live'

/**
 * The sidebar badge's words. They show on every page, so they are in core (`nav.*`), not in the `inbox` part.
 */
const messages = defineMessages<{ named: { label: string; count: number } }>({
  named: {
    id: 'nav.inbox.waiting',
    defaultMessage: '{label}, {count, number} waiting for you',
  },
})

/**
 * How often the summary is asked for while the page is visible and the live channel is not live (E07 T4: live, a
 * `user.notifications` hint reads it again at once), and how long an answer is fresh (the bell's minute).
 */
export const SUMMARY_POLL_MS = 60_000

/**
 * The person's Inbox figures (`GET /inbox/summary`, redesign E04 design §3.2 and §5): open tasks, overdue, due this
 * week, memos in review and returned. One query serves the sidebar's badge, Home's At a glance and Needs your
 * decision, and the My tasks tab's count; it is asked again every minute while the page is visible, and after any
 * successful change (`summary-refresh.ts`). Live (E07 T4), [useInboxSummary] stops the minute's poll: a hint asks.
 */
export function inboxSummaryQuery(enabled = true) {
  return {
    ...inboxSummaryOptions(),
    enabled,
    staleTime: SUMMARY_POLL_MS,
    refetchInterval: SUMMARY_POLL_MS,
    refetchIntervalInBackground: false,
  }
}

/** The summary, while [enabled] (signed in); polled only while the live channel is not live. */
export function useInboxSummary(enabled = true) {
  const refetchInterval = useLiveInterval(SUMMARY_POLL_MS)
  return useQuery({ ...inboxSummaryQuery(enabled), refetchInterval })
}

/** The biggest count the badge writes out; past it, "99+". */
const MOST = 99

/**
 * A menu entry's badge for [count] waiting for the person (design §5; Memos, 2026-12-14: the open tasks and the memos sent
 * back, as Waiting for you counts them; Actions: those to do and to verify): nothing at 0; the count in the organisation's digits, "99+" past 99; and the
 * link's name, "Memos, 8 waiting for you", which the collapsed link's tooltip repeats.
 */
export function menuBadge(intl: IntlShape, count: number | undefined): MenuBadge | undefined {
  if (!count || count <= 0) return undefined
  return {
    text: count > MOST ? `${intl.formatNumber(MOST)}+` : intl.formatNumber(count),
    name: (label) => intl.formatMessage(messages.named, { label, count }),
  }
}

/** The sidebar's badges (`routes/_shell.tsx`), while [signedIn]: Memos' from the summary, Actions' from [actions]. */
export function useMenuBadges(signedIn: boolean, actions: number): { inbox?: MenuBadge; actions?: MenuBadge } {
  const intl = useIntl()
  const summary = useInboxSummary(signedIn).data
  const memos = menuBadge(intl, summary ? summary.tasks + summary.returned : undefined)
  const given = menuBadge(intl, actions)
  return { ...(memos ? { inbox: memos } : {}), ...(given ? { actions: given } : {}) }
}
