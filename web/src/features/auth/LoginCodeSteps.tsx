// The code from the app and the recovery code (sign-in’s second step), split from the first page so the password
// screen loads none of the code field’s parts (the first page’s script budget, NFR P5).
import { useQueryClient } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-form'
import { useEffect, useRef } from 'react'
import { useIntl } from 'react-intl'
import { loginMessages as messages } from './login-messages'
import { logout, verifyMfa } from '@/api/generated/sdk.gen'
import type { Session } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { AuthForm, AuthHeading } from './AuthLayout'
import { refreshSession } from './session'
import { useRefocus } from './use-refocus'
import { Button } from '@/components/ui/button'
import { required, useLightForm } from '@/components/ui/form-core'
import { InputOTP } from '@/components/ui/input-otp'

/** "Use a … instead" and "Sign in as someone else", under the code and recovery screens. */
function OtherWays({ switchLabel, onSwitch }: { switchLabel: string; onSwitch: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const startOver = async () => {
    await logout({ throwOnError: false })
    await refreshSession(queryClient)
  }
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <Button variant="outline" type="button" onClick={onSwitch}>
        {switchLabel}
      </Button>
      <Button variant="outline" type="button" onClick={() => void startOver()}>
        {intl.formatMessage(messages.startOver)}
      </Button>
    </div>
  )
}

/**
 * A code form on the kit (owner feedback 2026-12-19): "Required." when empty, the server's answer in "Not done" ([wrong]
 * for a refusal), the code cleared after a refusal so the next one is typed afresh.
 */
function useCodeForm(onDone: (result: Session) => void, wrong: string) {
  const intl = useIntl()
  const form = useLightForm({ defaultValues: { code: '' } })
  const busy = useSelector(form.store, (s) => s.isSubmitting)
  const onSubmit = async ({ code }: { code: string }) => {
    try {
      const { data } = await verifyMfa({ body: { code: code.trim() }, throwOnError: true })
      onDone(data)
      return undefined
    } catch (err) {
      form.setFieldValue('code', '', { dontValidate: true })
      return problemType(err) === PROBLEM.rateLimited ? intl.formatMessage(messages.tooMany) : wrong
    }
  }
  return { form, busy, onSubmit }
}

function CodeStep({ onDone, onUseRecovery }: { onDone: (result: Session) => void; onUseRecovery: () => void }) {
  const intl = useIntl()
  const { form, busy, onSubmit } = useCodeForm(onDone, intl.formatMessage(messages.codeInvalid))
  const box = useRefocus(busy)
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.codeTitle)} lead={intl.formatMessage(messages.codeLead)} />
      <AuthForm
        form={form}
        submitLabel={intl.formatMessage(messages.verify)}
        onSubmit={onSubmit}
        after={<OtherWays switchLabel={intl.formatMessage(messages.useRecovery)} onSwitch={onUseRecovery} />}
      >
        <div ref={box}>
          <form.AppField name="code" validators={{ onDynamic: required }}>
            {(field) => (
              <field.CustomField label={intl.formatMessage(messages.code)} required>
                {(p) => (
                  <InputOTP
                    {...p}
                    autoFocus
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next)
                    }}
                    disabled={busy}
                  />
                )}
              </field.CustomField>
            )}
          </form.AppField>
        </div>
      </AuthForm>
    </>
  )
}

/** The recovery screen (E06-D14): one field for a code written `XXXXX-XXXXX`, left to right in every language. */
function RecoveryStep({ onDone, onUseCode }: { onDone: (result: Session) => void; onUseCode: () => void }) {
  const intl = useIntl()
  const { form, onSubmit } = useCodeForm(onDone, intl.formatMessage(messages.recoveryInvalid))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelector('input')?.focus()
  }, [])
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.codeTitle)} lead={intl.formatMessage(messages.recoveryLead)} />
      <AuthForm
        form={form}
        submitLabel={intl.formatMessage(messages.verify)}
        onSubmit={onSubmit}
        after={<OtherWays switchLabel={intl.formatMessage(messages.useCode)} onSwitch={onUseCode} />}
      >
        <div ref={box}>
          <form.AppField name="code" validators={{ onDynamic: required }}>
            {(field) => (
              <field.TextField
                label={intl.formatMessage(messages.recoveryCode)}
                required
                dir="ltr"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="XXXXX-XXXXX"
                controlClassName="font-mono tracking-wider"
              />
            )}
          </form.AppField>
        </div>
      </AuthForm>
    </>
  )
}

/** Both screens in one component, so switching between them never waits for a chunk. */
export default function LoginCodeSteps({
  recovery,
  onDone,
  onUseCode,
  onUseRecovery,
}: {
  recovery: boolean
  onDone: (result: Session) => void
  onUseCode: () => void
  onUseRecovery: () => void
}) {
  return recovery ? (
    <RecoveryStep onDone={onDone} onUseCode={onUseCode} />
  ) : (
    <CodeStep onDone={onDone} onUseRecovery={onUseRecovery} />
  )
}
