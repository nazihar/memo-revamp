import type { QueryKey } from '@tanstack/react-query'
import { queryTeamTasks } from '@/api/generated/sdk.gen'
import type { TeamQuery } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { teamStatusOf, wordsOf, type InboxSearch } from './inbox-params'

/**
 * `POST /inbox/team/query`'s body for the Team tab at the address ([search], and the words from [hash]), [limit] rows a
 * batch (the cursor is added per page). The words go in the body, never in a URL (AGENTS.md §3.4).
 */
export function teamTasksBody(search: InboxSearch, hash: string, limit: number): TeamQuery {
  const q = wordsOf(hash)
  return {
    status: teamStatusOf(search) === 'overdue' ? 'OVERDUE' : 'PENDING',
    limit,
    ...(search.unit ? { unit: search.unit } : {}),
    ...(search.person ? { person: search.person } : {}),
    ...(q ? { q } : {}),
  }
}

/** The key part that matches every Team tab query, whatever its body. */
export const TEAM_TASKS_KEY = [{ _id: 'queryTeamTasks' }] as const

/**
 * The Team tab's query key: `[{ _id: 'queryTeamTasks', _infinite, body }]`, the shape of the generated keys, so
 * `invalidateQueries({ queryKey: TEAM_TASKS_KEY })` refetches every view of the list.
 */
export function teamTasksQueryKey(body: TeamQuery) {
  return [{ _id: 'queryTeamTasks', _infinite: true, body }] as const satisfies QueryKey
}

/**
 * The infinite query behind the Team tab (without the paging, which `useShowMore` adds). `queryTeamTasks` is a POST,
 * so the words stay out of the address and the access logs; only a mutation is generated for it, hence this hand-made
 * query.
 */
export function teamTasksOptions(body: TeamQuery) {
  return {
    queryKey: teamTasksQueryKey(body),
    queryFn: async ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await queryTeamTasks({ body: page, signal, throwOnError: true })
      return data
    },
    // Refusals (the words' rate limit, a bad body) would only repeat; a lost connection may not.
    retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
  }
}
