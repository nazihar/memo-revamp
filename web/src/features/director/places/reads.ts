import { useQuery } from '@tanstack/react-query'
import { getMyActionsOptions, listMySignaturesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionSummary, MeetingSummaryResponse } from '@/api/generated/types.gen'
import { orgToday } from '@/lib/org-today'

// The places' reads (Phase 5 E08 T4): existing endpoints only (design §3).

/** The waiting signatures (`GET /me/signatures?state=WAITING`, E06): the same query on Home and Votes and signatures. */
export function useWaitingSignatures() {
  return useQuery(listMySignaturesOptions({ query: { state: 'WAITING' } }))
}

/** The person's open actions (`GET /me/actions`, tab MINE): Home's line and My actions. */
export function useMyOpenActions() {
  return useQuery(getMyActionsOptions({ query: { tab: 'MINE', limit: 100 } }))
}

/** Days from the organisation's today to [date] (`YYYY-MM-DD`): negative when it has passed. */
export function daysUntil(date: string, today = orgToday()): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

/** Open actions overdue, and those due within the next seven days (design §6 D2). */
export function actionsDue(items: readonly ActionSummary[]): { overdue: number; soon: number } {
  let overdue = 0
  let soon = 0
  for (const a of items) {
    if (a.status === 'DONE_PENDING' || a.status === 'DRAFT' || !a.dueDate) continue
    const days = daysUntil(a.dueDate)
    if (days < 0 || a.rag.word === 'OVERDUE') overdue += 1
    else if (days <= 7) soon += 1
  }
  return { overdue, soon }
}

/** The answer a meeting asks of the reader: a reply while one is wanted (as `CardReply` asks it). */
export function asksReply(m: MeetingSummaryResponse): boolean {
  const r = m.rsvp
  if (!r || m.status === 'DRAFT' || m.status === 'CANCELLED') return false
  return r.canAnswer && (!r.answer || r.stale)
}
