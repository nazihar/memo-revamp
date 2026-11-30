import { useQuery, type QueryFunction } from '@tanstack/react-query'
import { listTeamTasksOptions, type listTeamTasksQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import type { Named, TeamPage } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'

type ProbeKey = ReturnType<typeof listTeamTasksQueryKey>

/**
 * One row of the team view. A 403 is an answer ("no team"), not a failure, so it is kept like any other for a few
 * minutes: the shell (the Dashboard entry, E03 T2) and the inbox then share one request instead of each asking again.
 */
function teamProbe() {
  const options = listTeamTasksOptions({ query: { limit: 1 } })
  const read = options.queryFn as QueryFunction<TeamPage, ProbeKey>
  const queryFn: QueryFunction<TeamPage | null, ProbeKey> = async (context) => {
    try {
      return await read(context)
    } catch (error) {
      if (isProblem(error) && error.status === 403) return null
      throw error
    }
  }
  return { queryKey: options.queryKey, queryFn }
}

/**
 * Whether the viewer has a team view (design E05 §5): one small request, kept for a few minutes. Heads and holders of
 * `inbox.team.read` get the units they oversee; everyone else gets 403, and the Team tab stays hidden.
 */
export function useTeamAccess(enabled = true) {
  const probe = useQuery({ ...teamProbe(), enabled, staleTime: 5 * 60_000, retry: false })
  return {
    pending: enabled && probe.isPending,
    visible: probe.isSuccess && probe.data !== null,
    units: probe.data?.units ?? ([] as Named[]),
  }
}
