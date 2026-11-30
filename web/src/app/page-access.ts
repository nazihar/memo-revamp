import { useMyAccess } from '@/features/access/access'
import { useSession, viewerOf } from '@/features/auth/session'
import { navigation, visibleTo, type NavItem, type Viewer } from './navigation'

/**
 * Whether the shell shows a page or "You do not have access to this page." (redesign E03 T5, design §6): a page whose
 * menu entry the viewer may not see, reached from a shared link or a bookmark, gets the no-access state instead of
 * whatever its API's 403 would produce, and the page (with its requests) is not rendered at all.
 *
 * Only for the Administration entries: each of those pages is for its entry's audience alone. The Work entries' pages
 * admit more people than the menu shows (secretaries and chairs open Declarations of interest from a meeting; the
 * Dashboard opens on Me for anyone), so they keep their own refusals.
 *
 * It reads an entry's `audience`, who may open the page, never its `menuAudience`, who sees it in the menu: an auditor
 * opens Memo numbering from the overview though the menu leaves it out.
 *
 * It only chooses what to show: the server checks every call (deny by default, ADR-0027; threat model, E03).
 */
export type PageAccess = 'open' | 'checking' | 'denied'

const guarded = (): NavItem[] => navigation.filter((item) => item.enabled && item.group === 'administration')

/** The guarded entry [pathname] belongs to: the one whose address is the longest prefix of it, if any. */
export function guardedEntry(pathname: string): NavItem | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  let best: NavItem | undefined
  for (const item of guarded()) {
    if ((path === item.to || path.startsWith(item.to + '/')) && (!best || item.to.length > best.to.length)) best = item
  }
  return best
}

/** Whether [viewer] may be shown the page at [pathname] (`visibleTo` of its entry's audience). */
export function mayOpen(viewer: Viewer, pathname: string): boolean {
  const entry = guardedEntry(pathname)
  return !entry || visibleTo(viewer, entry.audience)
}

/**
 * The page at [pathname] for the signed-in viewer: `checking` while their access (`GET /me/access`, cached) is on its
 * way, then `open` or `denied`. Anonymous visitors are the route guard's (`_signedIn` sends them to sign-in), and a
 * failed access read leaves the page to its own call.
 */
export function usePageAccess(pathname: string): PageAccess {
  const session = useSession()
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const access = useMyAccess(signedIn)
  if (!signedIn || !guardedEntry(pathname)) return 'open'
  if (access.isPending) return 'checking'
  if (access.isError) return 'open'
  return mayOpen(viewerOf(session.data, access.data), pathname) ? 'open' : 'denied'
}
