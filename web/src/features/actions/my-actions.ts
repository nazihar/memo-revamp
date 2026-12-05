import { useQuery } from '@tanstack/react-query'
import { getMyActionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MyActionCounts } from '@/api/generated/types.gen'

const total = (c: MyActionCounts | undefined) => (c ? c.mine + c.toVerify + c.contributing : 0)

/**
 * The counts for the inbox's "My actions" tab: asked once with the smallest page. The tab's name carries what waits for
 * the person, to do and to verify ("My actions, 3"; the Inbox frame, redesign E04 T5). A person with no actions sees no
 * new tab (principle 6), unless they open it by its address.
 */
export function useMyActionCounts(): { counts?: MyActionCounts; visible: boolean } {
  const counts = useQuery(getMyActionsOptions({ query: { tab: 'MINE', limit: 1 } })).data?.counts
  return { counts, visible: total(counts) > 0 }
}
