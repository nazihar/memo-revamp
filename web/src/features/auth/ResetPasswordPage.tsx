import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { completePasswordReset, requestPasswordReset } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { AuthForm, AuthHeading, FormAlert } from './AuthLayout'
import { takeLinkToken } from './link-token'
import { newPasswordCheck, passwordLead, passwordProblemMessage, usePasswordRules } from './password-messages'
import { Button } from '@/components/ui/button'
import { all, email as emailAddress, required, useLightForm, type Refusal } from '@/components/ui/form-core'

const messages = defineMessages({
  requestTitle: { id: 'reset.request.title', defaultMessage: 'Reset your password' },
  requestLead: {
    id: 'reset.request.lead',
    defaultMessage: 'Enter your work email. If it has an account, we will email you a link.',
  },
  email: { id: 'reset.email', defaultMessage: 'Email' },
  send: { id: 'reset.send', defaultMessage: 'Email me a link' },
  sentTitle: { id: 'reset.sent.title', defaultMessage: 'Check your email' },
  sentLead: {
    id: 'reset.sent.lead',
    defaultMessage:
      'If an account exists for that address, a link is on its way. It works once and expires in 30 minutes.',
  },
  tooMany: { id: 'reset.tooMany', defaultMessage: 'Too many requests. Wait a while and try again.' },
  failed: { id: 'reset.failed', defaultMessage: 'That did not work. Try again.' },
  newTitle: { id: 'reset.new.title', defaultMessage: 'Choose a new password' },
  newPassword: { id: 'reset.newPassword', defaultMessage: 'New password' },
  save: { id: 'reset.save', defaultMessage: 'Set password' },
  doneTitle: { id: 'reset.done.title', defaultMessage: 'Password changed' },
  doneLead: {
    id: 'reset.done.lead',
    defaultMessage: 'You were signed out everywhere. Sign in with your new password.',
  },
  signIn: { id: 'reset.signIn', defaultMessage: 'Go to sign in' },
  invalidLink: { id: 'reset.invalidLink', defaultMessage: 'This link is no longer valid. Ask for a new one.' },
  back: { id: 'reset.back', defaultMessage: 'Back to sign in' },
})

/**
 * Password reset (redesign E06 T6, the SignIn boards' reset, sent, newpw and done screens): ask for a link, or with a
 * link's token (in the fragment, `link-token`) choose a new password against the organisation's minimum (E06-h).
 */
export function ResetPasswordPage() {
  const [token] = useState(takeLinkToken)
  return token ? <NewPassword token={token} /> : <RequestLink />
}

function RequestLink({ notice }: { notice?: string }) {
  const intl = useIntl()
  const form = useLightForm({ defaultValues: { email: '' } })
  const [sent, setSent] = useState(false)

  if (sent) {
    return (
      <>
        <AuthHeading title={intl.formatMessage(messages.sentTitle)} lead={intl.formatMessage(messages.sentLead)} />
        <BackToSignIn />
      </>
    )
  }
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.requestTitle)} lead={intl.formatMessage(messages.requestLead)} />
      <FormAlert>{notice}</FormAlert>
      <AuthForm
        form={form}
        submitLabel={intl.formatMessage(messages.send)}
        after={<BackToSignIn />}
        onSubmit={async ({ email }) => {
          try {
            await requestPasswordReset({ body: { email: email.trim() }, throwOnError: true })
            setSent(true)
            return undefined
          } catch (err) {
            return intl.formatMessage(problemType(err) === PROBLEM.rateLimited ? messages.tooMany : messages.failed)
          }
        }}
      >
        <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
          {(field) => (
            <field.TextField label={intl.formatMessage(messages.email)} required type="email" autoComplete="username" />
          )}
        </form.AppField>
      </AuthForm>
    </>
  )
}

function NewPassword({ token }: { token: string }) {
  const intl = useIntl()
  const rules = usePasswordRules()
  const form = useLightForm({ defaultValues: { newPassword: '' } })
  const [linkInvalid, setLinkInvalid] = useState(false)
  const [done, setDone] = useState(false)

  if (linkInvalid) return <RequestLink notice={intl.formatMessage(messages.invalidLink)} />
  if (done) {
    return (
      <>
        <AuthHeading title={intl.formatMessage(messages.doneTitle)} lead={intl.formatMessage(messages.doneLead)} />
        <Button size="lg" className="w-full" render={<Link to="/login" />}>
          {intl.formatMessage(messages.signIn)}
        </Button>
      </>
    )
  }
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.newTitle)} lead={passwordLead(intl, rules)} />
      <AuthForm
        form={form}
        submitLabel={intl.formatMessage(messages.save)}
        onSubmit={async ({ newPassword }): Promise<Refusal | undefined> => {
          try {
            await completePasswordReset({ body: { token, newPassword }, throwOnError: true })
            setDone(true)
          } catch (err) {
            const fieldProblem = isProblem(err) ? err.errors?.find((f) => f.field === 'newPassword') : undefined
            if (fieldProblem) return { fields: { newPassword: passwordProblemMessage(intl, fieldProblem, rules) } }
            if (problemType(err) === PROBLEM.rateLimited) return intl.formatMessage(messages.tooMany)
            setLinkInvalid(true)
          }
          return undefined
        }}
      >
        <form.AppField name="newPassword" validators={{ onDynamic: newPasswordCheck(rules) }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(messages.newPassword)}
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

function BackToSignIn() {
  const intl = useIntl()
  return (
    <Link to="/login" className="text-sm text-primary underline-offset-4 hover:underline">
      {intl.formatMessage(messages.back)}
    </Link>
  )
}
