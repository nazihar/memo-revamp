import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { ScheduleMeetingPage } from '@/features/meetings/ScheduleMeetingPage'

const crumbs = defineMessages({
  page: { id: 'nav.scheduleMeeting', defaultMessage: 'Schedule a meeting' },
})

/** "Schedule a meeting", for everyone: it opens without a committee (memo-meeting board 2, ADR-0085). */
export const Route = createFileRoute('/_shell/_signedIn/meetings/new')({
  component: () => <ScheduleMeetingPage />,
  staticData: { crumb: crumbs.page },
})
