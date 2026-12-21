import type { QueryClient } from '@tanstack/react-query'
import { inboxSummaryQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { client } from '@/api/generated/client.gen'

/**
 * Keeps the Inbox's figures (`summary.ts`) current after changes. Installed by the entry (`main.tsx`), apart from the
 * summary's own hooks, so what those import (the live channel's hook, E07 T4) stays in the signed-in frame's start-up
 * code rather than every page's (NFR P5).
 */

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
