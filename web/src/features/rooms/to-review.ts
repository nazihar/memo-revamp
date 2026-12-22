import { useQuery } from '@tanstack/react-query'
import { listMyReviewRoomsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { useLiveInterval } from '@/lib/live/live'

/** How often "To review" asks again while the live channel is down (a hint on the person's notifications asks at once). */
const REVIEW_POLL_MS = 60_000

/** The open review rooms the person is invited to, closing soonest first (`GET /me/review-rooms`). */
export function useRoomsToReview() {
  const interval = useLiveInterval(REVIEW_POLL_MS)
  return useQuery({ ...listMyReviewRoomsOptions(), refetchInterval: interval })
}
