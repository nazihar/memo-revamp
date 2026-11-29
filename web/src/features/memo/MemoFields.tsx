import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listClassificationLevelsOptions, listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { Field } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/form-controls'
import { useMyAccess } from '@/features/access/access'
import { SUBJECT_MAX, type FormErrors, type MemoFieldValues } from './memo-fields'
import { mm } from './memo-messages'

/**
 * Subject, type and classification (design E01 §5), shared by the create page and the edit dialog. Only levels up to
 * the user's clearance are offered; the server also refuses levels below the type's default and names the field.
 */
export function MemoFields({
  values,
  onChange,
  errors,
  classificationLocked,
  showType = true,
}: {
  values: MemoFieldValues
  onChange: (values: MemoFieldValues) => void
  errors: FormErrors
  classificationLocked?: boolean
  /** False when the page chooses the type itself (the create page). */
  showType?: boolean
}) {
  const intl = useIntl()
  const types = useQuery(listMemoTypesOptions())
  const levels = useQuery(listClassificationLevelsOptions())
  const access = useMyAccess()
  const clearance = access.data?.clearance.rank ?? 0
  return (
    <div className="flex flex-col gap-4">
      <Field label={intl.formatMessage(mm.subject)} required error={errors.subject}>
        {(p) => (
          <Input
            {...p}
            name="subject"
            maxLength={SUBJECT_MAX}
            value={values.subject}
            onChange={(e) => {
              onChange({ ...values, subject: e.target.value })
            }}
          />
        )}
      </Field>
      {showType ? (
        <Field label={intl.formatMessage(mm.type)} required error={errors.typeId}>
          {(p) => (
            // The organisation's memo types, a growing list: a Combobox (redesign E02 T3, design §5).
            <ComboboxSelect
              {...p}
              value={values.typeId || null}
              onValueChange={(next) => {
                if (next) onChange({ ...values, typeId: next })
              }}
              options={(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
              searchLabel={intl.formatMessage(mm.searchTypes)}
              emptyText={intl.formatMessage(mm.noTypes)}
            />
          )}
        </Field>
      ) : null}
      <Field
        label={intl.formatMessage(mm.classification)}
        hint={intl.formatMessage(mm.classificationHint)}
        error={errors.classificationId}
      >
        {(p) => (
          // The organisation's classification levels: a Combobox (redesign E02 T3, design §5).
          <ComboboxSelect
            {...p}
            disabled={classificationLocked}
            value={values.classificationId}
            onValueChange={(next) => {
              onChange({ ...values, classificationId: next ?? '' })
            }}
            options={[
              { value: '', label: intl.formatMessage(mm.typeDefault) },
              ...(levels.data ?? []).filter((l) => l.rank <= clearance).map((l) => ({ value: l.id, label: l.name })),
            ]}
            searchLabel={intl.formatMessage(mm.searchLevels)}
            emptyText={intl.formatMessage(mm.noLevels)}
          />
        )}
      </Field>
    </div>
  )
}
