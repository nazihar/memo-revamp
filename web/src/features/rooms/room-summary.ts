import { useQuery } from '@tanstack/react-query'
import { getReviewRoomOptions } from '@/api/generated/@tanstack/react-query.gen'
import { useLiveInterval } from '@/lib/live/live'
import { ROOM_POLL_MS } from './data'

/** The summary of a room, read again while it is open (every 60 s, or at once on the live channel's hint). */
export function useRoomSummary(meetingId: string, open: boolean) {
  const interval = useLiveInterval(ROOM_POLL_MS, meetingId)
  return useQuery({
    ...getReviewRoomOptions({ path: { meetingId } }),
    retry: false,
    refetchInterval: open ? interval : false,
  })
}
