import { useIntl } from 'react-intl'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { im } from './inbox-messages'
import { tm, tmv } from './team-messages'

/**
 * Reassign the Team tab's tasks, one from its row or the selected ones (flow I1; redesign E04 design §4.5): the new
 * person and a required reason, as the kit's FormDialog (redesign E02 T6a). The caller sends the bulk REASSIGN, which
 * asks for step-up after Reassign; the dialog stays open if that is cancelled or fails.
 */
export function ReassignDialog({
  count,
  onConfirm,
  onClose,
}: {
  count: number
  onConfirm: (to: Picked, reason: string) => Promise<boolean>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { person: undefined as Picked | undefined, reason: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(tm.reassignTitle)}
      description={intl.formatMessage(tmv.reassignLead, { count })}
      submitLabel={intl.formatMessage(tm.reassignConfirm)}
      cancelLabel={intl.formatMessage(im.cancel)}
      onSubmit={async ({ person, reason }) => {
        if (person && (await onConfirm(person, reason.trim()))) onClose()
      }}
      onClose={onClose}
    >
      <form.AppField
        name="person"
        validators={{ onDynamic: ({ value }) => (value ? undefined : intl.formatMessage(tm.reassignPersonRequired)) }}
      >
        {(field) => (
          <field.CustomField label={intl.formatMessage(tm.reassignTo)} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={p['aria-invalid']}
                kind="user"
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                  field.handleBlur()
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField
        name="reason"
        validators={{
          onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(tm.reassignReasonRequired)),
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(tm.reassignReason)}
            hint={intl.formatMessage(tm.reassignReasonHint)}
            required
            rows={3}
            maxLength={4000}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
