/** How many accounts are in each status (E07-d, `GET /admin/users/counts`): the counts on the Users tabs. */
export interface UserCounts {
  active: number
  invited: number
  locked: number
  deactivated: number
}

/**
 * The Users tabs' counts. E07 T2 adds `GET /admin/users/counts` (`countUsers`) to the contract; until its generated
 * client is on `master` this answers nothing and the tabs show no counts (AdminList draws a count only when it has one).
 * Once T2 has merged, this becomes `useQuery({ ...countUsersOptions(), staleTime: 0 }).data` (T4 log).
 */
export function useUserCounts(): UserCounts | undefined {
  return undefined
}
