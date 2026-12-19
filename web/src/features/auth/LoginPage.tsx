import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { loginMessages as messages } from './login-messages'
import { login } from '@/api/generated/sdk.gen'
import type { Session } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { AuthForm, AuthHeading } from './AuthLayout'
import { pathForState, refreshSession, safeNext, useSession } from './session'
import { all, email as emailAddress, required, useLightForm } from '@/components/ui/form-core'

const LoginCodeSteps = lazy(() => import('./LoginCodeSteps'))

/**
 * Sign-in (redesign E06 T6, the SignIn boards' signin, code and recovery screens): the password, then the code from
 * the app or, on its own screen, a recovery code when the session needs one. Every wrong sign-in gets the same alert
 * (E06 threat model). Then `next` if it is a path on this site ([safeNext]), else Home; an enrolment carries it along.
 */
export function LoginPage({ next }: { next?: string }) {
  const session = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const state = session.data?.state
  const [recovery, setRecovery] = useState(false)

  const go = async (to: Session['state']) => {
    if (to === 'MFA_ENROLMENT_REQUIRED') {
      const kept = safeNext(next)
      await navigate({ to: '/login/enrol-mfa', search: kept ? { next: kept } : {} })
      return
    }
    const target = pathForState(to, next)
    if (target) await navigate({ to: target })
  }

  const proceed = async (result: Session) => {
    await refreshSession(queryClient, result)
    await go(result.state)
  }

  useEffect(() => {
    if (state) void go(state)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the session's state moves the visitor on
  }, [state])

  if (state !== 'MFA_REQUIRED') return <PasswordStep onDone={(result) => void proceed(result)} />
  return (
    <Suspense fallback={null}>
      <LoginCodeSteps
        recovery={recovery}
        onDone={(result) => void proceed(result)}
        onUseCode={() => {
          setRecovery(false)
        }}
        onUseRecovery={() => {
          setRecovery(true)
        }}
      />
    </Suspense>
  )
}

function PasswordStep({ onDone }: { onDone: (result: Session) => void }) {
  const intl = useIntl()
  const form = useLightForm({ defaultValues: { email: '', password: '' } })
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.title)} lead={intl.formatMessage(messages.lead)} />
      {/* Single sign-on (Phase 1b E01) goes here: its button, then "or with email", above the form. */}
      <AuthForm
        form={form}
        submitLabel={intl.formatMessage(messages.submit)}
        onSubmit={async ({ email, password }) => {
          try {
            const { data } = await login({ body: { email: email.trim(), password }, throwOnError: true })
            onDone(data)
            return undefined
          } catch (err) {
            // Every wrong sign-in gets the same sentence (E06 threat model); the password goes, the email stays.
            form.setFieldValue('password', '', { dontValidate: true })
            const type = problemType(err)
            return intl.formatMessage(
              type === PROBLEM.invalidCredentials
                ? messages.invalid
                : type === PROBLEM.rateLimited
                  ? messages.tooMany
                  : messages.failed,
            )
          }
        }}
      >
        <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
          {(field) => (
            <field.TextField label={intl.formatMessage(messages.email)} required type="email" autoComplete="username" />
          )}
        </form.AppField>
        {/* "Forgot your password?" beside the label; after the field in the page, so the tab order is the form's. */}
        <div className="relative">
          <form.AppField name="password" validators={{ onDynamic: required }}>
            {(field) => (
              <field.TextField
                label={intl.formatMessage(messages.password)}
                required
                type="password"
                autoComplete="current-password"
              />
            )}
          </form.AppField>
          <Link
            to="/reset-password"
            className="absolute end-0 top-0 text-sm leading-none text-primary underline-offset-4 hover:underline"
          >
            {intl.formatMessage(messages.forgot)}
          </Link>
        </div>
      </AuthForm>
    </>
  )
}
