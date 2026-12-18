import type { IntlShape, MessageDescriptor } from 'react-intl'
import type { LegacyCorrectionRequest, LegacyMemoView, LegacyPersonView, MemoView } from '@/api/generated/types.gen'
import { lm, lmv } from '../legacy-messages'

/*
 * An imported memo's values as its page shows them (Phase 3 E06 T9, redesign E05 T19): legacy days, the value a
 * corrected detail has now, people as given or linked, and the corrections' refusals in words.
 */

export type LegacyField = LegacyCorrectionRequest['field']

/** The details "Correct a legacy detail" offers; the classification is raised through its own dialog. */
export const CORRECTABLE: Exclude<LegacyField, 'CLASSIFICATION'>[] = [
  'SUBJECT',
  'RAISED_ON',
  'DECIDED_ON',
  'CLOSED_ON',
  'INITIATOR_NAME',
  'LEGACY_UNIT',
  'LEGACY_TYPE',
]

export const DATES = new Set<LegacyField>(['RAISED_ON', 'DECIDED_ON', 'CLOSED_ON'])

export const fieldLabels: Record<LegacyField, MessageDescriptor> = {
  SUBJECT: lm.fieldSUBJECT,
  RAISED_ON: lm.fieldRAISED_ON,
  DECIDED_ON: lm.fieldDECIDED_ON,
  CLOSED_ON: lm.fieldCLOSED_ON,
  INITIATOR_NAME: lm.fieldINITIATOR_NAME,
  LEGACY_UNIT: lm.fieldLEGACY_UNIT,
  LEGACY_TYPE: lm.fieldLEGACY_TYPE,
  CLASSIFICATION: lm.fieldCLASSIFICATION,
}

const errors: Record<string, MessageDescriptor> = {
  DATE_INVALID: lm.errDATE_INVALID,
  DATE_FUTURE: lm.errDATE_FUTURE,
  DATE_ORDER: lm.errDATE_ORDER,
  VALUE_REQUIRED: lm.errVALUE_REQUIRED,
  UNCHANGED: lm.errUNCHANGED,
  REQUIRED: lm.errREQUIRED,
  TOO_LONG: lm.errTOO_LONG,
  USE_RECLASSIFY: lm.errUSE_RECLASSIFY,
  CLASSIFICATION_NOT_HIGHER: lm.errCLASSIFICATION_NOT_HIGHER,
  'above-clearance': lm.errAboveClearance,
  NOT_IMPORTED: lm.errNOT_IMPORTED,
}

/** A legacy date (`yyyy-mm-dd`, a calendar day in the batch's time zone) for people; never shifted by a time zone. */
export function day(intl: IntlShape, value: string | null | undefined): string {
  return value ? intl.formatDate(`${value}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }) : ''
}

/** The value a field has now: the latest correction of it, else as given (design E06 §11, as built T4). */
export function currentValue(view: MemoView, legacy: LegacyMemoView, field: LegacyField): string {
  if (field === 'SUBJECT') return view.subject
  const corrected = [...legacy.corrections].reverse().find((c) => c.field === field)
  if (corrected) return corrected.after ?? ''
  switch (field) {
    case 'RAISED_ON':
      return legacy.raisedOn
    case 'DECIDED_ON':
      return legacy.decidedOn ?? ''
    case 'CLOSED_ON':
      return legacy.closedOn ?? ''
    case 'INITIATOR_NAME':
      return legacy.initiator.name
    case 'LEGACY_UNIT':
      return legacy.unit
    case 'LEGACY_TYPE':
      return legacy.type
    default:
      return ''
  }
}

/** Whether a correction was ever added to [field]: the details mark it "Corrected". */
export function isCorrected(legacy: LegacyMemoView, field: LegacyField): boolean {
  return legacy.corrections.some((c) => c.field === field)
}

/**
 * A legacy person as the earlier system named them, with the user they are linked to only when that user's name differs
 * (2026-12-15: "Demo User (linked: Demo User)" said the name twice).
 */
export function linkedName(intl: IntlShape, person: LegacyPersonView): string {
  const user = person.user?.name
  return user && !sameName(person.name, user)
    ? intl.formatMessage(lmv.linkedPerson, { name: person.name, user })
    : person.name
}

/** [linkedName], and "as given; not linked to a user" for someone linked to no user. */
export function personText(intl: IntlShape, person: LegacyPersonView): string {
  return person.user ? linkedName(intl, person) : intl.formatMessage(lmv.unlinkedPerson, { name: person.name })
}

function sameName(a: string, b: string): boolean {
  return a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'accent' }) === 0
}

export function errorText(intl: IntlShape, code: string | undefined): string {
  const message = code ? errors[code] : undefined
  return message ? intl.formatMessage(message) : intl.formatMessage(lm.errOther)
}

/** Sizes as the attachments show them. */
export function size(intl: IntlShape, bytes: number | null | undefined): string {
  if (bytes == null) return ''
  return bytes >= 1024 * 1024
    ? intl.formatNumber(bytes / (1024 * 1024), { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 })
    : intl.formatNumber(Math.max(1, Math.round(bytes / 1024)), { style: 'unit', unit: 'kilobyte' })
}

/** A content hash shortened as the board shows it: its first and last four characters. */
export function shortHash(sha256: string): string {
  return sha256.length > 12 ? `${sha256.slice(0, 4)}…${sha256.slice(-4)}` : sha256
}
