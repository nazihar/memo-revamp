import { useQueryClient } from '@tanstack/react-query'
import { useContext, useState } from 'react'
import { useIntl } from 'react-intl'
import { getMemoQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { restoreMemo } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ToastContext } from '@/components/ui/toast-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { memoProblemText } from './use-memo-view'
import { rsm } from './restore-messages'

/**
 * Restores a discarded draft (owner's update 29), from its page, the discarded drafts and "Undo" after discarding: the
 * memo is a draft again as it was, and the lists are read again. Undefined when it was refused, which a toast says.
 */
export function useRestoreMemo() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useContext(ToastContext)
  const [busy, setBusy] = useState(false)
  const restore = async (memoId: string): Promise<MemoView | undefined> => {
    setBusy(true)
    const { data, error } = await restoreMemo({
      path: { id: memoId },
      headers: { 'Idempotency-Key': newIdempotencyKey() },
    })
    setBusy(false)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [{ _id: 'queryMyMemos' }] }),
      ...(data ? [] : [queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memoId } }) })]),
    ])
    if (!data) {
      toast?.show(memoProblemText(intl, isProblem(error) ? error : undefined), 'error')
      return undefined
    }
    queryClient.setQueryData(getMemoQueryKey({ path: { id: memoId } }), data)
    toast?.show(intl.formatMessage(rsm.restored), 'success')
    return data
  }
  return { restore, busy }
}
