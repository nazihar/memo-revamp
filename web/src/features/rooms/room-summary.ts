import { useQuery } from '@tanstack/react-query'
import { getReviewRoomOptions } from '@/api/generated/@tanstack/react-query.gen'
import { useLiveInterval } from '@/lib/live/live'
import { ROOM_POLL_MS } from './data'

/**
 * The summary of a room, read again while it is a draft or open (every 60 s, or at once on the live channel's hint):
 * its own state decides, not the meeting's cached status, so a page open over a close, a withdrawal or someone else's
 * Open the room follows it (review S1). An ended room ([live] false) is read once.
 */
export function useRoomSummary(meetingId: string, live: boolean) {
  const interval = useLiveInterval(ROOM_POLL_MS, meetingId)
  return useQuery({
    ...getReviewRoomOptions({ path: { meetingId } }),
    retry: false,
    refetchInterval: (query) => {
      const state = query.state.data?.state
      return live && (state === undefined || state === 'DRAFT' || state === 'OPEN') ? interval : false
    },
  })
}
