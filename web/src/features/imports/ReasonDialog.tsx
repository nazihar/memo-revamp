import { useIntl } from 'react-intl'
import { required as requiredRule, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { im } from './messages'

/**
 * A confirmation that asks for a reason (closing needs one, abandoning may have one), on the kit's FormDialog
 * (redesign E02 T6b). [onConfirm] gets the trimmed reason and finishes itself (it closes the dialog).
 */
export function ReasonDialog({
  title,
  text,
  confirm,
  required,
  onClose,
  onConfirm,
}: {
  title: string
  text: string
  confirm: string
  required: boolean
  onClose: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      form={form}
      title={title}
      description={text}
      submitLabel={confirm}
      cancelLabel={intl.formatMessage(im.cancel)}
      destructive
      onSubmit={async (value) => {
        await onConfirm(value.reason.trim())
      }}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={required ? { onDynamic: requiredRule } : {}}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(im.reason)}
            required={required}
            optionalLabel={intl.formatMessage(im.optional)}
            rows={3}
            maxLength={500}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
