import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { partsForPath } from '@/i18n/catalogue-parts'
import { CatalogueGate } from '@/i18n/CatalogueGate'

/** The sign-in card frame: sign-in, MFA enrolment, password reset, invitation. */
export const Route = createFileRoute('/_auth')({
  component: AuthFrame,
})

/**
 * The card's page waits for core and its route's parts (the `signIn` part, redesign E06 T1), asked for at once, so a
 * sign-in screen never flashes in English first. A part that fails to load twice falls back to English
 * (`LocaleProvider`), so the form always shows.
 */
function AuthFrame() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  return (
    <AuthLayout>
      <CatalogueGate parts={partsForPath(pathname)}>
        <Outlet />
      </CatalogueGate>
    </AuthLayout>
  )
}
