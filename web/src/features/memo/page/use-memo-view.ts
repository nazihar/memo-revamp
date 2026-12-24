import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl, type IntlShape } from 'react-intl'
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

/** A refused change in words: the sentence the page's toast and a dialog's "Not done" alert both say. */
export function memoProblemText(intl: IntlShape, problem: Problem | undefined): string {
  if (problem?.reason === 'DOCUMENT_BEING_EDITED') return intl.formatMessage(mm.beingEdited)
  if (problem?.type === PROBLEM.conflict || problem?.status === 412) return intl.formatMessage(mm.conflict)
  if (problem?.errors?.some((e) => e.field === 'document')) return intl.formatMessage(mm.documentRequired)
  const doa = problem?.errors?.find((e) => e.code === 'doa-missing')
  if (doa) return doa.message
  const route = problem?.errors?.find((e) => e.field.startsWith('route'))
  if (route) return route.code === 'empty' ? intl.formatMessage(mm.routeRequired) : route.message
  return problem?.detail ?? intl.formatMessage(mm.failed)
}

/**
 * A memo dialog's refusal for its "Not done" alert (owner feedback 2026-12-19: a form's refusal is never a toast): the
 * page's sentence for it; a conflict also reads the memo again, as the page does.
 */
export function useMemoRefusal(memoId: string) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  return (problem: Problem | undefined): string => {
    if (problem?.type === PROBLEM.conflict || problem?.status === 412) {
      void queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memoId } }) })
    }
    return memoProblemText(intl, problem)
  }
}

/**
 * A refused change in words, as a toast, as the page has done since Phase 1: for one-click actions (Remove, Revoke)
 * that are not forms. A dialog's refusal goes to its "Not done" alert ([useMemoRefusal]).
 */
export function useMemoProblem(refetch: () => Promise<unknown>) {
  const intl = useIntl()
  const toast = useToast()
  return async (problem: Problem | undefined) => {
    toast.show(memoProblemText(intl, problem), 'error')
    if (problem?.type === PROBLEM.conflict || problem?.status === 412) await refetch()
  }
}
