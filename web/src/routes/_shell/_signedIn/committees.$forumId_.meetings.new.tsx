import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { ScheduleMeetingPage, type ScheduleFrom } from '@/features/meetings/ScheduleMeetingPage'

const crumbs = defineMessages({
  page: { id: 'nav.scheduleMeeting', defaultMessage: 'Schedule a meeting' },
})

interface ScheduleSearch {
  /** Opened from Meetings (`/me/meetings`): Back and Cancel return there, not to the committee. */
  from?: 'meetings'
}

/**
 * "Schedule a meeting" for one committee (owner feedback 2026-12-19: a page, not a side sheet). Its secretaries and
 * administrators open it from the committee's Meetings tab or from Meetings; anyone else is told they have no access.
 */
export const Route = createFileRoute('/_shell/_signedIn/committees/$forumId_/meetings/new')({
  validateSearch: (search: Record<string, unknown>): ScheduleSearch =>
    search.from === 'meetings' ? { from: 'meetings' } : {},
  component: ScheduleRoute,
  staticData: { crumb: crumbs.page },
})

function ScheduleRoute() {
  const { forumId } = Route.useParams()
  const { from } = Route.useSearch()
  const where: ScheduleFrom = from === 'meetings' ? 'meetings' : 'committee'
  return <ScheduleMeetingPage key={forumId} forumId={forumId} from={where} />
}
