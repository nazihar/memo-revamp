import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listClassificationLevelsOptions, listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoField } from '@/api/generated/types.gen'
import { formatFormError, required } from '@/components/ui/form'
import { useMyAccess } from '@/features/access/access'
import { cn } from '@/lib/utils'
import { SUBJECT_MAX } from './memo-fields'
import { classificationOptions, useTypeChange, type MemoForm } from './memo-form'
import { mm } from './memo-messages'
import { MetadataControl } from './MetadataFields'

/*
 * Subject, type, classification and the type's details (design E01 §5) as fields of the kit's forms (redesign E05 T10,
 * design §10.2–§10.3), shared by the new memo page (`FormPage`) and Edit details (`FormDialog`). Their values and
 * request are `memo-form.ts`.
 */

/** Subject: required, with the board's hint on the new memo page. */
export function SubjectField({ form, hint }: { form: MemoForm; hint?: string }) {
  const intl = useIntl()
  return (
    <form.AppField name="subject" validators={{ onDynamic: required }}>
      {(field) => (
        <field.TextField
          label={intl.formatMessage(mm.subject)}
          hint={hint}
          required
          maxLength={SUBJECT_MAX}
          autoComplete="off"
        />
      )}
    </form.AppField>
  )
}

/** The memo type as a list (Edit details of a draft; the new memo page chooses it with `MemoTypeChooser`). */
export function TypeField({ form }: { form: MemoForm }) {
  const intl = useIntl()
  const types = useQuery(listMemoTypesOptions())
  const changeType = useTypeChange(form)
  return (
    <form.AppField
      name="typeId"
      validators={{ onDynamic: required }}
      listeners={{
        onChange: ({ value }) => {
          changeType(value)
        },
      }}
    >
      {(field) => (
        // The organisation's memo types, a growing list: a Combobox (redesign E02 T3, design §5).
        <field.ComboboxField
          label={intl.formatMessage(mm.type)}
          required
          options={(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
          searchLabel={intl.formatMessage(mm.searchTypes)}
          emptyText={intl.formatMessage(mm.noTypes)}
        />
      )}
    </form.AppField>
  )
}

/**
 * Classification (design §10.2): "The type's default (…)", then the levels from that default up to the person's
 * clearance. [locked] once the memo was submitted, with [hint] saying so.
 */
export function ClassificationField({
  form,
  locked = false,
  hint,
  className,
}: {
  form: MemoForm
  locked?: boolean
  hint?: string
  className?: string
}) {
  const intl = useIntl()
  const types = useQuery(listMemoTypesOptions())
  const levels = useQuery(listClassificationLevelsOptions())
  const access = useMyAccess()
  const typeId = useSelector(form.store, (s) => s.values.typeId)
  const current = useSelector(form.store, (s) => s.values.classificationId)
  const options = classificationOptions(
    intl,
    levels.data ?? [],
    types.data?.find((t) => t.id === typeId),
    access.data?.clearance.rank ?? 0,
    locked ? current : '',
  )
  return (
    <form.AppField name="classificationId">
      {(field) => (
        <field.SelectField
          label={intl.formatMessage(mm.classification)}
          hint={hint ?? intl.formatMessage(mm.classificationHint)}
          options={options}
          disabled={locked}
          className={className}
        />
      )}
    </form.AppField>
  )
}

/**
 * The type's details (ADR-0043), one form field each (`metadata.<key>`), so the server's error for a field shows under
 * it. Nothing here is required to save: a draft saves with gaps and submit checks them. [columns]: two columns from
 * 640 px, long texts across both (the `NewMemo` board).
 */
export function TypeDetailsFields({
  form,
  fields,
  columns = false,
}: {
  form: MemoForm
  fields: readonly MemoField[]
  columns?: boolean
}) {
  const intl = useIntl()
  const labels = useSelector(form.store, (s) => s.values.labels)
  return (
    <div className={cn('grid gap-4', columns && 'gap-x-5 sm:grid-cols-2')}>
      {fields.map((memoField) => (
        <form.AppField key={memoField.key} name={`metadata.${memoField.key}`}>
          {(field) => (
            <div
              data-field={memoField.key}
              className={cn('min-w-0', columns && memoField.type === 'LONG_TEXT' && 'sm:col-span-2')}
            >
              <MetadataControl
                field={memoField}
                value={field.state.value}
                label={labels[memoField.key]}
                error={formatFormError(intl, field.state.meta.errors[0])}
                onChange={(value, label) => {
                  field.handleChange(value)
                  if (label !== undefined) form.setFieldValue('labels', (prev) => ({ ...prev, [memoField.key]: label }))
                }}
              />
            </div>
          )}
        </form.AppField>
      ))}
    </div>
  )
}
