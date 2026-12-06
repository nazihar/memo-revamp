import { useRouterState } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { mmv } from './messages'
import { notScheduledIn } from './not-scheduled'

/**
 * The refusal "Schedule a meeting" carried to the draft meeting's page (redesign E09 T4, decision 8), at the page's
 * top; only while the meeting is still a draft, so the words leave once it is scheduled.
 */
export function NotScheduled({ meeting }: { meeting: Pick<MeetingResponse, 'status'> }) {
  const intl = useIntl()
  const reason = useRouterState({ select: (state) => notScheduledIn(state.location.state) })
  if (meeting.status !== 'DRAFT' || reason === undefined) return null
  return (
    <Alert variant="destructive" className="print:hidden">
      <AlertDescription>{intl.formatMessage(mmv.notScheduled, { reason })}</AlertDescription>
    </Alert>
  )
}
