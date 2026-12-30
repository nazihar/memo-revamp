import { createFileRoute, redirect } from '@tanstack/react-router'
import { CONNECT_FIELDS, type ConnectSearch } from '@/features/auth/connect-app'
import { ConnectAppPage } from '@/features/auth/ConnectAppPage'
import { sessionQuery } from '@/features/auth/session'

/** Connecting a phone app (ADR-0089): signed out, the person signs in first and comes back with the app's request. */
export const Route = createFileRoute('/_auth/connect-app')({
  validateSearch: (search: Record<string, unknown>): ConnectSearch =>
    Object.fromEntries(
      CONNECT_FIELDS.flatMap((field) => {
        const value = search[field]
        // The router reads "10" as a number: a device may be called that.
        return typeof value === 'string' || typeof value === 'number' ? [[field, String(value)]] : []
      }),
    ),
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.query(sessionQuery()).catch(() => undefined)
    // A suspended or unknown organisation: the root's tenant gate shows the notice.
    if (!session || session.state === 'AUTHENTICATED') return
    const next = location.pathname + location.searchStr
    const to = session.state === 'MFA_ENROLMENT_REQUIRED' ? '/login/enrol-mfa' : '/login'
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect() is designed to be thrown
    throw redirect({ to, search: { next } })
  },
  component: ConnectAppRoute,
})

function ConnectAppRoute() {
  return <ConnectAppPage search={Route.useSearch()} />
}
