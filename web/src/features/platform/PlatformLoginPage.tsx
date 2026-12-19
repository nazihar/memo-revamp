import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { platformLogin, platformLogout, verifyPlatformMfa } from '@/api/generated/sdk.gen'
import type { PlatformSession } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { Button } from '@/components/ui/button'
import {
  all,
  email as emailAddress,
  FormRefusal,
  required,
  useLightForm,
  useFormSubmit,
  type Refusal,
} from '@/components/ui/form-core'
import { AuthHeading } from '@/features/auth/AuthLayout'
import { pm } from './platform-messages'
import { refreshPlatformSession, usePlatformSession } from './platform-session'
import { sm } from './signin-messages'
import { CodeForm, TotpSetup } from './TotpSetup'

/**
 * Operator sign-in (ADR-0031; redesign E08 T1, the OpSignIn boards): the password, then always the code. An operator
 * who set a password and left before the authenticator sets it up here ([TotpSetup]). Organisations opens after, with
 * no message; an operator already signed in goes straight there.
 */
export function PlatformLoginPage() {
  const session = usePlatformSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const state = session.data?.state

  useEffect(() => {
    if (state === 'AUTHENTICATED') void navigate({ to: '/platform' })
  }, [state, navigate])

  const proceed = (next: PlatformSession) => void refreshPlatformSession(queryClient, next)
  // Ends the partial session; the first step shows again.
  const startOver = async () => {
    await platformLogout({ throwOnError: false })
    await refreshPlatformSession(queryClient)
  }
  const other = <StartOver onPress={() => void startOver()} />

  if (state === 'MFA_REQUIRED') return <CodeStep onDone={proceed} after={other} />
  if (state === 'MFA_ENROLMENT_REQUIRED') return <TotpSetup onDone={proceed} after={other} />
  return <PasswordStep onDone={proceed} />
}

function StartOver({ onPress }: { onPress: () => void }) {
  const intl = useIntl()
  return (
    <Button variant="link" type="button" className="self-start px-0" onClick={onPress}>
      {intl.formatMessage(sm.startOver)}
    </Button>
  )
}

function PasswordStep({ onDone }: { onDone: (next: PlatformSession) => void }) {
  const intl = useIntl()
  // On the kit's form (owner feedback 2026-12-19): "Required." and "Not an email address." on submit, then as the
  // person types; the button is never disabled for a mistake; a refusal is "Not done" above the button.
  const form = useLightForm({ defaultValues: { email: '', password: '' } })
  const { ref, submit, busy, notDone } = useFormSubmit(form)

  const signIn = async ({ email, password }: { email: string; password: string }): Promise<Refusal | undefined> => {
    try {
      const { data } = await platformLogin({ body: { email: email.trim(), password }, throwOnError: true })
      onDone(data)
      return undefined
    } catch (err) {
      form.setFieldValue('password', '', { dontValidate: true })
      const type = problemType(err)
      return intl.formatMessage(
        type === PROBLEM.invalidCredentials ? sm.invalid : type === PROBLEM.rateLimited ? sm.tooMany : pm.failed,
      )
    }
  }

  return (
    <>
      <AuthHeading title={intl.formatMessage(sm.loginTitle)} lead={intl.formatMessage(sm.loginLead)} />
      <form
        ref={ref}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit(signIn)
        }}
        className="flex flex-col gap-4"
      >
        <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
          {(field) => (
            <field.TextField label={intl.formatMessage(sm.email)} required type="email" autoComplete="username" />
          )}
        </form.AppField>
        <form.AppField name="password" validators={{ onDynamic: required }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(sm.password)}
              required
              type="password"
              autoComplete="current-password"
            />
          )}
        </form.AppField>
        <FormRefusal sentences={notDone} />
        <Button type="submit" size="lg" aria-busy={busy || undefined}>
          {intl.formatMessage(sm.signIn)}
        </Button>
      </form>
    </>
  )
}

/** The second step: the code, "Sign in as someone else" ([after]), and who resets a lost authenticator. */
function CodeStep({ onDone, after }: { onDone: (next: PlatformSession) => void; after: ReactNode }) {
  const intl = useIntl()
  return (
    <>
      <AuthHeading title={intl.formatMessage(sm.codeTitle)} lead={intl.formatMessage(sm.codeLead)} />
      <CodeForm
        autoFocus
        send={async (code) => (await verifyPlatformMfa({ body: { code }, throwOnError: true })).data}
        onDone={onDone}
        after={after}
      />
      <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">{intl.formatMessage(sm.lost)}</p>
    </>
  )
}
