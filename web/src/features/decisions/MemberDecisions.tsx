import { useQuery } from '@tanstack/react-query'
import { useContext, type ReactNode } from 'react'
import { getMeetingDecisionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemberAgendaResponse } from '@/api/generated/types.gen'
import { DecisionsContext, type Known } from './decisions-context'
import { DecisionText } from './DecisionText'
import { WITH_DECISIONS } from './shared'

/**
 * The meeting's decisions as the reader may see them (flow AB, design §1.9), for the agenda on the meeting page: read once
 * the meeting has started. The server leaves out what the reader may not see (a hidden item's decision; the vote and
 * names for a reader recused from the item).
 */
export function DecisionsProvider({
  agenda,
  children,
}: {
  agenda: MemberAgendaResponse | undefined
  children: ReactNode
}) {
  const enabled = agenda != null && !agenda.preview && WITH_DECISIONS.includes(agenda.status)
  const decisions = useQuery({
    ...getMeetingDecisionsOptions({ path: { meetingId: agenda?.meetingId ?? '' } }),
    enabled,
    retry: false,
  })
  const value: Known | null =
    enabled && decisions.data
      ? {
          byItem: new Map(decisions.data.decisions.map((d) => [d.itemId, d])),
          all: decisions.data.decisions,
          timeZone: agenda.timeZone,
        }
      : null
  return <DecisionsContext.Provider value={value}>{children}</DecisionsContext.Provider>
}

/** The item's decision under its line on the agenda (flow AB1); nothing before the meeting or without one. */
export function ItemDecisionLine({ itemId }: { itemId: string }) {
  const known = useContext(DecisionsContext)
  const decision = known?.byItem.get(itemId)
  if (!known || !decision) return null
  return (
    <div className="rounded-lg border border-status-ok-border bg-status-ok-bg px-3.5 py-3">
      <DecisionText decision={decision} timeZone={known.timeZone} small />
    </div>
  )
}
