import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Outlet, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { isPlatformPath } from '@/api/http'
import { ShellPage } from '@/components/shell/shell-page'
import { useSession } from '@/features/auth/session'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import { TenantGate } from '@/features/admin/TenantGate'
import { Route as ShellRoute } from './_shell'

/**
 * The not-found page's parts load when an unknown address is first opened, not with every first page (NFR P5): the
 * state, and the sign-in card's frame for a signed-out visitor.
 */
const NotFoundState = lazy(async () => ({ default: (await import('@/components/page/States')).NotFoundState }))
const AuthLayout = lazy(async () => ({ default: (await import('@/features/auth/AuthLayout')).AuthLayout }))

export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: RootNotFound,
})

/**
 * Frames below the root: the application shell (`_shell`) and the sign-in card (`_auth`) on an organisation's host,
 * behind the tenant gate (suspension, the operator host); the operator console (`/platform`) has its own frame.
 */
function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  if (isPlatformPath(pathname)) return <Outlet />
  return (
    <StepUpProvider>
      <TenantGate>
        <Outlet />
      </TenantGate>
    </StepUpProvider>
  )
}

/**
 * An address the app does not know (redesign E03 T5, design §6): "This page does not exist." in the shell for someone
 * signed in, in the sign-in card otherwise. It renders in the root's outlet, outside every frame, so it brings one: the
 * shell's own route component (its code-split chunk, as for any page), told by `ShellPage` to show this instead of a
 * route's page.
 */
function RootNotFound() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  // Never the tenant session on the console's host; its own route catches every address under /platform.
  if (isPlatformPath(pathname)) return null
  return (
    <Suspense fallback={null}>
      <TenantNotFound />
    </Suspense>
  )
}

function TenantNotFound() {
  const session = useSession()
  const Shell = ShellRoute.options.component
  if (session.isPending) return null
  if (session.data?.state === 'AUTHENTICATED' && Shell) {
    return (
      <ShellPage.Provider value={<NotFoundState />}>
        <Shell />
      </ShellPage.Provider>
    )
  }
  return (
    <AuthLayout>
      <NotFoundState />
    </AuthLayout>
  )
}
