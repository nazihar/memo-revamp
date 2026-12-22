import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { sessionQuery } from '@/features/auth/session'
import { directorModeQuery, loadDirectorFrame } from '@/features/director/mode'

/**
 * Route guard (E03 design §11): pages below need a complete session. Anything else goes to the sign-in step it still
 * needs, and comes back to the page it asked for. The server enforces access on every call regardless. The person's
 * director mode is read here too (E08 T3), so the frame is chosen before the first render.
 */
export const Route = createFileRoute('/_shell/_signedIn')({
  beforeLoad: async ({ context, location }) => {
    // A suspended or unknown organisation answers with a problem; the root's tenant gate shows the notice instead.
    const session = await context.queryClient.query(sessionQuery()).catch(() => undefined)
    if (!session) return
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect() is designed to be thrown
    if (session.state === 'MFA_ENROLMENT_REQUIRED') throw redirect({ to: '/login/enrol-mfa' })
    // The fragment stays behind: it may hold search words (#q=…), which must not go into the query string of `next`.
    const next = location.pathname + location.searchStr
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- as above
    if (session.state !== 'AUTHENTICATED') throw redirect({ to: '/login', search: { next } })
    // Director mode (Phase 5 E08 T3, design §5): known, and its frame's code loaded, before the first page shows, so a
    // director never sees the full frame first. A failed read is the full app; the frame asks again later.
    const mode = await context.queryClient.query({ ...directorModeQuery(), staleTime: 'static' }).catch(() => undefined)
    if (mode?.on) await loadDirectorFrame().catch(() => undefined)
  },
  component: Outlet,
})
