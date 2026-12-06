import type { HistoryState } from '@tanstack/react-router'

/**
 * Scheduling refused after the draft was saved (redesign E09 T4, log/plan.md decision 8): "Schedule a meeting" opens
 * the new draft's page with the refusal in the history entry's state, and `NotScheduled` says it at the page's top,
 * where Schedule is in the ⋯ menu; never a toast (Rules §11).
 */
export function notScheduledState(reason: string): HistoryState & { notScheduled: string } {
  return { notScheduled: reason }
}

/** The refusal [notScheduledState] put in a history entry's state, or undefined. */
export function notScheduledIn(state: HistoryState): string | undefined {
  const reason = (state as unknown as { notScheduled?: unknown }).notScheduled
  return typeof reason === 'string' && reason ? reason : undefined
}
