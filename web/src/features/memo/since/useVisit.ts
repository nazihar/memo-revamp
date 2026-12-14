import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { visitMemo } from '@/api/generated/sdk.gen'
import { newIdempotencyKey } from '@/lib/idempotency'

/** The lists whose unread dots a visit clears (design §9.1, §9.4): My tasks (its read and E04's query) and
 * the Inbox's memo lists (Drafts, Ongoing, Ended). */
const UNREAD_LISTS = new Set(['listMyTasks', 'queryMyTasks', 'queryMyMemos'])

/**
 * The visit (design §9.1, ADR-0073): `POST /memos/{id}/visits` once per mount. The `visitId` is made once per mount, so
 * React's double mount, a retry or a remount of the query repeat the same visit, which the server answers the same and
 * records once. The answer is kept for the whole visit (no refetch on focus or reconnect), so the card and the New tags
 * stay while the person reads; a later mount is a new visit. After it answers, My tasks and the memo lists are read again so
 * their dots clear. A failed visit is only an error on the query: callers show nothing for it.
 *
 * The server keeps the `visitId` per memo and reader, so one id serves any memo the mount shows (J and K on the page).
 */
export function useVisit(memoId: string) {
  const [visitId] = useState(newIdempotencyKey)
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: ['memoVisit', memoId, visitId] as const,
    queryFn: async () => {
      const { data } = await visitMemo({ path: { id: memoId }, body: { visitId }, throwOnError: true })
      void queryClient.invalidateQueries({
        predicate: (query) => UNREAD_LISTS.has((query.queryKey[0] as { _id?: string } | undefined)?._id ?? ''),
      })
      return data
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: false,
  })
}
