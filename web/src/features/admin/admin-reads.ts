import { useQuery } from '@tanstack/react-query'
import {
  countUsersOptions,
  getMailLogOptions,
  listAllMemoTypesOptions,
  listDoaVersionsOptions,
  listForumTypesOptions,
  listImportBatchesOptions,
  listOpenTasksOptions,
  listWorkflowDefinitionsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { ImportBatchSummary } from '@/api/generated/types.gen'
import { useMyAccess } from '@/features/access/access'
import { useSession } from '@/features/auth/session'

/** An import in one of these states has ended. */
const ENDED: readonly ImportBatchSummary['state'][] = ['COMPLETED', 'CLOSED', 'ABANDONED']
/** How many batches the overview reads to count those in progress (an organisation runs a few at a time). */
const IMPORTS_READ = 50
/** An email that failed longer ago is in the log, not on the overview. */
const FAILED_DAYS = 7

/**
 * What the administration overview reads (feature updates, item 38). Each read runs only for a viewer who may open its
 * page. `settled` is false until every one has answered; `failed` says that one did not, and `retry` asks those again.
 */
export function useAdminReads() {
  const session = useSession()
  const access = useMyAccess(session.data?.state === 'AUTHENTICATED')
  const may = (permission: string) => access.data?.permissions.some((p) => p.key === permission) ?? false

  const tasks = useQuery({ ...listOpenTasksOptions({ query: { limit: 1 } }), enabled: may('workflow.tasks.reassign') })
  const users = useQuery({ ...countUsersOptions(), enabled: may('identity.users.manage') })
  const mail = useQuery({
    ...getMailLogOptions({ query: { status: 'FAILED', limit: 1, days: FAILED_DAYS } }),
    enabled: may('notification.settings.manage'),
  })
  const memoTypes = useQuery({ ...listAllMemoTypesOptions(), enabled: may('memo.types.approve') })
  const workflows = useQuery({ ...listWorkflowDefinitionsOptions(), enabled: may('workflow.definitions.approve') })
  const doa = useQuery({ ...listDoaVersionsOptions(), enabled: may('workflow.doa.approve') })
  const forumTypes = useQuery({ ...listForumTypesOptions(), enabled: may('forum.types.approve') })
  const imports = useQuery({
    ...listImportBatchesOptions({ query: { limit: IMPORTS_READ } }),
    enabled: may('memo.import'),
  })

  // What can be waiting; an import that is running needs nobody.
  const waiting = [tasks, users, mail, memoTypes, workflows, doa, forumTypes]
  return {
    me: session.data?.user?.id,
    tasks,
    users,
    mail,
    memoTypes,
    workflows,
    doa,
    forumTypes,
    importing: (imports.data?.batches ?? []).filter((b) => !ENDED.includes(b.state)).length,
    settled: access.isSuccess && waiting.every((q) => !q.isLoading),
    failed: waiting.some((q) => q.isError),
    retry: () => {
      for (const q of waiting) if (q.isError) void q.refetch()
    },
  }
}

export type AdminReads = ReturnType<typeof useAdminReads>
