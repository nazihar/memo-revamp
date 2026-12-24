// What a memo-type version changes (redesign E07 T5, design §3.5 and §4.3): the settings, the fields, the template and
// the numbering that differ from the version it is compared with. Pure, so the page can count them for the Changes tab
// and the tab can show them; `ChangesTab` puts them into words.
import type { MemoField, Numbering, TemplateFileView } from '@/api/generated/types.gen'
import type { ChangeKind } from '@/components/admin/ChangesTable'
import { same, type TypeSettings } from './settings'

/** The settings in the order the Settings tab shows them (Basics, Approval, Who may raise it, Records). */
export const SETTING_KEYS = [
  'name',
  'code',
  'defaultClassificationId',
  'definitionKey',
  'routePolicy',
  'allowedApprovers',
  'doaCheck',
  'stepUpOnApprove',
  'stepDueDays',
  'signatureRequired',
  'raiseScope',
  'retention',
  'autoCloseDays',
  'attachmentRules',
] as const satisfies readonly (keyof TypeSettings)[]

/** The numbering's parts in the order the Numbering tab shows them. */
export const NUMBERING_KEYS = [
  'parts',
  'series',
  'reset',
  'fyStartMonth',
  'countPer',
  'moment',
] as const satisfies readonly (keyof Numbering)[]

export type SettingKey = (typeof SETTING_KEYS)[number]
export type NumberingKey = (typeof NUMBERING_KEYS)[number]

export type TypeChange =
  | { id: string; on: 'setting'; kind: 'changed'; key: SettingKey }
  | { id: string; on: 'field'; kind: ChangeKind; before?: MemoField; after?: MemoField }
  | { id: string; on: 'template'; kind: ChangeKind; before: TemplateFileView | null; after: TemplateFileView | null }
  | { id: string; on: 'numbering'; kind: 'changed'; key: NumberingKey }

/** The same template file for a reader: its name, size and the tags it uses (a new draft copies the file). */
function sameTemplate(a: TemplateFileView | null, b: TemplateFileView | null): boolean {
  if (a === null || b === null) return a === b
  return a.name === b.name && a.sizeBytes === b.sizeBytes && same(a.tags, b.tags)
}

/**
 * The changes from [before] to [after], in the order of the tabs: settings, fields (by key, so a renamed field is one
 * change and a reordering alone is none), the template (when both are known), then the numbering.
 */
export function typeChanges(
  before: TypeSettings,
  after: TypeSettings,
  templates?: { before: TemplateFileView | null; after: TemplateFileView | null },
): TypeChange[] {
  const changes: TypeChange[] = SETTING_KEYS.filter((key) => !same(before[key], after[key])).map((key) => ({
    id: `setting:${key}`,
    on: 'setting',
    kind: 'changed',
    key,
  }))
  const old = new Map(before.fields.map((f) => [f.key, f]))
  const now = new Set(after.fields.map((f) => f.key))
  for (const field of after.fields) {
    const was = old.get(field.key)
    if (!was) changes.push({ id: `field:${field.key}`, on: 'field', kind: 'added', after: field })
    else if (!same(was, field))
      changes.push({ id: `field:${field.key}`, on: 'field', kind: 'changed', before: was, after: field })
  }
  for (const field of before.fields) {
    if (!now.has(field.key)) changes.push({ id: `field:${field.key}`, on: 'field', kind: 'removed', before: field })
  }
  if (templates && !sameTemplate(templates.before, templates.after)) {
    const kind: ChangeKind = templates.before === null ? 'added' : templates.after === null ? 'removed' : 'changed'
    changes.push({ id: 'template', on: 'template', kind, ...templates })
  }
  for (const key of NUMBERING_KEYS) {
    if (!same(before.numbering[key], after.numbering[key])) {
      changes.push({ id: `numbering:${key}`, on: 'numbering', kind: 'changed', key })
    }
  }
  return changes
}

/**
 * The version a version is compared with (design §3.5): a draft or a version in review against the published one; a
 * published or retired version, or a type with nothing published, against the version before it. Nothing for the first.
 */
export function againstVersion(
  versions: readonly { number: number; state: string }[],
  shown: number,
): number | undefined {
  const published = versions.find((v) => v.state === 'PUBLISHED')
  if (published && published.number < shown) return published.number
  const earlier = versions.filter((v) => v.number < shown).map((v) => v.number)
  return earlier.length > 0 ? Math.max(...earlier) : undefined
}

/** The fields this version adds to the one it is compared with ("Added in this version"). */
export function addedFields(before: TypeSettings | undefined, after: TypeSettings): ReadonlySet<string> {
  if (!before) return new Set()
  const old = new Set(before.fields.map((f) => f.key))
  return new Set(after.fields.filter((f) => !old.has(f.key)).map((f) => f.key))
}
