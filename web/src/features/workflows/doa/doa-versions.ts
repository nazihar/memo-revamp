// The delegation of authority's versions (redesign E07 T8, design §4.6): which one is in force, and the server's field
// names in words for the shell's "Fix these before saving:".
import type { IntlShape } from 'react-intl'
import type { DoaVersionResponse } from '@/api/generated/types.gen'
import { orgToday } from '@/lib/org-today'
import { dm, dmv } from '../doa-messages'

/**
 * The published version in force on [today]: of those whose date has come, the one with the latest date. A published
 * version with a later date waits for it; the one before it stays in force until then.
 */
export function inForceOf(
  versions: readonly Pick<DoaVersionResponse, 'number' | 'state' | 'effectiveFrom'>[],
  today: string = orgToday(),
): number | undefined {
  return versions
    .filter((v) => v.state === 'PUBLISHED' && (v.effectiveFrom ?? '') <= today)
    .sort((a, b) => (b.effectiveFrom ?? '').localeCompare(a.effectiveFrom ?? '') || b.number - a.number)[0]?.number
}

/** "effectiveFrom" → "Takes effect on"; "rules/2/groups/0/of" → "Rule 3, group 1"; "rules" → "Rules". */
export function doaFieldLabel(intl: IntlShape, field: string): string | undefined {
  if (field === 'effectiveFrom') return intl.formatMessage(dm.effectiveFrom)
  if (field === 'rules') return intl.formatMessage(dm.rules)
  // "rules/2/groups/0/of" or "rules[2].groups[0]": the names between the separators.
  const parts = field.split(/[/.[\]]/).filter(Boolean)
  const digits = (part: string | undefined) => part !== undefined && /^\d+$/.test(part)
  if (parts[0] !== 'rules' || !digits(parts[1])) return undefined
  const rule = Number(parts[1]) + 1
  return parts[2] === 'groups' && digits(parts[3])
    ? intl.formatMessage(dmv.fieldInGroup, { rule, group: Number(parts[3]) + 1 })
    : intl.formatMessage(dmv.fieldInRule, { rule })
}
