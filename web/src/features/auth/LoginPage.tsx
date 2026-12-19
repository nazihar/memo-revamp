import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-form'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { login, logout, verifyMfa } from '@/api/generated/sdk.gen'
import type { Session } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { AuthForm, AuthHeading } from './AuthLayout'
import { pathForState, refreshSession, safeNext, useSession } from './session'
import { useRefocus } from './use-refocus'
import { Button } from '@/components/ui/button'
import { all, email as emailAddress, required, useAppForm } from '@/components/ui/form'
import { InputOTP } from '@/components/ui/input-otp'

const messages = defineMessages({
  title: { id: 'login.title', defaultMessage: 'Sign in' },
  lead: { id: 'login.lead', defaultMessage: 'Use your work email and password.' },
  email: { id: 'login.email', defaultMessage: 'Email' },
  password: { id: 'login.password', defaultMessage: 'Password' },
  submit: { id: 'login.submit', defaultMessage: 'Sign in' },
  forgot: { id: 'login.forgot', defaultMessage: 'Forgot your password?' },
  invalid: {
    id: 'login.invalid',
    defaultMessage:
      'The email or password is incorrect, or the account is temporarily locked. Try again or reset your password.',
  },
  tooMany: { id: 'login.tooMany', defaultMessage: 'Too many attempts. Wait a few minutes and try again.' },
  failed: { id: 'login.failed', defaultMessage: 'Signing in did not work. Try again.' },
  codeTitle: { id: 'login.code.title', defaultMessage: 'Enter your code' },
  codeLead: {
    id: 'login.code.lead',
    defaultMessage: 'Open your authenticator app and enter the 6-digit code for memo.',
  },
  recoveryLead: {
    id: 'login.recovery.lead',
    defaultMessage: 'Enter one of the recovery codes you saved when you set up two-step sign-in. Each code works once.',
  },
  code: { id: 'login.code', defaultMessage: 'Code' },
  recoveryCode: { id: 'login.recoveryCode', defaultMessage: 'Recovery code' },
  verify: { id: 'login.verify', defaultMessage: 'Continue' },
  useRecovery: { id: 'login.useRecovery', defaultMessage: 'Use a recovery code instead' },
  useCode: { id: 'login.useCode', defaultMessage: 'Use the code from my app' },
  codeInvalid: {
    id: 'login.code.invalid',
    defaultMessage: 'That code is not valid. Check the time on your phone and try again.',
  },
  recoveryInvalid: {
    id: 'signIn.recovery.invalid',
    defaultMessage: 'That recovery code is not valid, or it was used already. Check it and try again.',
  },
  startOver: { id: 'login.startOver', defaultMessage: 'Sign in as someone else' },
})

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
  return recovery ? (
    <RecoveryStep
      onDone={(result) => void proceed(result)}
      onUseCode={() => {
        setRecovery(false)
      }}
    />
  ) : (
    <CodeStep
      onDone={(result) => void proceed(result)}
      onUseRecovery={() => {
        setRecovery(true)
      }}
    />
  )
}

function PasswordStep({ onDone }: { onDone: (result: Session) => void }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { email: '', password: '' } })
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
      <Button variant="link" type="button" onClick={onSwitch}>
        {switchLabel}
      </Button>
      <Button variant="link" type="button" onClick={() => void startOver()}>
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
  const form = useAppForm({ defaultValues: { code: '' } })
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
