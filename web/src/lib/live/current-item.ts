import { useQuery } from '@tanstack/react-query'
import { getMeetingAttendanceOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { AttendanceResponse } from '@/api/generated/types.gen'
import { useLiveInterval, useLiveMeeting } from './live'

/** How often the item in progress is read while the channel is not live: the register's interval (flow Y1). */
const FALLBACK_MS = 15_000

/**
 * The item in progress of [meetingId] (ADR-0064 amended, design E07 §1.3), for screens that follow the meeting: the book
 * (E08, lead's decision L4) and the live screens (T6). It is the register's `itemInProgress` (`seq` is the next move's
 * `If-Match`), read again on `meeting.progress`, or every 15 seconds while not live; `null` before the first move.
 * Not read (nor its topic watched) while [enabled] is false: a book viewer outside a meeting under way.
 */
export function useCurrentItem(meetingId: string, enabled = true) {
  useLiveMeeting(enabled ? meetingId : undefined)
  const refetchInterval = useLiveInterval(FALLBACK_MS, meetingId)
  return useQuery({
    ...getMeetingAttendanceOptions({ path: { meetingId } }),
    enabled,
    refetchInterval,
    select: (register: AttendanceResponse) => register.itemInProgress ?? null,
  })
}
