import { queryMyTasks } from '@/api/generated/sdk.gen'
import type { InboxPage } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { myTasksBody, type TaskQueue } from './queue'

/** How many memos Simple view's Home shows. */
export const NEXT_TASKS = 5

/** My tasks due first, unfiltered: Home's links carry that queue, so the memo page offers the next task. */
export const NEXT_TASKS_QUEUE: TaskQueue = { sort: 'due', types: [] }

/**
 * The first [limit] memos to decide: `POST /inbox/tasks/query` due first, with the total. Its key starts as My tasks' do
 * (`{ _id: 'queryMyTasks' }`), so whatever refreshes My tasks (a claim, a bulk action) refreshes it too.
 */
function firstTasks(limit: number) {
  const body = myTasksBody(NEXT_TASKS_QUEUE, limit)
  return {
    queryKey: [{ _id: 'queryMyTasks', home: true, body }] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<InboxPage> =>
      (await queryMyTasks({ body, signal, throwOnError: true })).data,
    // A refusal would only repeat; a lost connection may not.
    retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
  }
}

/** The read behind Simple view's memos to decide: the next five. */
export const nextTasksQuery = firstTasks(NEXT_TASKS)

/** The read behind Home's "Waiting for you": all of them, up to the most one read gives. */
export const allTasksQuery = firstTasks(100)
