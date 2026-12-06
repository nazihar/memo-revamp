import { useIntl } from 'react-intl'
import { required as requiredRule, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { im } from './messages'

/**
 * A confirmation that asks for a reason (closing needs one, abandoning may have one), on the kit's FormDialog
 * (redesign E02 T6b). [onConfirm] gets the trimmed reason and finishes itself (it closes the dialog), or returns a
 * refusal in words, which stays in the dialog's "Not done" alert with the reason kept (Rules §6; redesign E07 T11).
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
  /** Resolves to a refusal sentence, or to nothing once it has finished. */
  onConfirm: (reason: string) => Promise<unknown>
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
        const refusal = await onConfirm(value.reason.trim())
        return typeof refusal === 'string' ? refusal : undefined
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
