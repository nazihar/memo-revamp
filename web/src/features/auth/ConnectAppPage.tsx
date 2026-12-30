import { useMutation, useQuery } from '@tanstack/react-query'
import { Smartphone, Tablet } from 'lucide-react'
import { defineMessages, useIntl, type IntlShape, type NoMessageValues } from 'react-intl'
import { getAppServerOptions } from '@/api/generated/@tanstack/react-query.gen'
import { allowAppConnection } from '@/api/generated/sdk.gen'
import type { AllowAppConnectionRequest, Me } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { AuthHeading, FormAlert } from './AuthLayout'
import { connectionOf, firstName, isBareModel, MAX_NAME, refusalOf, type ConnectSearch } from './connect-app'
import { openApp } from './open-app'
import { useMe } from './session'
import { useWithStepUp } from './step-up-context'

const m = defineMessages<{
  phone: NoMessageValues
  tablet: NoMessageValues
  lead: NoMessageValues
  owned: { name: string; model: string }
  as: { name: string; email: string }
  own: NoMessageValues
  connect: NoMessageValues
  cancel: NoMessageValues
  failed: NoMessageValues
  invalid: NoMessageValues
  invalidLead: NoMessageValues
  done: NoMessageValues
  doneLead: NoMessageValues
  open: NoMessageValues
}>({
  phone: { id: 'connectApp.title.phone', defaultMessage: 'Connect this phone?' },
  tablet: { id: 'connectApp.title.tablet', defaultMessage: 'Connect this tablet?' },
  lead: { id: 'connectApp.lead', defaultMessage: 'It can then open your memos, and you can decide on them there.' },
  owned: { id: 'connectApp.owned', defaultMessage: '{name}’s {model}' },
  as: { id: 'connectApp.as', defaultMessage: 'Signed in as {name}, {email}' },
  own: {
    id: 'connectApp.own',
    defaultMessage:
      'Connect only if you started this yourself, on your own phone. You can remove it at any time in My security.',
  },
  connect: { id: 'connectApp.connect', defaultMessage: 'Connect' },
  cancel: { id: 'connectApp.cancel', defaultMessage: 'Cancel' },
  failed: { id: 'connectApp.failed', defaultMessage: 'That did not work. Try again.' },
  invalid: { id: 'connectApp.invalid', defaultMessage: 'This phone could not be connected' },
  invalidLead: { id: 'connectApp.invalid.lead', defaultMessage: 'Go back to the app and start again.' },
  done: { id: 'connectApp.done', defaultMessage: 'Return to the app' },
  doneLead: { id: 'connectApp.done.lead', defaultMessage: 'If the app does not open by itself, press the button.' },
  open: { id: 'connectApp.open', defaultMessage: 'Open the app' },
})

/** The name people will know the device by: "Farhana’s iPhone", or what the device calls itself. */
function deviceName(intl: IntlShape, request: AllowAppConnectionRequest, me: Me): string {
  const name = firstName(me.displayName)
  if (!name || !isBareModel(request)) return request.deviceName
  const owned = intl.formatMessage(m.owned, { name, model: request.deviceName })
  return owned.length > MAX_NAME ? request.deviceName : owned
}

/**
 * `/connect-app` (phase 6 E01 design §1, ADR-0089): the app opens it in the phone's browser. The person always chooses,
 * also when the browser is signed in already, and the server asks for a fresh confirmation. The answer goes back to the
 * app's own address, from a click, with a button in case the browser holds it back.
 */
export function ConnectAppPage({ search }: { search: ConnectSearch }) {
  const intl = useIntl()
  const server = useQuery(getAppServerOptions())
  const me = useMe()
  if (server.isPending || me.isPending) return <LoadingState rows={3} />
  if (server.isError) return <ErrorState error={server.error} onRetry={() => void server.refetch()} />
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />
  const request = connectionOf(search, server.data)
  if (!request) {
    return <AuthHeading title={intl.formatMessage(m.invalid)} lead={intl.formatMessage(m.invalidLead)} />
  }
  return <Choice request={{ ...request, deviceName: deviceName(intl, request, me.data) }} me={me.data} />
}

function Choice({ request, me }: { request: AllowAppConnectionRequest; me: Me }) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const allow = useMutation({
    mutationFn: () =>
      withStepUp(() => allowAppConnection({ body: request, throwOnError: true }).then((r) => r.data.redirectTo)),
    onSuccess: openApp,
  })
  const address = allow.data
  if (address) {
    return (
      <>
        <AuthHeading title={intl.formatMessage(m.done)} lead={intl.formatMessage(m.doneLead)} />
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            openApp(address)
          }}
        >
          {intl.formatMessage(m.open)}
        </Button>
      </>
    )
  }
  const tablet = /\b(ipad|tab|tablet)\b/i.test(request.deviceName)
  const Icon = tablet ? Tablet : Smartphone
  // A cancelled step-up changes nothing and says nothing.
  const failed = allow.isError && problemType(allow.error) !== PROBLEM.stepUpRequired
  return (
    <>
      <AuthHeading title={intl.formatMessage(tablet ? m.tablet : m.phone)} lead={intl.formatMessage(m.lead)} />
      {failed ? <FormAlert>{intl.formatMessage(m.failed)}</FormAlert> : null}
      <div className="flex items-center gap-3 rounded-md border bg-muted/50 px-3 py-3 text-sm">
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <div className="min-w-0">
          <p className="break-words font-medium">
            <bdi>{request.deviceName}</bdi>
          </p>
          <p className="break-words text-muted-foreground">
            {intl.formatMessage(m.as, { name: me.displayName, email: me.email })}
          </p>
        </div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{intl.formatMessage(m.own)}</p>
      <div className="mt-5 flex flex-col gap-3">
        <Button
          size="lg"
          aria-busy={allow.isPending || undefined}
          onClick={() => {
            if (!allow.isPending) allow.mutate()
          }}
        >
          {intl.formatMessage(m.connect)}
        </Button>
        <Button
          size="lg"
          variant="outline"
          onClick={() => {
            if (!allow.isPending) openApp(refusalOf(request))
          }}
        >
          {intl.formatMessage(m.cancel)}
        </Button>
      </div>
    </>
  )
}
