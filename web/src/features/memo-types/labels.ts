// Words for a memo type's values, shared by the tabs and the changes table (redesign E07 T5).
import type { IntlShape, MessageDescriptor } from 'react-intl'
import type { NumberingKey, SettingKey } from './changes'
import { tm } from './messages'

export const policyLabels = { INITIATOR_DEFINED: tm.policyInitiator, BOTH: tm.policyBoth, FIXED: tm.policyFixed }

export const PART_LABELS = {
  TEXT: tm.partText,
  TYPE_CODE: tm.partTYPE_CODE,
  UNIT_CODE: tm.partUNIT_CODE,
  YEAR: tm.partYEAR,
  FINANCIAL_YEAR: tm.partFINANCIAL_YEAR,
  SEQUENCE: tm.partSEQUENCE,
}

export const resetLabels = { NEVER: tm.resetNever, YEARLY: tm.resetYearly, FINANCIAL_YEAR: tm.resetFinancial }
export const countLabels = { SERIES: tm.countSeries, UNIT: tm.countUnit }
export const momentLabels = { ON_SUBMIT: tm.onSubmit, ON_APPROVAL: tm.onApproval }

/** Each setting by the label of its field. */
export const settingLabels: Record<SettingKey, MessageDescriptor> = {
  name: tm.name,
  code: tm.code,
  defaultClassificationId: tm.classification,
  definitionKey: tm.workflow,
  routePolicy: tm.policy,
  allowedApprovers: tm.policy,
  doaCheck: tm.doaCheck,
  stepUpOnApprove: tm.stepUp,
  raiseScope: tm.scope,
  retention: tm.retention,
  autoCloseDays: tm.autoClose,
  stepDueDays: tm.stepDue,
  signatureRequired: tm.signatures,
  attachmentRules: tm.attachments,
}

/** Each part of the numbering by the label of its field. */
export const numberingLabels: Record<NumberingKey, MessageDescriptor> = {
  parts: tm.parts,
  series: tm.series,
  reset: tm.reset,
  fyStartMonth: tm.fyStart,
  countPer: tm.countPer,
  moment: tm.moment,
}

/** The month a financial year starts in, in the reader's language ("July"). */
export function monthName(intl: IntlShape, month: number): string {
  return intl.formatDate(new Date(Date.UTC(2026, month - 1, 1)), { month: 'long', timeZone: 'UTC' })
}
