import { useQuery, type QueryClient } from '@tanstack/react-query'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import { inboxSummaryOptions, inboxSummaryQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { client } from '@/api/generated/client.gen'
import type { MenuBadge } from '@/components/shell/AppSidebar'

/**
 * The sidebar badge's words. They show on every page, so they are in core (`nav.*`), not in the `inbox` part.
 */
const messages = defineMessages<{ named: { label: string; count: number } }>({
  named: {
    id: 'nav.inbox.waiting',
    defaultMessage: '{label}, {count, number} waiting for you',
  },
})

/** How often the summary is asked for while the page is visible, and how long an answer is fresh (the bell's minute). */
export const SUMMARY_POLL_MS = 60_000

/**
 * The person's Inbox figures (`GET /inbox/summary`, redesign E04 design §3.2 and §5): open tasks, overdue, due this
 * week, memos in review and returned. One query serves the sidebar's badge, Home's At a glance and Needs your
 * decision, and the My tasks tab's count; it is asked again every minute while the page is visible, and after any
 * successful change ([refreshSummaryOnChanges]).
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

/** The summary, while [enabled] (signed in). */
export function useInboxSummary(enabled = true) {
  return useQuery(inboxSummaryQuery(enabled))
}

/** Requests that change something; of these, [UNCHANGED] leave the figures as they are. */
const CHANGES = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Requests that leave the figures alone: POSTs that only read (My tasks' list, asked at each filter change; search; the
 * previews and checks), the memo page's visit, and signing in or out (the summary is not the person's then).
 */
const UNCHANGED = [
  /\/inbox\/tasks\/query$/,
  /\/inbox\/memos\/query$/,
  /\/inbox\/team\/query$/,
  /\/me\/actions\/query$/,
  /\/search(\/suggest)?$/,
  /(\/|-)preview$|\/simulate$|\/validate$|\/check$|\/lookup$/,
  /\/visits$/,
  /\/api\/v1\/(auth|platform)\//,
]

/** Whether [request] may have changed the Inbox's figures. */
function changes(request: Request): boolean {
  if (!CHANGES.has(request.method.toUpperCase())) return false
  const path = new URL(request.url).pathname
  return !UNCHANGED.some((pattern) => pattern.test(path))
}

/** The query client the summary lives in (the app's; each test's). */
let target: QueryClient | undefined

/**
 * Marks the summary stale after any successful change (redesign E04 design §5): a decision, claim, return or submit
 * changes the figures, and one small read is cheaper than listing every change. Pages showing it read it again at
 * once (the badge, Home, the tab's count); the others when they next show it. It listens to the API client's
 * responses, not only the query client's mutations: most of the app's changes (a decision, a claim) call the client
 * directly. Installed once (`main.tsx`); a later call moves it to [queryClient].
 */
export function refreshSummaryOnChanges(queryClient: QueryClient): void {
  if (target === undefined) {
    client.interceptors.response.use((response, request) => {
      if (response.ok && target && changes(request)) void target.invalidateQueries({ queryKey: inboxSummaryQueryKey() })
      return response
    })
  }
  target = queryClient
}

/** The biggest count the badge writes out; past it, "99+". */
const MOST = 99

/**
 * The sidebar's Inbox badge for [count] waiting for the person (design §5; 2026-12-14: the open tasks and the memos sent
 * back, as Waiting for you counts them): nothing at 0; the count in the organisation's digits, "99+" past 99; and the
 * link's name, "Inbox, 8 waiting for you", which the collapsed link's tooltip repeats.
 */
export function inboxBadge(intl: IntlShape, count: number | undefined): MenuBadge | undefined {
  if (!count || count <= 0) return undefined
  return {
    text: count > MOST ? `${intl.formatNumber(MOST)}+` : intl.formatNumber(count),
    name: (label) => intl.formatMessage(messages.named, { label, count }),
  }
}

/** The sidebar's badges from the summary (`routes/_shell.tsx`): the Inbox's, while [signedIn]. */
export function useInboxBadges(signedIn: boolean): { inbox?: MenuBadge } {
  const intl = useIntl()
  const summary = useInboxSummary(signedIn).data
  const badge = inboxBadge(intl, summary ? summary.tasks + summary.returned : undefined)
  return badge ? { inbox: badge } : {}
}
