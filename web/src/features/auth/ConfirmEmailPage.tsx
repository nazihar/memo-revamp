import { useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { confirmEmailChange, lookUpEmailChange } from '@/api/generated/sdk.gen'
import { problemType, PROBLEM } from '@/api/http'
import { Button } from '@/components/ui/button'
import { AuthHeading, FormAlert } from './AuthLayout'
import { takeLinkToken } from './link-token'

const m = defineMessages<{
  title: NoMessageValues
  lead: { name: string; email: string; organisation: string }
  loading: NoMessageValues
  confirm: NoMessageValues
  doneTitle: NoMessageValues
  doneLead: NoMessageValues
  invalidTitle: NoMessageValues
  invalidLead: NoMessageValues
  tooMany: NoMessageValues
  failed: NoMessageValues
  signIn: NoMessageValues
}>({
  title: { id: 'confirmEmail.title', defaultMessage: 'Confirm your new email address' },
  lead: {
    id: 'confirmEmail.lead',
    defaultMessage: 'An administrator of {organisation} entered {email} as the new address of {name}. Is this you?',
  },
  loading: { id: 'confirmEmail.loading', defaultMessage: 'Checking the link…' },
  confirm: { id: 'confirmEmail.confirm', defaultMessage: 'Yes, use this address' },
  doneTitle: { id: 'confirmEmail.done.title', defaultMessage: 'Your new address is confirmed' },
  doneLead: {
    id: 'confirmEmail.done.lead',
    defaultMessage: 'From now on you sign in with your new address. Your password stays the same.',
  },
  invalidTitle: { id: 'confirmEmail.invalid.title', defaultMessage: 'This link is no longer valid' },
  invalidLead: {
    id: 'confirmEmail.invalid.lead',
    defaultMessage:
      'It was already used, withdrawn or has expired. The address you had still signs you in. Ask your administrator for a new link.',
  },
  tooMany: { id: 'confirmEmail.tooMany', defaultMessage: 'Too many attempts. Wait a while and try again.' },
  failed: { id: 'confirmEmail.failed', defaultMessage: 'That did not work. Try again.' },
  signIn: { id: 'confirmEmail.signIn', defaultMessage: 'Go to sign in' },
})

/**
 * `/confirm-email#<token>` (feature updates, item 23): the link sent to a new address an administrator entered. It asks
 * before it changes anything, so a mail scanner that opens links confirms nothing. The address is masked, as in the
 * invitation; the old one signs in until the button is pressed.
 */
export function ConfirmEmailPage() {
  const intl = useIntl()
  const [token] = useState(takeLinkToken)
  const lookup = useMutation({
    mutationFn: (value: string) =>
      lookUpEmailChange({ body: { token: value }, throwOnError: true }).then((r) => r.data),
  })
  const confirm = useMutation({
    mutationFn: (value: string) => confirmEmailChange({ body: { token: value }, throwOnError: true }),
  })
  const lookUpNow = lookup.mutate
  const looked = useRef(false)

  useEffect(() => {
    if (looked.current || !token) return
    looked.current = true
    lookUpNow(token)
  }, [token, lookUpNow])

  const signIn = (
    <Button variant="outline" size="lg" className="w-full" render={<Link to="/login" />}>
      {intl.formatMessage(m.signIn)}
    </Button>
  )
  // Too many tries is not an invalid link: say so, or people ask for a new one that would not help.
  if (lookup.isError && problemType(lookup.error) === PROBLEM.rateLimited) {
    return <FormAlert>{intl.formatMessage(m.tooMany)}</FormAlert>
  }
  const refused = confirm.isError ? problemType(confirm.error) : undefined
  if (!token || lookup.isError || refused === PROBLEM.validation) {
    return (
      <>
        <AuthHeading title={intl.formatMessage(m.invalidTitle)} lead={intl.formatMessage(m.invalidLead)} />
        {signIn}
      </>
    )
  }
  if (!lookup.data) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {intl.formatMessage(m.loading)}
      </p>
    )
  }
  const { displayName, email, organisation } = lookup.data
  if (confirm.isSuccess) {
    return (
      <>
        <AuthHeading title={intl.formatMessage(m.doneTitle)} lead={intl.formatMessage(m.doneLead)} />
        {signIn}
      </>
    )
  }
  return (
    <>
      <AuthHeading
        title={intl.formatMessage(m.title)}
        lead={intl.formatMessage(m.lead, { organisation, name: displayName, email })}
      />
      {confirm.isError ? (
        <FormAlert>{intl.formatMessage(refused === PROBLEM.rateLimited ? m.tooMany : m.failed)}</FormAlert>
      ) : null}
      <Button
        size="lg"
        className="w-full"
        disabled={confirm.isPending}
        onClick={() => {
          confirm.mutate(token)
        }}
      >
        {intl.formatMessage(m.confirm)}
      </Button>
    </>
  )
}
