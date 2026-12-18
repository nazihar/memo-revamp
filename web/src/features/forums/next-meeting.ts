import { useInfiniteQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { listForumMeetingsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { OPEN } from '@/features/meetings/shared'

/**
 * The committee's next meeting: the first open one, not a draft, that has not ended (open meetings can lie in the past
 * until someone closes them). It reads the same pages as the Meetings tab's Upcoming list, and the next page while none
 * of those loaded qualifies. [pending] while it is still looking.
 */
export function useNextMeeting(forumId: string, enabled = true): { next?: MeetingSummaryResponse; pending: boolean } {
  const page = { path: { forumId }, query: { status: OPEN } }
  const meetings = useInfiniteQuery({
    ...listForumMeetingsInfiniteOptions(page),
    initialPageParam: page,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  })
  const [now] = useState(() => Date.now())
  const next = meetings.data?.pages
    .flatMap((p) => p.items)
    .find((m) => m.status !== 'DRAFT' && new Date(m.endsAt).getTime() >= now)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = meetings
  const looking = enabled && !next && hasNextPage
  useEffect(() => {
    if (looking && !isFetchingNextPage) void fetchNextPage()
  }, [looking, isFetchingNextPage, fetchNextPage])
  return { next, pending: enabled && (meetings.isPending || looking) }
}
