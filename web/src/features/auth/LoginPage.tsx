import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { login, logout, verifyMfa } from '@/api/generated/sdk.gen'
import type { Session } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { AuthHeading, FormAlert } from './AuthLayout'
import { pathForState, refreshSession, safeNext, useSession } from './session'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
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
  emailMissing: { id: 'signIn.email.missing', defaultMessage: 'Enter your email.' },
  passwordMissing: { id: 'signIn.password.missing', defaultMessage: 'Enter your password.' },
  codeMissing: { id: 'signIn.code.missing', defaultMessage: 'Enter the 6-digit code from your app.' },
  recoveryMissing: { id: 'signIn.recovery.missing', defaultMessage: 'Enter one of your recovery codes.' },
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
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [missing, setMissing] = useState<{ email?: boolean; password?: boolean }>({})
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    // Never disabled for a mistake (Rules §6): an empty field says what is missing, and the focus goes to it.
    const empty = { email: email.trim() === '', password: password.length === 0 }
    setMissing(empty)
    if (empty.email || empty.password) {
      ;(empty.email ? emailRef : passwordRef).current?.focus()
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      const { data } = await login({ body: { email: email.trim(), password }, throwOnError: true })
      onDone(data)
    } catch (err) {
      const type = problemType(err)
      setError(
        intl.formatMessage(
          type === PROBLEM.invalidCredentials
            ? messages.invalid
            : type === PROBLEM.rateLimited
              ? messages.tooMany
              : messages.failed,
        ),
      )
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.title)} lead={intl.formatMessage(messages.lead)} />
      {/* Single sign-on (Phase 1b E01) goes here: its button, then "or with email", above the form. */}
      <FormAlert>{error}</FormAlert>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field
          label={intl.formatMessage(messages.email)}
          required
          error={missing.email ? intl.formatMessage(messages.emailMissing) : undefined}
        >
          {(p) => (
            <Input
              {...p}
              ref={emailRef}
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
              }}
            />
          )}
        </Field>
        {/* "Forgot your password?" beside the label; after the field in the page, so the tab order is the form's. */}
        <div className="relative">
          <Field
            label={intl.formatMessage(messages.password)}
            required
            error={missing.password ? intl.formatMessage(messages.passwordMissing) : undefined}
          >
            {(p) => (
              <Input
                {...p}
                ref={passwordRef}
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                }}
              />
            )}
          </Field>
          <Link
            to="/reset-password"
            className="absolute end-0 top-0 text-sm leading-none text-primary underline-offset-4 hover:underline"
          >
            {intl.formatMessage(messages.forgot)}
          </Link>
        </div>
        <Button type="submit" size="lg" aria-busy={busy || undefined}>
          {intl.formatMessage(messages.submit)}
        </Button>
      </form>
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

/** A code form's state: the value, whether it is missing, and the server call with its alerts ([wrong] for a refusal). */
function useCodeForm(onDone: (result: Session) => void, wrong: string) {
  const intl = useIntl()
  const [code, setCode] = useState('')
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  /** False when nothing was typed (the field says so), true once the server has answered. */
  const send = async (): Promise<boolean> => {
    if (busy) return true
    const empty = code.trim() === ''
    setMissing(empty)
    if (empty) return false
    setBusy(true)
    setError(undefined)
    try {
      const { data } = await verifyMfa({ body: { code: code.trim() }, throwOnError: true })
      onDone(data)
    } catch (err) {
      setError(problemType(err) === PROBLEM.rateLimited ? intl.formatMessage(messages.tooMany) : wrong)
      setCode('')
    } finally {
      setBusy(false)
    }
    return true
  }
  return { code, setCode, missing, error, busy, send }
}

function CodeStep({ onDone, onUseRecovery }: { onDone: (result: Session) => void; onUseRecovery: () => void }) {
  const intl = useIntl()
  const form = useCodeForm(onDone, intl.formatMessage(messages.codeInvalid))
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.codeTitle)} lead={intl.formatMessage(messages.codeLead)} />
      <FormAlert>{form.error}</FormAlert>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.send()
        }}
        className="flex flex-col gap-4"
      >
        <Field
          label={intl.formatMessage(messages.code)}
          required
          error={form.missing ? intl.formatMessage(messages.codeMissing) : undefined}
        >
          {(p) => <InputOTP {...p} autoFocus value={form.code} onValueChange={form.setCode} disabled={form.busy} />}
        </Field>
        <Button type="submit" size="lg" aria-busy={form.busy || undefined}>
          {intl.formatMessage(messages.verify)}
        </Button>
        <OtherWays switchLabel={intl.formatMessage(messages.useRecovery)} onSwitch={onUseRecovery} />
      </form>
    </>
  )
}

/** The recovery screen (E06-D14): one field for a code written `XXXXX-XXXXX`, left to right in every language. */
function RecoveryStep({ onDone, onUseCode }: { onDone: (result: Session) => void; onUseCode: () => void }) {
  const intl = useIntl()
  const form = useCodeForm(onDone, intl.formatMessage(messages.recoveryInvalid))
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.codeTitle)} lead={intl.formatMessage(messages.recoveryLead)} />
      <FormAlert>{form.error}</FormAlert>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.send().then((sent) => {
            if (!sent) field.current?.focus()
          })
        }}
        className="flex flex-col gap-4"
      >
        <Field
          label={intl.formatMessage(messages.recoveryCode)}
          required
          error={form.missing ? intl.formatMessage(messages.recoveryMissing) : undefined}
        >
          {(p) => (
            <Input
              {...p}
              ref={field}
              name="code"
              dir="ltr"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXXX-XXXXX"
              className="font-mono tracking-wider"
              value={form.code}
              onChange={(e) => {
                form.setCode(e.target.value)
              }}
            />
          )}
        </Field>
        <Button type="submit" size="lg" aria-busy={form.busy || undefined}>
          {intl.formatMessage(messages.verify)}
        </Button>
        <OtherWays switchLabel={intl.formatMessage(messages.useCode)} onSwitch={onUseCode} />
      </form>
    </>
  )
}
