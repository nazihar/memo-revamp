import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense, useContext } from 'react'
import { listMyForumsOptions, listMyMeetingsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { SectionLinks } from '@/components/admin/SectionLinks'
import { AppShell } from '@/components/shell/AppShell'
import { LocaleMenu } from '@/components/shell/LocaleMenu'
import { OfflineBar } from '@/components/shell/OfflineBar'
import { SignedOutDialog } from '@/components/shell/SignedOutDialog'
import { PageAccessGate } from '@/components/shell/PageAccessGate'
import { ShellPage } from '@/components/shell/shell-page'
import { ThemeMenu } from '@/components/shell/ThemeMenu'
import { BrandingApplier } from '@/features/admin/BrandingApplier'
import { AccountMenu } from '@/features/auth/AccountMenu'
import { useMyAccess } from '@/features/access/access'
import { useMyActionCounts } from '@/features/actions/my-actions'
import { DASHBOARD_READ, holdsCommitteeSeat, useSession, viewerOf } from '@/features/auth/session'
import { useMenuBadges } from '@/features/inbox/summary'
import { useTeamAccess } from '@/features/inbox/team-access'
import { NotificationBell } from '@/features/notifications/NotificationBell'
import { partsForPath } from '@/i18n/catalogue-parts'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { loadDirectorFrame, useDirectorMode, useRouteOptsIn } from '@/features/director/mode'
import { LiveProvider } from '@/lib/live/LiveProvider'

/**
 * The search button shows to signed-in users only (with its messages and shortcuts; the palette is a chunk of its own).
 * The build puts its code in the frame's start-up chunk (vite.config.ts, `START_GROUPS`): as a chunk of its own it
 * cost every signed-in first page two more scripts (NFR P5). Until it renders, an empty box of the same size holds its
 * place on wider screens, so the top bar does not move.
 */
const SearchButton = lazy(async () => ({ default: (await import('@/features/search/SearchButton')).SearchButton }))

/**
 * The director frame and the band (Phase 5 E08 T3): their code loads only for someone in director mode, and
 * `_signedIn`'s `beforeLoad` has loaded it before the first page shows, so no frame is drawn before it.
 */
const DirectorFrame = lazy(loadDirectorFrame)
const DirectorBand = lazy(async () => ({ default: (await loadDirectorFrame()).DirectorBand }))

/** The application frame; signed-in pages sit below `_signedIn`, the gallery does not. */
export const Route = createFileRoute('/_shell')({
  component: ShellLayout,
})

/**
 * The live channel (E07 T4) for a signed-in person, around the whole frame: the bell, the sidebar's badge and the page
 * below all refresh from it.
 */
function ShellLayout() {
  const session = useSession()
  const user = session.data?.state === 'AUTHENTICATED' ? session.data.user?.id : undefined
  return (
    <LiveProvider userId={user}>
      <ShellFrame />
    </LiveProvider>
  )
}

function ShellFrame() {
  // The root's not-found page brings its own (redesign E03 T5); every route's page passes the no-access guard.
  const page = useContext(ShellPage)
  const session = useSession()
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const access = useMyAccess(signedIn)
  // The committees the user sits on decide the committee entries (the home page reads the same list, from the cache).
  const forums = useQuery({ ...listMyForumsOptions(), enabled: signedIn, staleTime: 5 * 60_000 })
  // A team view gives the Memo reports entry; asked only when no dashboard grant gives it already (cached as the inbox's).
  const team = useTeamAccess(
    signedIn && access.isSuccess && !access.data.permissions.some((p) => p.key === DASHBOARD_READ),
  )
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const actions = useMyActionCounts(signedIn)
  // A seat already gives the Meetings entry; without one, a guest or a one-off attendee has it from their meetings.
  const meetings = useQuery({
    ...listMyMeetingsOptions(),
    enabled: signedIn && forums.isSuccess && !holdsCommitteeSeat(forums.data),
    staleTime: 5 * 60_000,
  })
  const viewer = viewerOf(session.data, access.data, forums.data, team.visible, {
    meetings: (meetings.data?.length ?? 0) > 0,
    actions: actions.any,
  })
  const badges = useMenuBadges(signedIn, actions.waiting)
  // Director mode (E08 T3): the director frame for a page that opts in, else the full frame with the band. A page that
  // opts in opened with `?frame=full` (a chair's Open in the full app, log Q3) is a full-app page.
  const director = useDirectorMode(signedIn).data?.on === true && signedIn
  const optsIn = useRouteOptsIn()
  const fullAsked = useRouterState({
    select: (state) => (state.location.search as { frame?: unknown }).frame === 'full',
  })
  const content = (
    <>
      <BrandingApplier />
      <SignedOutDialog />
      <CatalogueGate parts={partsForPath(pathname)}>
        {page ?? (
          <PageAccessGate>
            {/* An Administration page's section links (redesign E07 T1), above the page. */}
            <SectionLinks viewer={viewer} />
            <Outlet />
          </PageAccessGate>
        )}
      </CatalogueGate>
    </>
  )
  if (director && optsIn && !fullAsked && !page) {
    return (
      <Suspense fallback={null}>
        <DirectorFrame notices={<OfflineBar />}>{content}</DirectorFrame>
      </Suspense>
    )
  }
  return (
    <AppShell
      viewer={viewer}
      // Language and theme are in the account menu for signed-in people; anonymous visitors keep the two menus (E03 T4).
      menus={
        session.data && !signedIn ? (
          <>
            <LocaleMenu />
            <ThemeMenu />
          </>
        ) : undefined
      }
      account={<AccountMenu />}
      badges={badges}
      notices={
        <>
          <OfflineBar />
          {director ? (
            <Suspense fallback={null}>
              <DirectorBand />
            </Suspense>
          ) : null}
        </>
      }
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
      {content}
    </AppShell>
  )
}
