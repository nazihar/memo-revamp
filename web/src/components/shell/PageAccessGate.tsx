import { useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { usePageAccess } from '@/app/page-access'
import { NoAccessState } from '@/components/page/States'

/**
 * The shell's no-access guard (redesign E03 T5): the page, or "You do not have access to this page." when its menu entry
 * is not for the viewer (`app/page-access.ts`). While the viewer's access is on its way nothing shows, so the page's own
 * requests are not sent for someone it would refuse.
 */
export function PageAccessGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const access = usePageAccess(pathname)
  if (access === 'denied') return <NoAccessState />
  if (access === 'checking') return null
  return children
}
