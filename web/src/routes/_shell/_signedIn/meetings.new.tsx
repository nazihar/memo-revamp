import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { ScheduleMeetingPage } from '@/features/meetings/ScheduleMeetingPage'

const crumbs = defineMessages({
  page: { id: 'nav.scheduleMeeting', defaultMessage: 'Schedule a meeting' },
})

interface ScheduleSearch {
  /** The memo taken to this meeting: the form is filled in from it (ADR-0086). */
  memo?: string
}

/** "Schedule a meeting", for everyone: it opens without a committee (memo-meeting board 2, ADR-0085). */
export const Route = createFileRoute('/_shell/_signedIn/meetings/new')({
  validateSearch: (search: Record<string, unknown>): ScheduleSearch =>
    typeof search.memo === 'string' ? { memo: search.memo } : {},
  component: NewMeetingRoute,
  staticData: { crumb: crumbs.page },
})

function NewMeetingRoute() {
  const { memo } = Route.useSearch()
  return <ScheduleMeetingPage key={memo ?? ''} memoId={memo} />
}
