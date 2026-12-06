import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useRef, useState, type SyntheticEvent } from 'react'
import { useIntl } from 'react-intl'
import { acceptPlatformEnrolment, lookUpPlatformEnrolment } from '@/api/generated/sdk.gen'
import type { PlatformEnrolment, PlatformSession } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormRefusal, formMessages } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { AuthHeading } from '@/features/auth/AuthLayout'
import { takeLinkToken } from '@/features/auth/link-token'
import { pm } from './platform-messages'
import { refreshPlatformSession } from './platform-session'
import { sm, smv } from './signin-messages'
import { TotpSetup } from './TotpSetup'

/** The server's minimum for an operator's password (ADR-0031); shorter ones are refused here, with no request. */
const MIN_PASSWORD = 15

/**
 * The one-time link from the `operator-invite` command (ADR-0031; redesign E08 T1, the OpEnrol boards), one page in
 * three states: choose your password; then, on the same page, two-step setup ([TotpSetup]), after which Organisations
 * opens; or "This link no longer works" for an unknown, used or expired link. The token comes from the fragment and
 * leaves the address at once ([takeLinkToken]).
 */
export function PlatformEnrolPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [token] = useState(takeLinkToken)
  const [step, setStep] = useState<'password' | 'setup' | 'expired'>('password')
  const lookup = useQuery({
    queryKey: ['platform-enrolment', token],
    queryFn: async () =>
      (await lookUpPlatformEnrolment({ body: { token: token ?? '' }, throwOnError: true })).data as PlatformEnrolment,
    enabled: token !== undefined && step === 'password',
    retry: false,
    staleTime: Infinity,
  })

  if (step === 'setup') {
    return (
      <TotpSetup
        onDone={(next) => {
          void refreshPlatformSession(queryClient, next).then(() => navigate({ to: '/platform' }))
        }}
      />
    )
  }
  if (token === undefined || step === 'expired' || lookup.isError) return <LinkExpired />
  if (lookup.isPending) return <LoadingState rows={2} />
  return (
    <PasswordStep
      token={token}
      enrolment={lookup.data}
      onAccepted={(next) => {
        void refreshPlatformSession(queryClient, next)
        setStep('setup')
      }}
      onExpired={() => {
        setStep('expired')
      }}
    />
  )
}

function PasswordStep({
  token,
  enrolment,
  onAccepted,
  onExpired,
}: {
  token: string
  enrolment: PlatformEnrolment
  onAccepted: (next: PlatformSession) => void
  onExpired: () => void
}) {
  const intl = useIntl()
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [notDone, setNotDone] = useState<string>()
  const [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    setNotDone(undefined)
    const problem =
      password === ''
        ? intl.formatMessage(formMessages.required)
        : password.length < MIN_PASSWORD
          ? intl.formatMessage(sm.linkWeak)
          : undefined
    setFieldError(problem)
    if (problem) {
      field.current?.focus()
      return
    }
    setBusy(true)
    try {
      const { data } = await acceptPlatformEnrolment({ body: { token, password }, throwOnError: true })
      onAccepted(data)
    } catch (err) {
      const fields = isProblem(err) ? (err.errors ?? []).map((p) => p.field) : []
      if (fields.includes('token')) onExpired()
      else if (fields.includes('password')) {
        // The link stays valid until a password is accepted.
        setFieldError(intl.formatMessage(sm.linkWeak))
        field.current?.focus()
      } else setNotDone(intl.formatMessage(problemType(err) === PROBLEM.rateLimited ? sm.tooMany : pm.failed))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <AuthHeading
        title={intl.formatMessage(sm.linkTitle)}
        lead={intl.formatMessage(smv.linkLead, { name: enrolment.displayName, email: enrolment.email })}
      />
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <FormRefusal sentences={notDone ? [notDone] : []} />
        <Field label={intl.formatMessage(sm.linkPassword)} required error={fieldError}>
          {(p) => (
            <Input
              {...p}
              ref={field}
              name="new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
              }}
            />
          )}
        </Field>
        <Button type="submit" size="lg" aria-busy={busy || undefined}>
          {intl.formatMessage(sm.linkSubmit)}
        </Button>
      </form>
    </>
  )
}

/** An unknown, used or expired link: what to do, and Go to sign in. */
function LinkExpired() {
  const intl = useIntl()
  return (
    <>
      <AuthHeading title={intl.formatMessage(sm.expiredTitle)} lead={intl.formatMessage(sm.linkInvalid)} />
      <p className="mb-5 text-sm text-muted-foreground">{intl.formatMessage(sm.expiredNote)}</p>
      <Button size="lg" className="w-full" render={<Link to="/platform/login" />}>
        {intl.formatMessage(sm.goToSignIn)}
      </Button>
    </>
  )
}
