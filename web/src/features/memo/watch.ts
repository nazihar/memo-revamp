import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import { getMemoWatchOptions, getMemoWatchQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { unwatchMemo, watchMemo } from '@/api/generated/sdk.gen'
import type { WatchStatus } from '@/api/generated/types.gen'
import { useToast } from '@/components/ui/toast-context'
import { pm } from './page/page-messages'

/** Why updates come (the toggle's hint). In the core catalogue, as before. */
const m = defineMessages({
  MANUAL: { id: 'follow.reason.manual', defaultMessage: 'you follow this' },
  INITIATED: { id: 'follow.reason.initiated', defaultMessage: 'you started it' },
  ACTED: { id: 'follow.reason.acted', defaultMessage: 'you acted on it' },
  MENTIONED: { id: 'follow.reason.mentioned', defaultMessage: 'you were mentioned' },
  failed: { id: 'follow.failed', defaultMessage: 'That did not work. Try again.' },
})

/** Whether the reader watches the memo, and the way to change it; `status` is undefined while it cannot be read. */
export function useWatch(memoId: string) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const key = getMemoWatchQueryKey({ path: { id: memoId } })
  const status = useQuery(getMemoWatchOptions({ path: { id: memoId } }))
  const [busy, setBusy] = useState(false)

  const toggle = async () => {
    const watch = !status.data?.watching
    setBusy(true)
    try {
      const options = { path: { id: memoId }, throwOnError: true as const }
      if (watch) {
        const next = await watchMemo(options)
        queryClient.setQueryData<WatchStatus>(key, next.data)
      } else {
        await unwatchMemo(options)
        queryClient.setQueryData<WatchStatus>(key, { watching: false })
      }
      await queryClient.invalidateQueries({ queryKey: [{ _id: 'listWatching' }] })
    } catch {
      toast.show(intl.formatMessage(m.failed), 'error')
    } finally {
      setBusy(false)
    }
  }
  return { status: status.isSuccess ? status.data : undefined, busy, toggle }
}

/** "You get its updates: you acted on it." for a memo watched for a reason; null otherwise. */
export function watchReason(intl: IntlShape, status: WatchStatus | undefined): string | null {
  if (!status?.watching || !status.reason) return null
  return intl.formatMessage(pm.watchingBecause, { reason: intl.formatMessage(m[status.reason]) })
}
