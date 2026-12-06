import type { IntlShape } from 'react-intl'
import type { InboxMemo } from '@/api/generated/types.gen'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles } from '@/features/memo/memo-messages'

// The probe lives on its own, so the shell can ask it without this file's memo messages (NFR P5).
export { useTeamAccess } from './team-access'

/** "M-2026-00042 · Office lease extension", or "Restricted memo" when the viewer may not read it. */
export function memoName(intl: IntlShape, memo: InboxMemo): string {
  if (memo.restricted) return intl.formatMessage(memoTitles.restricted)
  return `${referenceOf(intl, memo.reference)} · ${memo.subject ?? ''}`
}
