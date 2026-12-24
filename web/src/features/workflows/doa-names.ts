import { useQuery } from '@tanstack/react-query'
import { listMemoTypesOptions, listOrgUnitsOptions, listRolesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { DoaMember } from '@/api/generated/types.gen'
import { useConditionNames } from './builder/condition-words'

/** Names for what rules refer to by id: memo types, units, roles and positions. */
export function useDoaNames(positions: Record<string, string>) {
  const types = useQuery(listMemoTypesOptions())
  const units = useQuery(listOrgUnitsOptions())
  const roles = useQuery(listRolesOptions())
  const conditions = useConditionNames()
  return {
    types: types.data ?? [],
    units: units.data ?? [],
    roles: roles.data ?? [],
    /** The names a condition compares with: memo types by id, classification levels by rank. */
    conditions: conditions.labels,
    levels: conditions.levels,
    member: (m: DoaMember): string => {
      if (m.kind === 'position') return (m.positionId && positions[m.positionId]) ?? m.positionId ?? ''
      return (roles.data ?? []).find((r) => r.id === m.roleId)?.name ?? m.roleId ?? ''
    },
  }
}

export type DoaNames = ReturnType<typeof useDoaNames>
