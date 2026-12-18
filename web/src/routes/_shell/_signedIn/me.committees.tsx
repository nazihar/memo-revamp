import { createFileRoute, redirect } from '@tanstack/react-router'

/** `/me/committees`, the old My committees, opens Committees on Mine (2026-12-15: one page), so old links still work. */
export const Route = createFileRoute('/_shell/_signedIn/me/committees')({
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect() is designed to be thrown
    throw redirect({ to: '/committees', replace: true })
  },
})
