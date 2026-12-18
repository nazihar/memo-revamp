import { createFileRoute } from '@tanstack/react-router'
import { parseDetailSearch } from '@/features/analytics/analytics-params'
import { DetailPage } from '@/features/analytics/DetailPage'

/**
 * A committee's analytics (flows AV and AW): tabs Attendance, Actions, Decisions and Meetings; the period, the tab and
 * the attendance's sort are in the address, so a figure of the overview opens its tab.
 */
export const Route = createFileRoute('/_shell/_signedIn/analytics/committees/$forumId/')({
  validateSearch: parseDetailSearch,
  component: DetailRoute,
})

function DetailRoute() {
  const { forumId } = Route.useParams()
  return <DetailPage key={forumId} forumId={forumId} search={Route.useSearch()} />
}
