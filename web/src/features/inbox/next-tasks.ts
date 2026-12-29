import { queryMyTasks } from '@/api/generated/sdk.gen'
import type { InboxPage } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { myTasksBody, type TaskQueue } from './queue'

/** How many memos Home shows (the Home board: the next five), in Full view and in Simple view. */
export const NEXT_TASKS = 5

/** My tasks due first, unfiltered: Home's links carry that queue, so the memo page offers the next task. */
export const NEXT_TASKS_QUEUE: TaskQueue = { sort: 'due', types: [] }

const body = myTasksBody(NEXT_TASKS_QUEUE, NEXT_TASKS)

/**
 * The read behind Home's memos to decide: `POST /inbox/tasks/query` due first, five rows, with the total. Its key starts
 * as My tasks' do (`{ _id: 'queryMyTasks' }`), so whatever refreshes My tasks (a claim, a bulk action) refreshes it too.
 */
export const nextTasksQuery = {
  queryKey: [{ _id: 'queryMyTasks', home: true, body }] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<InboxPage> =>
    (await queryMyTasks({ body, signal, throwOnError: true })).data,
  // A refusal would only repeat; a lost connection may not.
  retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
}
