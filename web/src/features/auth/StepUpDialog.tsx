import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useRef } from 'react'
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
  checking: { id: 'stepUp.checking', defaultMessage: 'Checking…' },
  cancel: { id: 'stepUp.cancel', defaultMessage: 'Cancel' },
  wrong: { id: 'stepUp.wrong', defaultMessage: 'That did not match. Try again.' },
  tooMany: { id: 'stepUp.tooMany', defaultMessage: 'Too many attempts. Wait a minute and try again.' },
})

/**
 * The step-up confirmation (ADR-0024) as the kit's FormDialog (redesign E02 T6a), drawn as the `StepUp` board (E05 T9,
 * design §11): a code (or, for a person without two-step sign-in, the password) and "Required." when empty.
 *
 * - While the server checks, the field locks so the code cannot change mid-check, and Confirm reads "Checking…".
 * - A wrong code stays in the boxes, with "That did not match. Try again." under them, so a mistyped digit is easy to
 *   fix.
 * - Too many attempts is an alert in the dialog; Confirm stays pressable and repeats it until the minute is up.
 *
 * [onDone] gets true once the server accepted it, false on Cancel; the caller then carries on with the same request (or
 * returns to its dialog with what was typed). It loads with the first step-up, not with the first page (design §6).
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
  const checking = useSelector(form.store, (s) => s.isSubmitting)
  const box = useRef<HTMLDivElement>(null)
  const wasChecking = useRef(false)
  // The field was locked while the server checked, which takes the focus off it: give it back, unless the refusal
  // already moved it to the field with the error.
  useEffect(() => {
    if (wasChecking.current && !checking && box.current && !box.current.contains(document.activeElement)) {
      box.current.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus()
    }
    wasChecking.current = checking
  }, [checking])
  const m = stepUpMessages
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.title)}
      description={intl.formatMessage(withCode ? m.descriptionCode : m.descriptionPassword)}
      submitLabel={intl.formatMessage(checking ? m.checking : m.confirm)}
      cancelLabel={intl.formatMessage(m.cancel)}
      problemMessage={(err) =>
        isRateLimited(err) ? intl.formatMessage(m.tooMany) : { fields: { secret: intl.formatMessage(m.wrong) } }
      }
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
      <div ref={box}>
        <form.AppField name="secret" validators={{ onDynamic: required }}>
          {(field) =>
            withCode ? (
              // The board centres the label, the boxes and the message under them.
              <field.CustomField label={intl.formatMessage(m.code)} required className="items-center text-center">
                {(p) => (
                  <Suspense fallback={<Skeleton className="h-10 w-60" />}>
                    <InputOTP
                      {...p}
                      value={field.state.value}
                      onValueChange={(next) => {
                        field.handleChange(next)
                      }}
                      disabled={checking}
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
                disabled={checking}
              />
            )
          }
        </form.AppField>
      </div>
    </FormDialog>
  )
}
