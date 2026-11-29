import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense, useContext } from 'react'
import { listMyForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { AppShell } from '@/components/shell/AppShell'
import { LocaleMenu } from '@/components/shell/LocaleMenu'
import { PageAccessGate } from '@/components/shell/PageAccessGate'
import { ShellPage } from '@/components/shell/shell-page'
import { ThemeMenu } from '@/components/shell/ThemeMenu'
import { BrandingApplier } from '@/features/admin/BrandingApplier'
import { AccountMenu } from '@/features/auth/AccountMenu'
import { useMyAccess } from '@/features/access/access'
import { useSession, viewerOf } from '@/features/auth/session'
import { NotificationBell } from '@/features/notifications/NotificationBell'
import { partsForPath } from '@/i18n/catalogue-parts'
import { CatalogueGate } from '@/i18n/CatalogueGate'

/**
 * The search box shows to signed-in users only, so its code (with its messages and recent searches) loads when it first
 * shows, not with every first page (the first-route JS budget, NFR P5). Until then an empty field of the same size holds
 * its place, so the top bar does not move.
 */
const SearchBox = lazy(async () => ({ default: (await import('@/features/search/SearchBox')).SearchBox }))

/** The application frame; signed-in pages sit below `_signedIn`, the status page and the gallery do not. */
export const Route = createFileRoute('/_shell')({
  component: ShellLayout,
})

function ShellLayout() {
  // The root's not-found page brings its own (redesign E03 T5); every route's page passes the no-access guard.
  const page = useContext(ShellPage)
  const session = useSession()
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const access = useMyAccess(signedIn)
  // The committees the user sits on decide the analytics entry (the home page reads the same list, from the cache).
  const forums = useQuery({ ...listMyForumsOptions(), enabled: signedIn, staleTime: 5 * 60_000 })
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  return (
    <AppShell
      viewer={viewerOf(session.data, access.data, forums.data)}
      menus={
        <>
          <LocaleMenu />
          <ThemeMenu />
        </>
      }
      account={<AccountMenu />}
      notifications={<NotificationBell />}
      search={
        session.data?.state === 'AUTHENTICATED' ? (
          <Suspense fallback={<div aria-hidden="true" className="h-8 w-full rounded-md border border-input bg-card" />}>
            <SearchBox />
          </Suspense>
        ) : undefined
      }
    >
      <BrandingApplier />
      <CatalogueGate parts={partsForPath(pathname)}>
        {page ?? (
          <PageAccessGate>
            <Outlet />
          </PageAccessGate>
        )}
      </CatalogueGate>
    </AppShell>
  )
}
