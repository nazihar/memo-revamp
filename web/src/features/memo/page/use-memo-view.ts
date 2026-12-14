import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import {
  getMemoHistoryQueryKey,
  getMemoOptions,
  getMemoQueryKey,
  listMemoApprovalsQueryKey,
  listMemoForumSubmissionsQueryKey,
  listMemoNotesQueryKey,
  listMyMemosInfiniteQueryKey,
  listMyTasksInfiniteQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { PROBLEM, type Problem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { useSession } from '@/features/auth/session'
import { mm } from '../memo-messages'
import { pageModel, type PageModel } from './memo-page-state'

/**
 * The memo's query and its page model (design §3, §8.1): what the memo page and E04's reading pane both read. The
 * model is undefined until the memo has loaded.
 */
export function useMemoView(memoId: string) {
  const memo = useQuery(getMemoOptions({ path: { id: memoId } }))
  const session = useSession()
  const model: PageModel | undefined = memo.data ? pageModel(memo.data, session.data?.user?.id) : undefined
  return { memo, model, me: session.data?.user?.id }
}

/**
 * After a change: the memo the server answered with replaces the cached one, and what it touched is read again (the
 * history, notes, approvals, committee papers, My tasks and Sent).
 */
export function useReplaceMemo(memoId: string) {
  const queryClient = useQueryClient()
  return async (next: MemoView) => {
    queryClient.setQueryData(getMemoQueryKey({ path: { id: memoId } }), next)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getMemoHistoryQueryKey({ path: { id: memoId } }) }),
      queryClient.invalidateQueries({ queryKey: listMemoNotesQueryKey({ path: { id: memoId } }) }),
      queryClient.invalidateQueries({ queryKey: listMemoApprovalsQueryKey({ path: { id: memoId } }) }),
      queryClient.invalidateQueries({ queryKey: listMemoForumSubmissionsQueryKey({ path: { memoId } }) }),
      queryClient.invalidateQueries({ queryKey: listMyTasksInfiniteQueryKey({ query: { limit: 25 } }) }),
      queryClient.invalidateQueries({ queryKey: listMyMemosInfiniteQueryKey({ query: { box: 'sent', limit: 25 } }) }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'queryMyMemos' }] }),
    ])
  }
}

/**
 * A refused change in words, as a toast, as the page has done since Phase 1. T8 moves the decisions' refusals into
 * their dialog (design §7); the page's other parts keep this until their tasks rebuild them.
 */
export function useMemoProblem(refetch: () => Promise<unknown>) {
  const intl = useIntl()
  const toast = useToast()
  return async (problem: Problem | undefined) => {
    if (problem?.reason === 'DOCUMENT_BEING_EDITED') {
      toast.show(intl.formatMessage(mm.beingEdited), 'error')
    } else if (problem?.type === PROBLEM.conflict || problem?.status === 412) {
      toast.show(intl.formatMessage(mm.conflict), 'error')
      await refetch()
    } else if (problem?.errors?.some((e) => e.field === 'document')) {
      toast.show(intl.formatMessage(mm.documentRequired), 'error')
    } else if (problem?.errors?.some((e) => e.code === 'doa-missing')) {
      toast.show(
        problem.errors.find((e) => e.code === 'doa-missing')?.message ?? intl.formatMessage(mm.failed),
        'error',
      )
    } else if (problem?.errors?.some((e) => e.field.startsWith('route'))) {
      toast.show(intl.formatMessage(mm.routeRequired), 'error')
    } else {
      toast.show(problem?.detail ?? intl.formatMessage(mm.failed), 'error')
    }
  }
}
