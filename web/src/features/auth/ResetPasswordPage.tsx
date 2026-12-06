import { Link } from '@tanstack/react-router'
import { useRef, useState, type SyntheticEvent } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { completePasswordReset, requestPasswordReset } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { AuthHeading, FormAlert } from './AuthLayout'
import { takeLinkToken } from './link-token'
import { passwordLead, passwordMissing, passwordProblemMessage, usePasswordRules } from './password-messages'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

const messages = defineMessages({
  requestTitle: { id: 'reset.request.title', defaultMessage: 'Reset your password' },
  requestLead: {
    id: 'reset.request.lead',
    defaultMessage: 'Enter your work email. If it has an account, we will email you a link.',
  },
  email: { id: 'reset.email', defaultMessage: 'Email' },
  emailMissing: { id: 'signIn.email.missing', defaultMessage: 'Enter your email.' },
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
  const [email, setEmail] = useState('')
  const [missing, setMissing] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    setMissing(email.trim() === '')
    if (email.trim() === '') {
      field.current?.focus()
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      await requestPasswordReset({ body: { email: email.trim() }, throwOnError: true })
      setSent(true)
    } catch (err) {
      setError(intl.formatMessage(problemType(err) === PROBLEM.rateLimited ? messages.tooMany : messages.failed))
    } finally {
      setBusy(false)
    }
  }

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
      <FormAlert>{error ?? notice}</FormAlert>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field
          label={intl.formatMessage(messages.email)}
          required
          error={missing ? intl.formatMessage(messages.emailMissing) : undefined}
        >
          {(p) => (
            <Input
              {...p}
              ref={field}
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
        <Button type="submit" size="lg" aria-busy={busy || undefined}>
          {intl.formatMessage(messages.send)}
        </Button>
        <BackToSignIn />
      </form>
    </>
  )
}

function NewPassword({ token }: { token: string }) {
  const intl = useIntl()
  const rules = usePasswordRules()
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [alert, setAlert] = useState<string>()
  const [linkInvalid, setLinkInvalid] = useState(false)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    setAlert(undefined)
    if (password.length === 0) {
      setFieldError(passwordMissing(intl))
      field.current?.focus()
      return
    }
    setBusy(true)
    setFieldError(undefined)
    try {
      await completePasswordReset({ body: { token, newPassword: password }, throwOnError: true })
      setDone(true)
    } catch (err) {
      const fieldProblem = isProblem(err) ? err.errors?.find((f) => f.field === 'newPassword') : undefined
      if (fieldProblem) {
        setFieldError(passwordProblemMessage(intl, fieldProblem, rules))
        field.current?.focus()
      } else if (problemType(err) === PROBLEM.rateLimited) setAlert(intl.formatMessage(messages.tooMany))
      else setLinkInvalid(true)
    } finally {
      setBusy(false)
    }
  }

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
      <FormAlert>{alert}</FormAlert>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field label={intl.formatMessage(messages.newPassword)} required error={fieldError}>
          {(p) => (
            <Input
              {...p}
              ref={field}
              name="newPassword"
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
          {intl.formatMessage(messages.save)}
        </Button>
      </form>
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
