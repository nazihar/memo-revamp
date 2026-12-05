import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { claimTask, releaseTask, unwatchMemo, watchMemo } from '@/api/generated/sdk.gen'
import type { InboxItem } from '@/api/generated/types.gen'
import { ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import { useSession } from '@/features/auth/session'
import { newIdempotencyKey } from '@/lib/idempotency'
import { im } from './inbox-messages'
import { km } from './my-tasks-messages'

type RowAction = 'claim' | 'release' | 'watch' | 'unwatch'

/**
 * My tasks' ⋯ menu (design §4.3), only what the person may do (Rules: hide, don't disable):
 * - Claim, for a shared task no one has claimed (`POST /tasks/{id}/claim`);
 * - Release, for a task the person claimed;
 * - Watch, or Stop watching when they watch the memo already (`PUT` / `DELETE /memos/{id}/watch`); never for a memo they
 *   may not read.
 *
 * Each is said with a "Done." toast; then [onDone] refetches the lists it changed. A restricted task no one shares has
 * no item, so its row has no menu.
 */
export function useTaskRowMenu(onDone: () => Promise<unknown>): (item: InboxItem) => ReactNode[] {
  const intl = useIntl()
  const toast = useToast()
  const me = useSession().data?.user?.id
  // The task (or memo) an action is on its way for; its items wait meanwhile.
  const [busy, setBusy] = useState<string>()

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key)
    try {
      await action()
      toast.show(intl.formatMessage(km.done), 'success')
      await onDone()
    } catch {
      toast.show(intl.formatMessage(im.failed), 'error')
    } finally {
      setBusy(undefined)
    }
  }

  const perform = (item: InboxItem, action: RowAction) => {
    const task = { path: { taskId: item.taskId }, headers: { 'Idempotency-Key': newIdempotencyKey() } }
    const memo = { path: { id: item.memo.id } }
    switch (action) {
      case 'claim':
        return run(item.taskId, () => claimTask({ ...task, throwOnError: true }))
      case 'release':
        return run(item.taskId, () => releaseTask({ ...task, throwOnError: true }))
      case 'watch':
        return run(item.taskId, () => watchMemo({ ...memo, throwOnError: true }))
      case 'unwatch':
        return run(item.taskId, () => unwatchMemo({ ...memo, throwOnError: true }))
    }
  }

  return (item) => {
    const claimedByMe = item.claimedBy != null && item.claimedBy.id === me
    const actions: RowAction[] = [
      ...(item.shared && item.claimedBy == null ? (['claim'] as const) : []),
      ...(claimedByMe ? (['release'] as const) : []),
      ...(item.memo.restricted ? [] : [item.watching ? ('unwatch' as const) : ('watch' as const)]),
    ]
    const label = { claim: km.claim, release: km.release, watch: km.watch, unwatch: km.unwatch }
    return actions.map((action) => (
      <ResponsiveMenuItem key={action} disabled={busy === item.taskId} onSelect={() => void perform(item, action)}>
        {intl.formatMessage(label[action])}
      </ResponsiveMenuItem>
    ))
  }
}
