import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { acceptPlatformEnrolment, lookUpPlatformEnrolment } from '@/api/generated/sdk.gen'
import type { PlatformEnrolment, PlatformSession } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import {
  all,
  atLeast,
  FormRefusal,
  required,
  useLightForm,
  useFormSubmit,
  type Refusal,
} from '@/components/ui/form-core'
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
  // On the kit's form (owner feedback 2026-12-19): "Required." or "At least 15 characters." on submit, then as the
  // person types; a password the server refuses says why under the field; other refusals are "Not done".
  const form = useLightForm({ defaultValues: { password: '' } })
  const { ref, submit, busy, notDone } = useFormSubmit(form)

  const accept = async ({ password }: { password: string }): Promise<Refusal | undefined> => {
    try {
      const { data } = await acceptPlatformEnrolment({ body: { token, password }, throwOnError: true })
      onAccepted(data)
      return undefined
    } catch (err) {
      const fields = isProblem(err) ? (err.errors ?? []).map((p) => p.field) : []
      if (fields.includes('token')) {
        onExpired()
        return {}
      }
      // The link stays valid until a password is accepted.
      if (fields.includes('password')) return { fields: { password: intl.formatMessage(sm.linkWeak) } }
      return intl.formatMessage(problemType(err) === PROBLEM.rateLimited ? sm.tooMany : pm.failed)
    }
  }

  return (
    <>
      <AuthHeading
        title={intl.formatMessage(sm.linkTitle)}
        lead={intl.formatMessage(smv.linkLead, { name: enrolment.displayName, email: enrolment.email })}
      />
      <form
        ref={ref}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit(accept)
        }}
        className="flex flex-col gap-4"
      >
        <form.AppField name="password" validators={{ onDynamic: all(required, atLeast(MIN_PASSWORD)) }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(sm.linkPassword)}
              required
              type="password"
              autoComplete="new-password"
            />
          )}
        </form.AppField>
        <FormRefusal sentences={notDone} />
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
