import { useQuery } from '@tanstack/react-query'
import { getForumTypeVersionImpactOptions } from '@/api/generated/@tanstack/react-query.gen'

/** Whether a version in [state] has an impact to read: a draft or a version in review (redesign E11 T3). */
export const hasImpact = (state: string) => state === 'DRAFT' || state === 'IN_REVIEW'

/**
 * The impact of version [number] of a type (`getForumTypeVersionImpact`, redesign E11 T8): read for a draft or a
 * version in review only. A version that moved on meanwhile answers 409 `WRONG_STATE`; the page reads the versions
 * again and the impact goes with it.
 */
export function useTypeImpact(typeId: string, number: number, state: string) {
  return useQuery({
    ...getForumTypeVersionImpactOptions({ path: { typeId, number: String(number) } }),
    enabled: hasImpact(state),
  })
}
