import type { IntlShape } from 'react-intl'

/** "valid_from", "validFrom" or "IN_REVIEW" as people read it: "Valid from", "In review". */
export function humanised(code: string): string {
  const words = code
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replaceAll(/[_.\s]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const CODE = /^[A-Z][A-Z\d_]*$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/** The names of the people an entry names by id (`AuditPage.people`), and how yes and no are said. */
export interface AuditWords {
  people: Readonly<Record<string, string>>
  yes: string
  no: string
}

/**
 * A recorded value in words (feature updates, item 20): a person's name for their id, "In review" for `IN_REVIEW`, a
 * date for an ISO one, Yes or No. Anything else is said as recorded.
 */
export function valueWords(intl: IntlShape, value: unknown, words: AuditWords): string | undefined {
  if (typeof value === 'boolean') return value ? words.yes : words.no
  if (Array.isArray(value) && value.length > 0) {
    const each = value.map((v) => valueWords(intl, v, words) ?? (typeof v === 'string' ? v : undefined))
    return each.every((v) => v !== undefined) ? intl.formatList(each, { type: 'unit', style: 'short' }) : undefined
  }
  if (typeof value !== 'string') return undefined
  if (Object.hasOwn(words.people, value)) return words.people[value]
  if (CODE.test(value) && value.length > 3) return humanised(value)
  if (DAY.test(value)) return intl.formatDate(`${value}T00:00:00`, { dateStyle: 'medium' })
  if (TIME.test(value)) return intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
  return undefined
}

/** A field's name in words: "Valid from" for `validFrom`, "User" for `userId`. */
export function fieldWords(key: string): string {
  return humanised(key.replace(/(?:_id|Id)(s?)$/, '$1')) || humanised(key)
}
