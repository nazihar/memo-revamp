import type { IntlShape } from 'react-intl'
import type { MemoView, TaskRef } from '@/api/generated/types.gen'
import { mm } from '../memo-messages'
import { cm, cmv } from './aside-messages'

const BLOCKED = {
  NO_CLEARANCE: cm.blockedNoClearance,
  INACTIVE: cm.blockedInactive,
  UNRESOLVED: cm.blockedUnresolved,
} as const

/**
 * Why a blocked task waits, who works on a shared one, and a question waiting for its answer (as before E05); without
 * the last when [withWaiting] is false (the banner says it in its title).
 */
export function taskLineWords(
  intl: IntlShape,
  task: TaskRef,
  allowed: MemoView['allowedActions'],
  withWaiting = true,
): string[] {
  const lines: string[] = []
  if (task.blocked) lines.push(intl.formatMessage(BLOCKED[task.blocked]))
  if (task.shared) {
    lines.push(
      allowed.includes('RELEASE')
        ? intl.formatMessage(cm.claimedShort)
        : task.claimedBy
          ? intl.formatMessage(cmv.claimedBy, { name: task.claimedBy.name })
          : intl.formatMessage(cm.sharedShort),
    )
  }
  if (task.waiting && withWaiting) lines.push(intl.formatMessage(mm.waitingForAnswer))
  return lines
}
