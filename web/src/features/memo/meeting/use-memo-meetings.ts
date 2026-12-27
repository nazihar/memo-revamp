import { useQuery } from '@tanstack/react-query'
import { listMemoMeetingsOptions } from '@/api/generated/@tanstack/react-query.gen'

/** The meetings [memoId] is on as far as the reader may know, and the people who wait for an answer (ADR-0086). */
export function useMemoMeetings(memoId: string) {
  return useQuery(listMemoMeetingsOptions({ path: { memoId } }))
}
