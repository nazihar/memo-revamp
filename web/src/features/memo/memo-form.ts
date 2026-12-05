import { useQuery } from '@tanstack/react-query'
import type { IntlShape } from 'react-intl'
import { listClassificationLevelsOptions, listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ClassificationLevel, MemoRequest, MemoTypeOption, MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import type { AppForm, Refusal } from '@/components/ui/form'
import type { SelectOption } from '@/components/ui/select'
import { useMyAccess } from '@/features/access/access'
import { cm } from './create/create-messages'
import { metadataBody, metadataStateOf } from './memo-fields'
import { mm } from './memo-messages'
import type { MetadataValue } from './MetadataFields'

/*
 * The values, request and refusals of the new memo page and Edit details (redesign E05 T10, design §10.2–§10.3); their
 * fields are `MemoFields`. The server's field errors come back by these names: `subject`, `typeId`,
 * `classificationId` and `metadata.<key>`.
 */

/** What the new memo page and Edit details hold. */
export interface MemoFormValues {
  typeId: string
  subject: string
  /** Empty: the type's default. */
  classificationId: string
  /** The type's details by field key; an empty field is `undefined`. */
  metadata: Record<string, MetadataValue | undefined>
  /** The names shown for picked units and people, by field key (shown only, never sent). */
  labels: Record<string, string>
}

export type MemoForm = AppForm<MemoFormValues>

/** A new memo's starting values, or a memo's as it stands. */
export function memoFormValues(memo?: MemoView): MemoFormValues {
  if (!memo) return { typeId: '', subject: '', classificationId: '', metadata: {}, labels: {} }
  const details = metadataStateOf(memo.details)
  return {
    typeId: memo.type.id,
    subject: memo.subject,
    classificationId: memo.classification.id,
    metadata: details.values,
    labels: details.labels,
  }
}

/** The request for [values]: the type's details when [details] says so ('filled': only when any is filled). */
export function memoRequestOf(values: MemoFormValues, details: 'always' | 'filled' | 'never'): MemoRequest {
  const metadata = metadataBody({ values: values.metadata, labels: values.labels })
  const send = details === 'always' || (details === 'filled' && Object.keys(metadata).length > 0)
  return {
    subject: values.subject.trim(),
    typeId: values.typeId,
    ...(values.classificationId ? { classificationId: values.classificationId } : {}),
    ...(send ? { metadata } : {}),
  }
}

/**
 * A refused create or edit in the form's terms: the server's field errors under their fields (a field the form does
 * not show goes to the "Not done" alert), anything else as its detail or "That did not work…".
 */
export function memoRefusal(intl: IntlShape, error: unknown): Refusal {
  if (!isProblem(error)) return intl.formatMessage(mm.failed)
  if (error.errors?.length) return { fields: Object.fromEntries(error.errors.map((e) => [e.field, e.message])) }
  return error.detail ?? intl.formatMessage(mm.failed)
}

/**
 * The classification choices (design §10.2): the type's default first ("The type's default (Confidential)"), then
 * the levels from the type's default up to the person's clearance. [current] stays among them, so a memo whose level is
 * outside those bounds still shows it.
 */
export function classificationOptions(
  intl: IntlShape,
  levels: readonly ClassificationLevel[],
  type: MemoTypeOption | undefined,
  clearance: number,
  current = '',
): SelectOption[] {
  const typeDefault = levels.find((l) => l.id === type?.defaultClassificationId)
  const floor = typeDefault?.rank ?? 0
  return [
    {
      value: '',
      label: typeDefault
        ? intl.formatMessage(cm.typeDefaultLevel, { level: typeDefault.name })
        : intl.formatMessage(mm.typeDefault),
    },
    ...[...levels]
      .sort((a, b) => a.rank - b.rank)
      .filter((l) => l.id === current || (l.rank >= floor && l.rank <= clearance))
      .map((l) => ({ value: l.id, label: l.name })),
  ]
}

/** Whether [levelId] may be chosen with [type] by someone of [clearance] (empty, the type's default, always can). */
function withinBounds(
  levels: readonly ClassificationLevel[],
  type: MemoTypeOption | undefined,
  clearance: number,
  levelId: string,
): boolean {
  if (levelId === '') return true
  const level = levels.find((l) => l.id === levelId)
  const floor = levels.find((l) => l.id === type?.defaultClassificationId)?.rank ?? 0
  return level !== undefined && level.rank >= floor && level.rank <= clearance
}

/**
 * Choosing another type: its details start afresh, and a classification below the new type's default goes back to
 * the default. [typeId] is already the form's value.
 */
export function useTypeChange(form: MemoForm) {
  const types = useQuery(listMemoTypesOptions())
  const levels = useQuery(listClassificationLevelsOptions())
  const access = useMyAccess()
  return (typeId: string) => {
    form.setFieldValue('metadata', {})
    form.setFieldValue('labels', {})
    const type = types.data?.find((t) => t.id === typeId)
    const clearance = access.data?.clearance.rank ?? 0
    if (!withinBounds(levels.data ?? [], type, clearance, form.getFieldValue('classificationId'))) {
      form.setFieldValue('classificationId', '')
    }
  }
}
