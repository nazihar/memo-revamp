// Correct a person's name or email address (feature updates, item 23). The name changes at once; a new address waits
// for its owner to confirm it, so a typing mistake cannot lock anyone out.
import { useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { updateUser } from '@/api/generated/sdk.gen'
import type { AdminUser } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { all, atMost, email as emailAddress, formMessages, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { am, amv } from '@/features/access/access-messages'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { userActionRefusal } from './user-action-rules'
import { umv } from './users-messages'

export function EditUserDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { displayName: user.displayName, email: user.email } })
  const invited = user.status === 'INVITED'

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.editUser)}
      description={intl.formatMessage(am.editUserLead)}
      submitLabel={intl.formatMessage(am.save)}
      problemMessage={(error) => {
        if (isProblem(error) && error.errors?.some((f) => f.field === 'email' && f.code === 'TAKEN')) {
          return { fields: { email: intl.formatMessage(formMessages.taken) } }
        }
        // The account changed or was refused: read it again, so a second try goes with its new version.
        if (isProblem(error)) void queryClient.invalidateQueries()
        return userActionRefusal(intl, error)
      }}
      onSubmit={async (value) => {
        const email = value.email.trim()
        const { data } = await withStepUp(() =>
          updateUser({
            path: { id: user.id },
            headers: { 'If-Match': `"${String(user.version)}"` },
            body: { displayName: value.displayName.trim(), email },
            throwOnError: true,
          }),
        )
        const moved = email.toLowerCase() !== user.email.toLowerCase()
        toast.show(
          moved && data.pendingEmail
            ? intl.formatMessage(amv.emailSent, { email: data.pendingEmail })
            : moved && invited
              ? intl.formatMessage(umv.sent, { email: data.email })
              : intl.formatMessage(am.saved),
        )
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <form.AppField name="displayName" validators={{ onDynamic: all(required, atMost(200)) }}>
        {(field) => <field.TextField label={intl.formatMessage(am.fullName)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(am.workEmail)}
            hint={intl.formatMessage(invited ? am.emailInvited : am.emailActive)}
            required
            type="email"
            autoComplete="off"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
