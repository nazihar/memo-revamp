import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useIntl } from 'react-intl'
import { platformLogin, platformLogout, verifyPlatformMfa } from '@/api/generated/sdk.gen'
import type { PlatformSession } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormRefusal, formMessages } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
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
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [missing, setMissing] = useState<{ email?: boolean; password?: boolean }>({})
  const [notDone, setNotDone] = useState<string>()
  const [busy, setBusy] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    // Never disabled for a mistake (Rules §6): an empty field says "Required." and takes the focus.
    const empty = { email: email.trim() === '', password: password === '' }
    setMissing(empty)
    if (empty.email || empty.password) {
      ;(empty.email ? emailRef : passwordRef).current?.focus()
      return
    }
    setBusy(true)
    setNotDone(undefined)
    try {
      const { data } = await platformLogin({ body: { email: email.trim(), password }, throwOnError: true })
      onDone(data)
    } catch (err) {
      const type = problemType(err)
      setNotDone(
        intl.formatMessage(
          type === PROBLEM.invalidCredentials ? sm.invalid : type === PROBLEM.rateLimited ? sm.tooMany : pm.failed,
        ),
      )
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  const required = intl.formatMessage(formMessages.required)
  return (
    <>
      <AuthHeading title={intl.formatMessage(sm.loginTitle)} lead={intl.formatMessage(sm.loginLead)} />
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <FormRefusal sentences={notDone ? [notDone] : []} />
        <Field label={intl.formatMessage(sm.email)} required error={missing.email ? required : undefined}>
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
        <Field label={intl.formatMessage(sm.password)} required error={missing.password ? required : undefined}>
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
