import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { acceptInvitation, lookUpInvitation } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { AuthForm, AuthHeading, FormAlert } from './AuthLayout'
import { takeLinkToken } from './link-token'
import { newPasswordCheck, passwordHint, passwordProblemMessage, usePasswordRules } from './password-messages'
import { pathForState, refreshSession } from './session'
import { Button } from '@/components/ui/button'
import { useLightForm, type Refusal } from '@/components/ui/form-core'

const messages = defineMessages<{
  title: { organisation: string }
  lead: { name: string; email: string }
  loading: NoMessageValues
  invalidTitle: NoMessageValues
  invalidLead: NoMessageValues
  password: NoMessageValues
  accept: NoMessageValues
  tooMany: NoMessageValues
  signIn: NoMessageValues
}>({
  title: { id: 'invitation.title', defaultMessage: 'Join {organisation}' },
  lead: { id: 'invitation.lead', defaultMessage: 'You were invited as {name} ({email}). Choose a password to finish.' },
  loading: { id: 'invitation.loading', defaultMessage: 'Checking your invitation…' },
  invalidTitle: { id: 'invitation.invalid.title', defaultMessage: 'This invitation is no longer valid' },
  invalidLead: {
    id: 'invitation.invalid.lead',
    defaultMessage: 'It was already used or has expired. Ask your administrator to send a new one.',
  },
  password: { id: 'invitation.password', defaultMessage: 'Password' },
  accept: { id: 'invitation.accept', defaultMessage: 'Set password and continue' },
  tooMany: { id: 'invitation.tooMany', defaultMessage: 'Too many attempts. Wait a while and try again.' },
  signIn: { id: 'invitation.signIn', defaultMessage: 'Go to sign in' },
})

/**
 * An invitation (redesign E06 T6, the SignIn boards' invite and expired screens): the invitee, named with the address
 * masked as the lookup answers it (E06-D15), sets a password against the organisation's minimum and is signed in;
 * enrolment may follow.
 */
export function InvitationPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const rules = usePasswordRules()
  const [token] = useState(takeLinkToken)
  const form = useLightForm({ defaultValues: { password: '' } })
  const [expired, setExpired] = useState(false)
  const lookup = useMutation({
    mutationFn: (value: string) => lookUpInvitation({ body: { token: value }, throwOnError: true }).then((r) => r.data),
  })
  const lookUpNow = lookup.mutate
  const looked = useRef(false)

  useEffect(() => {
    if (looked.current || !token) return
    looked.current = true
    lookUpNow(token)
  }, [token, lookUpNow])

  const accept = async ({ password }: { password: string }): Promise<Refusal | undefined> => {
    try {
      const { data } = await acceptInvitation({ body: { token: token ?? '', password }, throwOnError: true })
      await refreshSession(queryClient, data)
      await navigate({ to: pathForState(data.state) ?? '/login' })
    } catch (err) {
      const fieldProblem = isProblem(err) ? err.errors?.find((f) => f.field === 'password') : undefined
      if (fieldProblem) return { fields: { password: passwordProblemMessage(intl, fieldProblem, rules) } }
      if (problemType(err) === PROBLEM.rateLimited) return intl.formatMessage(messages.tooMany)
      setExpired(true)
    }
    return undefined
  }

  // Too many lookups is not an invalid link: say so, or people ask for new invitations that would not help.
  if (lookup.isError && problemType(lookup.error) === PROBLEM.rateLimited) {
    return <FormAlert>{intl.formatMessage(messages.tooMany)}</FormAlert>
  }
  if (!token || expired || lookup.isError) {
    return (
      <>
        <AuthHeading
          title={intl.formatMessage(messages.invalidTitle)}
          lead={intl.formatMessage(messages.invalidLead)}
        />
        <Button variant="outline" size="lg" className="w-full" render={<Link to="/login" />}>
          {intl.formatMessage(messages.signIn)}
        </Button>
      </>
    )
  }
  if (!lookup.data) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {intl.formatMessage(messages.loading)}
      </p>
    )
  }
  const invitation = lookup.data
  return (
    <>
      <AuthHeading
        title={intl.formatMessage(messages.title, { organisation: invitation.organisation })}
        lead={intl.formatMessage(messages.lead, { name: invitation.displayName, email: invitation.email })}
      />
      <AuthForm form={form} submitLabel={intl.formatMessage(messages.accept)} onSubmit={accept}>
        <form.AppField name="password" validators={{ onDynamic: newPasswordCheck(rules) }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(messages.password)}
              hint={passwordHint(intl, rules)}
              required
              type="password"
              autoComplete="new-password"
            />
          )}
        </form.AppField>
      </AuthForm>
    </>
  )
}
