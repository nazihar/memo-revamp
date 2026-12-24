// The fields an audit entry changed (redesign E07 T11, design §4.9), for the Audit page's Change column and Details.

/** An empty side of a change. */
const NONE = '—'

/** One field of a change: its name and its value before and after, in words. */
export interface AuditChange {
  field: string
  before: string
  after: string
}

function valueText(value: unknown): string {
  if (value === undefined || value === null || value === '') return NONE
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value) && value.every((v) => typeof v === 'string' || typeof v === 'number')) {
    return value.join(', ')
  }
  return JSON.stringify(value)
}

/**
 * The fields an entry changed (design §4.9): each key of [before] or [after] whose value differs, in the order the
 * entry has them; an empty value and a missing one are the same. An entry that only creates (or only removes)
 * something lists every field it carries. [say] puts a value in words (`valueWords`); without it, or where it has none,
 * the value is as recorded.
 */
export function auditChanges(
  before?: Record<string, unknown> | null,
  after?: Record<string, unknown> | null,
  say: (value: unknown) => string | undefined = () => undefined,
): AuditChange[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
  const text = (value: unknown) => say(value) ?? valueText(value)
  return keys
    .filter((key) => JSON.stringify(before?.[key] ?? null) !== JSON.stringify(after?.[key] ?? null))
    .map((key) => ({ field: key, before: text(before?.[key]), after: text(after?.[key]) }))
}
