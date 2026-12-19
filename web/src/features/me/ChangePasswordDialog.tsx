import { useQueryClient } from '@tanstack/react-query'
import { defineMessages, useIntl } from 'react-intl'
import { listMySessionsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { changeMyPassword } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import {
  newPasswordCheck,
  passwordHint,
  passwordProblemMessage,
  usePasswordRules,
} from '@/features/auth/password-messages'
import { useWithStepUp } from '@/features/auth/step-up-context'

const m = defineMessages({
  title: { id: 'security.password.change', defaultMessage: 'Change password' },
  lead: { id: 'security.password.lead', defaultMessage: 'Changing it signs you out on every other device.' },
  current: { id: 'security.password.current', defaultMessage: 'Current password' },
  new: { id: 'security.password.new', defaultMessage: 'New password' },
  cancel: { id: 'security.cancel', defaultMessage: 'Cancel' },
  changed: { id: 'security.password.changed', defaultMessage: 'Password changed. Other devices were signed out.' },
  tooMany: { id: 'security.tooMany', defaultMessage: 'Too many attempts. Wait a few minutes and try again.' },
  failed: { id: 'security.failed', defaultMessage: 'That did not work. Try again.' },
})

type FieldName = 'currentPassword' | 'newPassword'

/**
 * Change password (redesign E06 T7, design §4.5): the current and the new password, the hint with the organisation's
 * minimum, step-up as every sensitive call. The server ends the other sessions, so the devices list is refetched
 * (research Q8). On the kit's FormDialog (owner feedback 2026-12-19): "Required." and the minimum on submit, then as the
 * person types; the server's refusals under their fields, the rest in "Not done" above the buttons.
 */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!open) return null
  return (
    <PasswordForm
      onClose={() => {
        onOpenChange(false)
      }}
    />
  )
}

function PasswordForm({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const rules = usePasswordRules()
  const form = useAppForm({ defaultValues: { currentPassword: '', newPassword: '' } })

  const refusal = (err: unknown): Refusal => {
    // Step-up cancelled: the dialog stays as it was, with nothing to say.
    if (problemType(err) === PROBLEM.stepUpRequired) return {}
    const problems = isProblem(err) ? (err.errors ?? []) : []
    const fields = Object.fromEntries(
      problems
        .filter((f): f is typeof f & { field: FieldName } => f.field === 'currentPassword' || f.field === 'newPassword')
        .map((f) => [f.field, passwordProblemMessage(intl, f, rules)]),
    )
    if (Object.keys(fields).length > 0) return { fields }
    return intl.formatMessage(problemType(err) === PROBLEM.rateLimited ? m.tooMany : m.failed)
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.title)}
      description={intl.formatMessage(m.lead)}
      submitLabel={intl.formatMessage(m.title)}
      cancelLabel={intl.formatMessage(m.cancel)}
      problemMessage={refusal}
      onSubmit={async ({ currentPassword, newPassword }) => {
        await withStepUp(() => changeMyPassword({ body: { currentPassword, newPassword }, throwOnError: true }))
        onClose()
        toast.show(intl.formatMessage(m.changed))
        await queryClient.invalidateQueries({ queryKey: listMySessionsQueryKey() })
      }}
      onClose={onClose}
    >
      <form.AppField name="currentPassword" validators={{ onDynamic: required }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(m.current)}
            required
            type="password"
            autoComplete="current-password"
          />
        )}
      </form.AppField>
      <form.AppField name="newPassword" validators={{ onDynamic: newPasswordCheck(rules) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(m.new)}
            hint={passwordHint(intl, rules)}
            required
            type="password"
            autoComplete="new-password"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
