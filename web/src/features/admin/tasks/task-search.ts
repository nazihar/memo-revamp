import { isProblem } from '@/api/http'
import { searchOpenTasks } from '@/api/generated/sdk.gen'
import type { OpenTaskSearch } from '@/api/generated/types.gen'

/** The key every open tasks query starts with, whatever its filters: refreshed after a reassignment or a release. */
export const OPEN_TASKS_KEY = [{ _id: 'searchOpenTasks' }] as const

/**
 * The infinite query behind Open tasks (without the paging, which `useShowMore` adds). The words travel in the body, so
 * the API is a POST and only a mutation is generated for it, hence this hand-made query (as the inbox's `memo-list`).
 */
export function openTasksOptions(body: OpenTaskSearch) {
  return {
    queryKey: [{ _id: 'searchOpenTasks', _infinite: true, body }] as const,
    queryFn: async ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await searchOpenTasks({ body: page, signal, throwOnError: true })
      return data
    },
    retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
  }
}
