import { createFileRoute, redirect } from '@tanstack/react-router'
import { parseAttendanceSearch } from '@/features/analytics/analytics-params'

/**
 * Attendance per member was a page of its own until 2026-12-17; it is now the committee's first tab. Its address (a
 * bookmark, the crumb over a member's meetings) opens that tab with the same period and sort.
 */
export const Route = createFileRoute('/_shell/_signedIn/analytics/committees/$forumId/attendance/')({
  validateSearch: parseAttendanceSearch,
  beforeLoad: ({ params, search }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect() is designed to be thrown
    throw redirect({ to: '/analytics/committees/$forumId', params, search, replace: true })
  },
})
