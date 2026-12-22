import { useQuery } from '@tanstack/react-query'
import { listMyReviewRoomsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { useLiveInterval } from '@/lib/live/live'

/** How often "To review" asks again while the live channel is down (a hint on the person's notifications asks at once). */
const REVIEW_POLL_MS = 60_000

/**
 * The open review rooms with something waiting for the person's sign-off, closing soonest first (`GET
 * /me/review-rooms`, those with nothing pending left out: review S11, board R5 "not shown when there is nothing in it").
 */
export function useRoomsToReview() {
  const interval = useLiveInterval(REVIEW_POLL_MS)
  return useQuery({
    ...listMyReviewRoomsOptions(),
    refetchInterval: interval,
    select: (data) => ({ ...data, rooms: data.rooms.filter((r) => r.pending > 0) }),
  })
}
