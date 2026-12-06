import { useRouterState, type HistoryState } from '@tanstack/react-router'
import { useMemo } from 'react'

/**
 * What went wrong after "Schedule a meeting" saved the draft (redesign E09 decision 8, design §9): the refusal of the
 * scheduling step in words, and how many guests could not be added. The sheet opens the new draft's page with it in the
 * history entry's state, and the page says it at its top, where Schedule is in the ⋯ menu; never in a toast (Rules §11).
 * The state lives in the history entry only: not in the address, and gone for a page opened any other way.
 */
export interface ScheduleNotice {
  notScheduled?: string
  guestsFailed?: number
}

/** History state for the new draft's page, carrying [notice]. */
export function scheduleNoticeState(notice: ScheduleNotice): HistoryState & { scheduleNotice: ScheduleNotice } {
  return { scheduleNotice: notice }
}

/** A notice read back from history state, which anything may have written: well formed, or null. */
export function parseScheduleNotice(value: unknown): ScheduleNotice | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const notScheduled = typeof raw.notScheduled === 'string' ? raw.notScheduled.trim().slice(0, 500) : ''
  const guestsFailed =
    typeof raw.guestsFailed === 'number' && Number.isInteger(raw.guestsFailed) && raw.guestsFailed > 0
      ? Math.min(raw.guestsFailed, 1000)
      : 0
  if (!notScheduled && !guestsFailed) return null
  return { ...(notScheduled ? { notScheduled } : {}), ...(guestsFailed ? { guestsFailed } : {}) }
}

/** The notice the meeting page was opened with, or null. */
export function useScheduleNotice(): ScheduleNotice | null {
  const raw = useRouterState({
    select: (state) => (state.location.state as unknown as { scheduleNotice?: unknown } | undefined)?.scheduleNotice,
  })
  return useMemo(() => parseScheduleNotice(raw), [raw])
}
