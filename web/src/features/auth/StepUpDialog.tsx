import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getPlatformSessionQueryKey, getSessionQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { platformStepUp, stepUp } from '@/api/generated/sdk.gen'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { isRateLimited } from './session'

// The code boxes (Base UI's OTP field) load when the dialog first asks for a code.
const InputOTP = lazy(() => import('@/components/ui/input-otp').then((x) => ({ default: x.InputOTP })))

const stepUpMessages = defineMessages({
  title: { id: 'stepUp.title', defaultMessage: 'Confirm it is you' },
  descriptionCode: {
    id: 'stepUp.description.code',
    defaultMessage: 'Enter the 6-digit code from your authenticator app to continue.',
  },
  descriptionPassword: { id: 'stepUp.description.password', defaultMessage: 'Enter your password to continue.' },
  code: { id: 'stepUp.code', defaultMessage: 'Code' },
  password: { id: 'stepUp.password', defaultMessage: 'Password' },
  confirm: { id: 'stepUp.confirm', defaultMessage: 'Confirm' },
  cancel: { id: 'stepUp.cancel', defaultMessage: 'Cancel' },
  wrong: { id: 'stepUp.wrong', defaultMessage: 'That did not match. Try again.' },
  tooMany: { id: 'stepUp.tooMany', defaultMessage: 'Too many attempts. Wait a minute and try again.' },
})

/**
 * The step-up confirmation (ADR-0024) as the kit's FormDialog (redesign E02 T6a): a code (or, for a person without
 * two-step sign-in, the password), "Required." when empty, a wrong code under the field. [onDone] gets true once the
 * server accepted it, false on Cancel. It loads with the first step-up, not with the first page (design §6).
 */
export default function StepUpDialog({
  platform,
  withCode,
  onDone,
}: {
  platform: boolean
  withCode: boolean
  onDone: (ok: boolean) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { secret: '' } })
  const m = stepUpMessages
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.title)}
      description={intl.formatMessage(withCode ? m.descriptionCode : m.descriptionPassword)}
      submitLabel={intl.formatMessage(m.confirm)}
      cancelLabel={intl.formatMessage(m.cancel)}
      problemMessage={(err) => ({ fields: { secret: intl.formatMessage(isRateLimited(err) ? m.tooMany : m.wrong) } })}
      onSubmit={async ({ secret }) => {
        if (platform) {
          await platformStepUp({ body: { code: secret.trim() }, throwOnError: true })
          await queryClient.invalidateQueries({ queryKey: getPlatformSessionQueryKey() })
        } else {
          await stepUp({ body: withCode ? { code: secret.trim() } : { password: secret }, throwOnError: true })
          await queryClient.invalidateQueries({ queryKey: getSessionQueryKey() })
        }
        onDone(true)
      }}
      onClose={() => {
        onDone(false)
      }}
    >
      <form.AppField name="secret" validators={{ onDynamic: required }}>
        {(field) =>
          withCode ? (
            <field.CustomField label={intl.formatMessage(m.code)} required>
              {(p) => (
                <Suspense fallback={<Skeleton className="h-10 w-60" />}>
                  <InputOTP
                    {...p}
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next)
                    }}
                    autoFocus
                  />
                </Suspense>
              )}
            </field.CustomField>
          ) : (
            <field.TextField
              label={intl.formatMessage(m.password)}
              required
              type="password"
              autoComplete="current-password"
            />
          )
        }
      </form.AppField>
    </FormDialog>
  )
}
