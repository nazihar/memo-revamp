import { useQuery } from '@tanstack/react-query'
import { countUsersOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { UserCountsResponse } from '@/api/generated/types.gen'

/** How many accounts are in each status (E07-d, `GET /admin/users/counts`): the counts on the Users tabs. */
export type UserCounts = UserCountsResponse

/**
 * The Users tabs' counts, fresh on every visit (an action elsewhere changes them). Until they arrive, or if they fail,
 * the tabs show no counts: AdminList draws a count only when it has one.
 */
export function useUserCounts(): UserCounts | undefined {
  return useQuery({ ...countUsersOptions(), staleTime: 0 }).data
}
