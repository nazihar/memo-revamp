import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { listMyForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { AppShell } from '@/components/shell/AppShell'
import { LocaleMenu } from '@/components/shell/LocaleMenu'
import { ThemeMenu } from '@/components/shell/ThemeMenu'
import { BrandingApplier } from '@/features/admin/BrandingApplier'
import { AccountMenu } from '@/features/auth/AccountMenu'
import { useMyAccess } from '@/features/access/access'
import { useSession, viewerOf } from '@/features/auth/session'
import { NotificationBell } from '@/features/notifications/NotificationBell'
import { partsForPath } from '@/i18n/catalogue-parts'
import { CatalogueGate } from '@/i18n/CatalogueGate'

/**
 * The search button shows to signed-in users only, so its code (with its messages and shortcuts; the palette is a chunk
 * of its own) loads when it first shows, not with every first page (the first-route JS budget, NFR P5). Until then an
 * empty box of the same size holds its place on wider screens, so the top bar does not move.
 */
const SearchButton = lazy(async () => ({ default: (await import('@/features/search/SearchButton')).SearchButton }))

/** The application frame; signed-in pages sit below `_signedIn`, the status page and the gallery do not. */
export const Route = createFileRoute('/_shell')({
  component: ShellLayout,
})

function ShellLayout() {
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
          <Suspense
            fallback={<div aria-hidden="true" className="h-8 w-full rounded-lg border bg-background max-sm:hidden" />}
          >
            <SearchButton />
          </Suspense>
        ) : undefined
      }
    >
      <BrandingApplier />
      <CatalogueGate parts={partsForPath(pathname)}>
        <Outlet />
      </CatalogueGate>
    </AppShell>
  )
}
