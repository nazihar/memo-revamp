import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listMyForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionSummary } from '@/api/generated/types.gen'
import type { FilterChoice } from '@/components/page/ListFilters'
import { am } from './messages'
import type { ActionRagFilter } from './my-actions'

/** The Status filter's words: the word each action shows today. */
export const RAG_LABEL = {
  OVERDUE: am.ragOVERDUE,
  DUE_SOON: am.ragDUE_SOON,
  AT_RISK: am.ragAT_RISK,
  ON_TRACK: am.ragON_TRACK,
  TO_VERIFY: am.ragTO_VERIFY,
} as const satisfies Record<ActionRagFilter, unknown>

/**
 * The committees the Committee filter offers: the person's own (`GET /me/forums`, which the shell has asked already)
 * and those of every action listed while the tab is open, so a committee the person sits on none of, but holds an
 * action of, is there too. By name.
 */
export function useCommittees(rows: readonly ActionSummary[]): FilterChoice[] {
  const intl = useIntl()
  const forums = useQuery({ ...listMyForumsOptions(), staleTime: 5 * 60_000 }).data
  const [seen, setSeen] = useState<ReadonlyMap<string, string>>(() => new Map())
  // An action without a committee offers none.
  const fresh = rows.flatMap((r) =>
    r.forumId && r.committee && seen.get(r.forumId) !== r.committee ? [[r.forumId, r.committee] as const] : [],
  )
  if (fresh.length > 0) {
    const next = new Map(seen)
    for (const [id, name] of fresh) next.set(id, name)
    setSeen(next)
  }
  const names = new Map<string, string>()
  for (const f of forums ?? []) names.set(f.forumId, f.name)
  for (const [id, name] of seen) names.set(id, name)
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, intl.locale))
}
