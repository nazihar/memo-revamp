// The memo type's own checks of a draft (owner feedback 2026-12-19: one wording, timing and look for every form), run
// by the versioned editor on Save and on every change after it. Each problem is keyed by the field path the server uses
// (`MemoTypes`, `MemoTypePolicies`, `NumberFormats`), so it shows under the same field as the server's would, in the
// kit's words: "Required.", "Between 1 and 100.", "At most 200 characters.". The server keeps the last word. The fields
// of the Form tab are checked in their own dialog.
import type { IntlShape } from 'react-intl'
import type { VersionProblems } from '@/components/admin/version-problems'
import { all, atMost, between, formatFormError, required, type FormError } from '@/components/ui/form'
import { tm } from './messages'
import type { TypeSettings } from './settings'

type Check = (field: { value: unknown }) => FormError | undefined

/** Each limit as the server has it. */
const MAX_NAME = 200
const MAX_RETENTION_YEARS = 100
const MAX_AUTO_CLOSE_DAYS = 3650
const MAX_STEP_DUE_DAYS = 60
const MAX_ATTACHMENTS = 50
const MAX_NOTE = 300
const MAX_SERIES = 50
const MAX_PART_TEXT = 20
const MAX_SEQUENCE_DIGITS = 9
const CODE = /^[A-Z0-9][A-Z0-9-]{0,9}$/
const SERIES = /^[a-z][a-z0-9-]*$/
const PART_TEXT = /^[A-Za-z0-9 /._()-]*$/

/**
 * A whole number from [min] to [max]: "Between 1 and 100." for anything else, also a number typed with decimals or one
 * that is not a number at all (`NaN`, kept from what was typed). An empty value passes.
 */
function whole(min: number, max: number): Check {
  const inRange = between(min, max)
  return ({ value }) =>
    typeof value === 'number' && !Number.isInteger(value) ? inRange({ value: Number.NaN }) : inRange({ value })
}

/** A text that must match [pattern], said with [message]. An empty value passes. */
function matches(pattern: RegExp, message: FormError): Check {
  return ({ value }) => (typeof value === 'string' && value !== '' && !pattern.test(value) ? message : undefined)
}

/** The draft's problems by field path; empty when there are none. */
export function typeProblems(intl: IntlShape, s: TypeSettings): VersionProblems {
  const found: Record<string, string> = {}
  const check = (field: string, value: unknown, rule: Check) => {
    const problem = formatFormError(intl, rule({ value }))
    if (problem && !(field in found)) found[field] = problem
  }

  // Settings.
  check('name', s.name, all(required, atMost(MAX_NAME)))
  check('code', s.code, all(required, matches(CODE, tm.codeFormat)))
  if (s.retention) check('retention/years', s.retention.years, all(required, whole(1, MAX_RETENTION_YEARS)))
  check('autoCloseDays', s.autoCloseDays, whole(1, MAX_AUTO_CLOSE_DAYS))
  check('stepDueDays', s.stepDueDays, whole(1, MAX_STEP_DUE_DAYS))
  if (s.attachmentRules.required) {
    check('attachmentRules/min', s.attachmentRules.min, all(required, whole(1, MAX_ATTACHMENTS)))
    check('attachmentRules/note', s.attachmentRules.note ?? '', atMost(MAX_NOTE))
  }

  // Numbering.
  check('numbering/series', s.numbering.series, all(required, atMost(MAX_SERIES), matches(SERIES, tm.seriesFormat)))
  s.numbering.parts.forEach((part, i) => {
    const at = `numbering/parts/${String(i)}`
    if (part.kind === 'TEXT') {
      check(`${at}/text`, part.text ?? '', all(required, atMost(MAX_PART_TEXT), matches(PART_TEXT, tm.partTextFormat)))
    }
    if (part.kind === 'SEQUENCE') check(`${at}/digits`, part.digits, all(required, whole(1, MAX_SEQUENCE_DIGITS)))
  })
  return found
}
