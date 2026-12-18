import { createContext, useContext } from 'react'
import type { DecisionResponse } from '@/api/generated/types.gen'

/** The meeting's decisions as the reader may see them, by item and in order, with the meeting's clock. */
export interface Known {
  byItem: Map<string, DecisionResponse>
  all: DecisionResponse[]
  timeZone: string
}

export const DecisionsContext = createContext<Known | null>(null)

/** The meeting's decisions the reader may see ("From this meeting"); undefined before they are read. */
export function useMeetingDecisions(): DecisionResponse[] | undefined {
  return useContext(DecisionsContext)?.all
}
