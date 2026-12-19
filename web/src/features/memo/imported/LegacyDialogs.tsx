import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { correctLegacyMemo, reclassifyLegacyMemo } from '@/api/generated/sdk.gen'
import type { LegacyMemoView, MemoView } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, type Problem } from '@/api/http'
import {
  all,
  atMost,
  formatFormError,
  formMessages,
  notAfter,
  notBefore,
  required,
  useAppForm,
  type FormError,
  type Refusal,
} from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { orgToday } from '@/lib/org-today'
import { lm } from '../legacy-messages'
import {
  CORRECTABLE,
  currentValue,
  DATES,
  dayBounds,
  EARLIEST_DAY,
  errorText,
  fieldLabels,
  REASON_MAX,
  valueLimit,
  type LegacyField,
} from './legacy-values'

function problemOf(error: unknown): Problem | undefined {
  return isProblem(error) ? error : undefined
}

/** A reason's rule: "Required." and the server's length (owner feedback 2026-12-19). */
const checkReason = all(required, atMost(REASON_MAX))

/** The kit's "At most 500 characters." for a reason the server found too long. */
function reasonTooLong(intl: IntlShape): string | undefined {
  return formatFormError(intl, { ...formMessages.atMost, values: { max: REASON_MAX } })
}

/**
 * "Correct a legacy detail": the field, the corrected value and a reason; then the step-up (design E06 §11, T4). The kit's
 * FormDialog (redesign E02 T6a): a missing reason says "Required." under it, the server's refusal shows at its field.
 */
export function CorrectDialog({
  view,
  legacy,
  onClose,
  onDone,
}: {
  view: MemoView
  legacy: LegacyMemoView
  onClose: () => void
  onDone: (next: MemoView) => void
}) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const defaultValues: { field: Exclude<LegacyField, 'CLASSIFICATION'>; value: string; reason: string } = {
    field: 'SUBJECT',
    value: currentValue(view, legacy, 'SUBJECT'),
    reason: '',
  }
  const form = useAppForm({ defaultValues })
  const field = useSelector(form.store, (state) => state.values.field)
  /**
   * The corrected value's rule, read when it runs (the detail may just have changed): a date within its bounds, a text
   * within its length (owner feedback 2026-12-19: the kit's words, no silent limit). It may be left empty.
   */
  const checkValue = ({ value }: { value: string }): FormError | undefined => {
    const detail = form.getFieldValue('field')
    const bounds = dayBounds(view, legacy, detail, orgToday())
    return bounds ? all(notBefore(bounds.min), notAfter(bounds.max))({ value }) : atMost(valueLimit(detail))({ value })
  }
  /** The server's date or length refusal said as the field's own rule says it, naming the day or the limit. */
  const kitText = (on: 'value' | 'reason', code: string | undefined): string | undefined => {
    if (on === 'reason') return reasonTooLong(intl)
    const value = form.getFieldValue('value')
    const ownRule = formatFormError(intl, checkValue({ value }))
    if (ownRule) return ownRule
    const today = orgToday()
    if (code === 'DATE_FUTURE')
      return formatFormError(intl, { ...formMessages.notAfter, values: { date: { day: today } } })
    if (code === 'DATE_INVALID') {
      return formatFormError(intl, { ...formMessages.notBefore, values: { date: { day: EARLIEST_DAY } } })
    }
    return undefined
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(lm.correct)}
      description={intl.formatMessage(lm.correctLead)}
      submitLabel={intl.formatMessage(lm.confirm)}
      cancelLabel={intl.formatMessage(lm.cancel)}
      problemMessage={(e) => {
        const problem = problemOf(e)
        // A cancelled step-up: nothing to say, the dialog stays as it was.
        if (problem?.type === PROBLEM.stepUpRequired) return {}
        const found = problem?.errors ?? []
        return {
          fields:
            found.length > 0
              ? Object.fromEntries(
                  found.map((f) => {
                    const on = f.field === 'reason' ? 'reason' : 'value'
                    return [on, errorText(intl, f.code, kitText(on, f.code))]
                  }),
                )
              : { value: errorText(intl, problem?.reason, kitText('value', problem?.reason)) },
        }
      }}
      onSubmit={async (value) => {
        const next = await withStepUp(() =>
          correctLegacyMemo({
            path: { id: view.id },
            body: { field: value.field, value: value.value.trim() || null, reason: value.reason.trim() },
            throwOnError: true,
          }),
        )
        onDone(next.data)
      }}
      onClose={onClose}
    >
      <form.AppField
        name="field"
        listeners={{
          onChange: ({ value }) => {
            form.setFieldValue('value', currentValue(view, legacy, value))
          },
        }}
      >
        {(f) => (
          // Always has a value: neither required nor optional (owner feedback 2026-12-19).
          <f.SelectField
            label={intl.formatMessage(lm.field)}
            options={CORRECTABLE.map((c) => ({ value: c, label: intl.formatMessage(fieldLabels[c]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="value" validators={{ onDynamic: checkValue }}>
        {(f) =>
          DATES.has(field) ? (
            <f.DateField
              label={intl.formatMessage(lm.value)}
              hint={field === 'DECIDED_ON' ? intl.formatMessage(lm.valueHint) : undefined}
              {...dayBounds(view, legacy, field, orgToday())}
            />
          ) : (
            <f.TextField label={intl.formatMessage(lm.value)} />
          )
        }
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: checkReason }}>
        {(f) => (
          <f.TextareaField
            label={intl.formatMessage(lm.reason)}
            hint={intl.formatMessage(lm.reasonHint)}
            required
            rows={3}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "Raise classification": a stricter level and a reason; then the step-up (design E06 §11, T4), as a FormDialog. */
export function ReclassifyDialog({
  view,
  onClose,
  onDone,
}: {
  view: MemoView
  onClose: () => void
  onDone: (next: MemoView) => void
}) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const levels = useQuery(listClassificationLevelsOptions())
  const higher = (levels.data ?? []).filter((l) => l.rank > view.classification.rank)
  const form = useAppForm({ defaultValues: { level: '', reason: '' } })
  // The next level up is chosen once the levels arrive, as the list used to show it.
  const first = higher[0]?.id
  useEffect(() => {
    if (first && form.getFieldValue('level') === '') form.setFieldValue('level', first, { dontUpdateMeta: true })
  }, [first, form])

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(lm.reclassify)}
      submitLabel={intl.formatMessage(lm.confirm)}
      cancelLabel={intl.formatMessage(lm.cancel)}
      problemMessage={(e): Refusal => {
        const problem = problemOf(e)
        if (problem?.type === PROBLEM.stepUpRequired) return {}
        const found = problem?.errors?.[0]
        return {
          fields:
            found?.field === 'reason'
              ? { reason: errorText(intl, found.code, reasonTooLong(intl)) }
              : { level: errorText(intl, found?.code ?? problem?.reason) },
        }
      }}
      onSubmit={async ({ level, reason }) => {
        const next = await withStepUp(() =>
          reclassifyLegacyMemo({
            path: { id: view.id },
            body: { classificationId: level, reason: reason.trim() },
            throwOnError: true,
          }),
        )
        onDone(next.data)
      }}
      onClose={onClose}
    >
      <form.AppField name="level" validators={{ onDynamic: required }}>
        {(f) => (
          // The organisation's classification levels: a Combobox (redesign E02 T3, design §5).
          <f.ComboboxField
            label={intl.formatMessage(lm.level)}
            hint={intl.formatMessage(higher.length > 0 ? lm.levelHint : lm.noHigher)}
            required
            options={higher.map((l) => ({ value: l.id, label: l.name }))}
            searchLabel={intl.formatMessage(lm.searchLevels)}
            emptyText={intl.formatMessage(lm.noLevels)}
          />
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: checkReason }}>
        {(f) => (
          <f.TextareaField
            label={intl.formatMessage(lm.reason)}
            hint={intl.formatMessage(lm.reasonHint)}
            required
            rows={3}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
